import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AstroCookies } from 'astro';
import {
  checkAuthRateLimit,
  clearAuthFailures,
  clearPrivateSessionsForTest,
  clearPrivateViewSession,
  getAccessConfig,
  getAccessState,
  hasPrivateViewSession,
  isPrivateRouteAllowed,
  isValidPrivateToken,
  PRIVATE_SESSION_COOKIE,
  readBearerToken,
  recordAuthFailure,
  requiresPrivateSession,
  resolveClientIp,
  setPrivateViewSession,
} from './access';

function createCookies(initial = new Map<string, string>()) {
  const jar = new Map(initial);
  const optionsByName = new Map<string, unknown>();
  return {
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { value };
    },
    set: (name: string, value: string, options?: unknown) => {
      jar.set(name, value);
      optionsByName.set(name, options);
    },
    delete: (name: string) => {
      jar.delete(name);
      optionsByName.delete(name);
    },
    jar,
    optionsByName,
  };
}

describe('access helpers', () => {
  beforeEach(() => {
    clearPrivateSessionsForTest();
    process.env.CLAWSPRAWL_MODE = 'token';
    process.env.CLAWSPRAWL_PRIVATE_TOKEN = 'private-token';
    delete process.env.CLAWSPRAWL_SESSION_MAX_AGE_HOURS;
  });

  afterEach(() => {
    // Restore env so mode/token mutations don't leak into other test files.
    delete process.env.CLAWSPRAWL_MODE;
    delete process.env.CLAWSPRAWL_PRIVATE_TOKEN;
    delete process.env.CLAWSPRAWL_SESSION_MAX_AGE_HOURS;
  });

  it('parses access config with sane defaults', () => {
    expect(getAccessConfig()).toMatchObject({
      mode: 'token',
      privateToken: 'private-token',
      sessionMaxAgeHours: 24,
    });
  });

  it('validates bearer token input in token mode', () => {
    expect(isValidPrivateToken('private-token')).toBe(true);
    expect(isValidPrivateToken('wrong')).toBe(false);
    expect(readBearerToken(new Request('http://localhost', { headers: { authorization: 'Bearer abc' } }))).toBe('abc');
  });

  it('uses constant-time token comparison', () => {
    expect(isValidPrivateToken('private-token')).toBe(true);
    expect(isValidPrivateToken('PRIVATE-TOKEN')).toBe(false);
    expect(isValidPrivateToken('')).toBe(false);
    expect(isValidPrivateToken(undefined as unknown as string)).toBe(false);
  });

  it('creates and clears a server-backed private session', () => {
    const cookies = createCookies();
    expect(hasPrivateViewSession(cookies as unknown as AstroCookies)).toBe(false);

    const session = setPrivateViewSession(cookies as unknown as AstroCookies);
    expect(session.id).toBeTruthy();
    expect(cookies.jar.get(PRIVATE_SESSION_COOKIE)).toBe(session.id);
    expect(cookies.optionsByName.get(PRIVATE_SESSION_COOKIE)).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: expect.any(Number),
    });
    expect(hasPrivateViewSession(cookies as unknown as AstroCookies)).toBe(true);
    expect(isPrivateRouteAllowed(cookies as unknown as AstroCookies)).toBe(true);

    clearPrivateViewSession(cookies as unknown as AstroCookies);
    expect(hasPrivateViewSession(cookies as unknown as AstroCookies)).toBe(false);
  });

  it('clamps session max age to 24 hours', () => {
    process.env.CLAWSPRAWL_SESSION_MAX_AGE_HOURS = '72';
    expect(getAccessConfig().sessionMaxAgeHours).toBe(24);
  });

  it('falls back to default session max age when invalid', () => {
    process.env.CLAWSPRAWL_SESSION_MAX_AGE_HOURS = 'not-a-number';
    expect(getAccessConfig().sessionMaxAgeHours).toBe(24);
  });

  it('treats insecure mode as auto-authorized private access', () => {
    process.env.CLAWSPRAWL_MODE = 'insecure';
    delete process.env.CLAWSPRAWL_PRIVATE_TOKEN;
    const cookies = createCookies();

    expect(getAccessState(cookies as unknown as AstroCookies)).toMatchObject({
      mode: 'insecure',
      privateViewEnabled: true,
      insecureModeEnabled: true,
    });
    expect(isPrivateRouteAllowed(cookies as unknown as AstroCookies)).toBe(true);
  });

  it('rate limits after 10 failed auth attempts', () => {
    expect(checkAuthRateLimit('1.2.3.4')).toBe(true);
    for (let i = 0; i < 10; i++) {
      recordAuthFailure('1.2.3.4');
    }
    expect(checkAuthRateLimit('1.2.3.4')).toBe(false);
    expect(checkAuthRateLimit('5.6.7.8')).toBe(true);
  });

  it('forgives earlier failures after a login, and after the lockout', () => {
    vi.useFakeTimers();
    const fail = (times: number) => { for (let i = 0; i < times; i++) recordAuthFailure('9.9.9.9'); };
    fail(9);
    clearAuthFailures('9.9.9.9');
    fail(9);
    expect(checkAuthRateLimit('9.9.9.9')).toBe(true);
    fail(1);
    vi.advanceTimersByTime(15 * 60 * 1000 - 1);
    expect(checkAuthRateLimit('9.9.9.9')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(checkAuthRateLimit('9.9.9.9')).toBe(true);
    fail(1);
    expect(checkAuthRateLimit('9.9.9.9')).toBe(true);
    vi.useRealTimers();
  });

  it('enforces session store cap', () => {
    clearPrivateSessionsForTest();
    for (let i = 0; i < 10_000; i++) {
      const cookies = createCookies();
      setPrivateViewSession(cookies as unknown as AstroCookies);
    }
    const overflowCookies = createCookies();
    expect(() => setPrivateViewSession(overflowCookies as unknown as AstroCookies)).toThrow('Session store full');
    clearPrivateSessionsForTest();
  });
});

