import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIContext } from 'astro';
import type { GatewayServerService } from '../../lib/gateway/server-service';
import { clearPrivateSessionsForTest, PRIVATE_SESSION_COOKIE } from '../../lib/auth/access';
import { emptySnapshot } from '../../lib/dashboard/snapshot';
import { initializeService } from '../../lib/gateway/server-service';
import { GET as getPublicDashboard } from './public/dashboard.json';
import { GET as getPublicEvents } from './public/events';
import { GET as getPrivateDashboard } from './private/dashboard.json';
import { GET as getPrivateEvents } from './private/events';
import { GET as getPrivateHealth } from './private/health.json';
import { DELETE as deletePrivateSession, POST as postPrivateSession } from './private/session';

vi.mock('../../lib/gateway/server-service', async (original) => {
  const { sampleSnapshot } = await import('../../../tests/support/snapshot');
  const service = {
    getSnapshot: vi.fn(() => sampleSnapshot()),
    recentEvents: vi.fn(() => [{ type: 'event', event: 'session.tool', payload: { tool: 'bash' }, seq: 1 }]),
    onEvent: vi.fn(() => vi.fn()),
    onSnapshotUpdated: vi.fn(() => vi.fn()),
  };
  return { ...(await original<object>()), initializeService: vi.fn(async () => service) };
});