describe('requiresPrivateSession', () => {
  it('gates private API paths', () => {
    expect(requiresPrivateSession('/api/private/dashboard.json')).toBe(true);
    expect(requiresPrivateSession('/api/private/events')).toBe(true);
  });

  it('exempts the session endpoint so a token login can reach its handler', () => {
    expect(requiresPrivateSession('/api/private/session')).toBe(false);
    expect(requiresPrivateSession('/api/private/session/')).toBe(false);
  });

  it('ignores non-private paths', () => {
    expect(requiresPrivateSession('/')).toBe(false);
    expect(requiresPrivateSession('/api/public/dashboard.json')).toBe(false);
  });
});

describe('resolveClientIp', () => {
  const spoofed = () => new Request('http://localhost/api/private/session', {
    headers: { 'x-forwarded-for': '6.6.6.6, 192.0.2.2', 'x-real-ip': '7.7.7.7' },
  });

  afterEach(() => {
    delete process.env.CLAWSPRAWL_TRUST_PROXY;
  });

  it('uses the socket address and ignores spoofable headers without a trusted proxy', () => {
    expect(resolveClientIp(spoofed(), '192.0.2.10')).toBe('192.0.2.10');
  });

  it('falls back to unknown when no socket address is available', () => {
    expect(resolveClientIp(spoofed())).toBe('unknown');
  });

  it('takes the rightmost X-Forwarded-For hop behind a trusted proxy', () => {
    process.env.CLAWSPRAWL_TRUST_PROXY = 'true';
    expect(resolveClientIp(spoofed(), '192.0.2.1')).toBe('192.0.2.2');
  });

  it('falls back to X-Real-IP, then the socket, behind a trusted proxy', () => {
    process.env.CLAWSPRAWL_TRUST_PROXY = '1';
    const realIpOnly = new Request('http://localhost/', { headers: { 'x-real-ip': '198.51.100.4' } });
    expect(resolveClientIp(realIpOnly, '192.0.2.1')).toBe('198.51.100.4');
    expect(resolveClientIp(new Request('http://localhost/'), '192.0.2.1')).toBe('192.0.2.1');
  });
});