function createCookies(initial = new Map<string, string>()) {
  const jar = new Map(initial);
  return {
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { value };
    },
    set: (name: string, value: string) => {
      jar.set(name, value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
    jar,
  };
}

describe('api routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it('serves the public allowlist', async () => {
    const response = await getPublicDashboard({} as unknown as APIContext);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    // Contents are covered by the leak test in public-private.test.ts.
    expect(Object.keys(await response.json()).sort()).toEqual(['connectionState', 'lastSuccessfulSnapshotAt', 'lastUpdatedAt', 'shutdown', 'stale', 'summary']);
  });

  it('requires private auth for private snapshot and health', async () => {
    const cookies = createCookies();
    expect((await getPrivateDashboard({ cookies } as unknown as APIContext)).status).toBe(401);
    expect((await getPrivateHealth({ cookies } as unknown as APIContext)).status).toBe(401);
    expect((await getPrivateEvents({ cookies } as unknown as APIContext)).status).toBe(401);
  });

  it('returns private snapshot and health when authenticated', async () => {
    const cookies = createCookies();
    await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer private-token' },
      }),
      cookies,
    } as unknown as APIContext);

    const dashboard = await getPrivateDashboard({ cookies } as unknown as APIContext);
    const health = await getPrivateHealth({ cookies } as unknown as APIContext);
    expect(dashboard.status).toBe(200);
    expect(health.status).toBe(200);

    const dashboardJson = await dashboard.json();
    const healthJson = await health.json();
    expect(dashboardJson.models).toHaveLength(4);
    expect(dashboardJson.summary.status).toBe('degraded');
    expect(healthJson.ok).toBe(true);
  });

  it('returns 503 for private health when gateway is disconnected', async () => {
    vi.mocked(initializeService).mockResolvedValueOnce({
      getSnapshot: () => ({ ...emptySnapshot(), connectionState: 'error' }),
    } as unknown as GatewayServerService);

    const cookies = createCookies();
    await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer private-token' },
      }),
      cookies,
    } as unknown as APIContext);

    const health = await getPrivateHealth({ cookies } as unknown as APIContext);
    expect(health.status).toBe(503);
    expect((await health.json()).ok).toBe(false);
  });

  it('sets and clears the private session cookie', async () => {
    const cookies = createCookies();

    const unauthorized = await postPrivateSession({
      request: new Request('http://localhost/api/private/session', { method: 'POST', body: JSON.stringify({ token: 'bad' }), headers: { 'Content-Type': 'application/json' } }),
      cookies,
    } as unknown as APIContext);
    expect(unauthorized.status).toBe(401);

    const authorized = await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer private-token' },
      }),
      cookies,
    } as unknown as APIContext);
    expect(authorized.status).toBe(200);
    expect(cookies.jar.get(PRIVATE_SESSION_COOKIE)).toBeTruthy();

    const logout = await deletePrivateSession({ cookies } as unknown as APIContext);
    expect(logout.status).toBe(200);
    expect(cookies.jar.has(PRIVATE_SESSION_COOKIE)).toBe(false);
  });

  it('returns disabled response when private token mode is not configured', async () => {
    process.env.CLAWSPRAWL_MODE = 'public';
    delete process.env.CLAWSPRAWL_PRIVATE_TOKEN;

    const response = await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer anything' },
      }),
      cookies: createCookies(),
    } as unknown as APIContext);

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: 'private-view-disabled' });
  });

  it('returns insecure mode acknowledgment for private session bootstrap', async () => {
    process.env.CLAWSPRAWL_MODE = 'insecure';
    delete process.env.CLAWSPRAWL_PRIVATE_TOKEN;

    const response = await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer ignored' },
      }),
      cookies: createCookies(),
    } as unknown as APIContext);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true });
  });

  it('returns 401 for non-string token value in JSON body', async () => {
    process.env.CLAWSPRAWL_MODE = 'token';
    process.env.CLAWSPRAWL_PRIVATE_TOKEN = 'private-token';

    const response = await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 12345 }),
      }),
      cookies: createCookies(),
    } as unknown as APIContext);

    expect(response.status).toBe(401);
  });

  it('allows private routes in insecure mode without a session', async () => {
    process.env.CLAWSPRAWL_MODE = 'insecure';
    delete process.env.CLAWSPRAWL_PRIVATE_TOKEN;

    const cookies = createCookies();
    expect((await getPrivateDashboard({ cookies } as unknown as APIContext)).status).toBe(200);
    expect((await getPrivateHealth({ cookies } as unknown as APIContext)).status).toBe(200);
    expect((await getPrivateEvents({ cookies } as unknown as APIContext)).status).toBe(200);
  });

  it('rejects form posts and rate-limits repeated bad tokens', async () => {
    const attempt = (headers: Record<string, string>) =>
      postPrivateSession({
        request: new Request('http://localhost/api/private/session', { method: 'POST', headers }),
        cookies: createCookies(),
        clientAddress: '203.0.113.9',
      } as unknown as APIContext);
    expect((await attempt({ 'Content-Type': 'text/plain' })).status).toBe(415);
    const statuses = [];
    for (let i = 0; i < 30; i++) statuses.push((await attempt({ authorization: 'Bearer wrong' })).status);
    expect(statuses[0]).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  });

  it('ends an operator stream once its session is gone', async () => {
    vi.useFakeTimers();
    const cookies = createCookies();
    await postPrivateSession({
      request: new Request('http://localhost/api/private/session', { method: 'POST', headers: { authorization: 'Bearer private-token' } }),
      cookies,
    } as unknown as APIContext);
    const reader = (await getPrivateEvents({ cookies } as unknown as APIContext)).body!.getReader();
    await deletePrivateSession({ cookies } as unknown as APIContext);
    await vi.advanceTimersByTimeAsync(30_000);
    let done = false;
    while (!done) ({ done } = await reader.read());
    expect(done).toBe(true);
    vi.useRealTimers();
  });

  it('returns public and private SSE streams with expected event shapes', async () => {
    const setIntervalMock = vi.spyOn(globalThis, 'setInterval').mockImplementation((cb: TimerHandler) => {
      if (typeof cb === 'function') cb();
      return 1 as unknown as ReturnType<typeof setInterval>;
    });

    const publicResponse = await getPublicEvents({} as unknown as APIContext);
    expect(publicResponse.status).toBe(200);
    const publicReader = publicResponse.body?.getReader();
    await publicReader?.read(); // The reconnect delay.
    const publicChunk = await publicReader?.read();
    const publicText = publicChunk?.value ? new TextDecoder().decode(publicChunk.value) : '';
    expect(publicText).toContain('event: snapshot-updated');
    expect(publicText).not.toContain('gateway-event');
    await publicReader?.cancel();

    const cookies = createCookies();
    await postPrivateSession({
      request: new Request('http://localhost/api/private/session', {
        method: 'POST',
        headers: { authorization: 'Bearer private-token' },
      }),
      cookies,
    } as unknown as APIContext);
    const privateResponse = await getPrivateEvents({ cookies } as unknown as APIContext);
    expect(privateResponse.status).toBe(200);
    const privateReader = privateResponse.body?.getReader();
    await privateReader?.read(); // The reconnect delay.
    const privateChunk = await privateReader?.read();
    const privateText = privateChunk?.value ? new TextDecoder().decode(privateChunk.value) : '';
    expect(privateText).toContain('event: gateway-event');
    await privateReader?.cancel();

    setIntervalMock.mockRestore();
  });
});
