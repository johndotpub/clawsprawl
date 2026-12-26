/**
 * Access-mode and private-session auth helpers for dashboard API routes.
 *
 * Security model:
 * - `public` mode exposes only `/api/public/*`
 * - `token` mode requires bearer bootstrap then server-backed private session
 * - `insecure` mode auto-allows private routes for private-network deployments
 */
import type { AstroCookies } from 'astro';
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';

export const PRIVATE_SESSION_COOKIE = 'clawsprawl_private_session';
export const DEFAULT_SESSION_MAX_AGE_HOURS = 24;
export const MAX_SESSION_MAX_AGE_HOURS = 24;

export type ClawSprawlMode = 'public' | 'token' | 'insecure';

export interface AccessConfig {
  mode: ClawSprawlMode;
  privateToken: string | null;
  sessionMaxAgeHours: number;
}

export interface PrivateSessionRecord {
  id: string;
  expiresAt: number;
  createdAt: number;
}

export interface AccessState {
  mode: ClawSprawlMode;
  privateConfigured: boolean;
  privateViewEnabled: boolean;
  insecureModeEnabled: boolean;
}

const privateSessions = new Map<string, PrivateSessionRecord>();
const MAX_SESSIONS = 10_000;
const SESSION_PRUNE_INTERVAL_MS = 5 * 60 * 1000;

const pruneInterval = setInterval(() => pruneExpiredPrivateSessions(), SESSION_PRUNE_INTERVAL_MS);
pruneInterval.unref?.();

function safeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

const AUTH_RATE_LIMIT_MAX_ATTEMPTS = 10;
const AUTH_RATE_LIMIT_LOCKOUT_MS = 15 * 60 * 1000;
const AUTH_FAILURES_MAX_ENTRIES = 50_000;
const AUTH_FAILURES_STALE_MS = 24 * 60 * 60 * 1000;
const authFailures = new Map<string, { count: number; lockedUntil: number; lastSeenAt: number }>();

const authFailuresPruneInterval = setInterval(() => pruneStaleAuthFailures(), SESSION_PRUNE_INTERVAL_MS);
authFailuresPruneInterval.unref?.();

export function checkAuthRateLimit(ip: string): boolean {
  const record = authFailures.get(ip);
  if (!record) return true;
  if (record.lockedUntil && Date.now() < record.lockedUntil) return false;
  return true;
}

export function recordAuthFailure(ip: string): void {
  const now = Date.now();
  const previous = authFailures.get(ip);
  // A lockout that has run out clears the slate.
  const expired = previous && previous.lockedUntil > 0 && now >= previous.lockedUntil;
  const record = !previous || expired ? { count: 0, lockedUntil: 0, lastSeenAt: now } : previous;
  record.count++;
  record.lastSeenAt = now;
  if (record.count >= AUTH_RATE_LIMIT_MAX_ATTEMPTS) {
    record.lockedUntil = now + AUTH_RATE_LIMIT_LOCKOUT_MS;
  }
  authFailures.set(ip, record);
  if (authFailures.size > AUTH_FAILURES_MAX_ENTRIES) {
    pruneStaleAuthFailures(now);
  }
}

/** A successful login forgives earlier typos. */
export function clearAuthFailures(ip: string): void {
  authFailures.delete(ip);
}

function pruneStaleAuthFailures(now = Date.now()): void {
  for (const [ip, record] of authFailures) {
    const isLocked = record.lockedUntil && now < record.lockedUntil;
    const isStale = (now - record.lastSeenAt) > AUTH_FAILURES_STALE_MS;
    if (!isLocked && isStale) {
      authFailures.delete(ip);
    }
  }
}

function normalizeMode(value: string | undefined): ClawSprawlMode {
  switch (value?.trim().toLowerCase()) {
    case 'token':
      return 'token';
    case 'insecure':
      return 'insecure';
    default:
      return 'public';
  }
}

function parseSessionMaxAgeHours(value: string | undefined): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return DEFAULT_SESSION_MAX_AGE_HOURS;
  }
  return Math.min(MAX_SESSION_MAX_AGE_HOURS, Math.round(numeric));
}

export function getAccessConfig(): AccessConfig {
  return {
    mode: normalizeMode(process.env.CLAWSPRAWL_MODE),
    privateToken: process.env.CLAWSPRAWL_PRIVATE_TOKEN?.trim() || null,
    sessionMaxAgeHours: parseSessionMaxAgeHours(process.env.CLAWSPRAWL_SESSION_MAX_AGE_HOURS),
  };
}

export function getAccessState(cookies: AstroCookies): AccessState {
  const config = getAccessConfig();
  const privateConfigured = config.mode === 'token' && Boolean(config.privateToken);
  const insecureModeEnabled = config.mode === 'insecure';
  const privateViewEnabled = insecureModeEnabled || hasPrivateViewSession(cookies);

  return {
    mode: config.mode,
    privateConfigured,
    privateViewEnabled,
    insecureModeEnabled,
  };
}

export function getPrivateSessionCookieOptions(sessionMaxAgeHours?: number) {
  const maxAge = (sessionMaxAgeHours ?? getAccessConfig().sessionMaxAgeHours) * 3600;
  return {
    httpOnly: true,
    // Keep secure cookies on in production; allow local HTTP dev ergonomics.
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export function isPrivateViewConfigured(): boolean {
  const config = getAccessConfig();
  return config.mode === 'token' && Boolean(config.privateToken);
}

let insecureModeWarned = false;

function isInsecurePrivateModeEnabled(): boolean {
  const enabled = getAccessConfig().mode === 'insecure';
  // Warn once per process: this runs on every private request and every
  // private SSE heartbeat, so an unconditional warn floods the logs.
  if (enabled && !insecureModeWarned) {
    insecureModeWarned = true;
    console.warn('[clawsprawl:auth] WARNING: CLAWSPRAWL_MODE=insecure — private routes are exposed without authentication');
  }
  return enabled;
}

/**
 * Private API paths that must stay reachable without a session.
 * `POST /api/private/session` is how a session is created (it does its own
 * token check + rate limiting); `DELETE` only clears the caller's cookie.
 */
const PRIVATE_AUTH_EXEMPT_PATHS = new Set(['/api/private/session']);

/** Whether the middleware must demand a private session for this path. */
export function requiresPrivateSession(pathname: string): boolean {
  if (!pathname.startsWith('/api/private/')) return false;
  return !PRIVATE_AUTH_EXEMPT_PATHS.has(pathname.replace(/\/+$/, ''));
}

function isTrustProxyEnabled(): boolean {
  const raw = process.env.CLAWSPRAWL_TRUST_PROXY;
  return raw === '1' || raw === 'true';
}

/**
 * Resolve the client address used as the auth rate-limit key.
 *
 * - No trusted proxy: the socket peer address. Client-supplied headers
 *   (`X-Forwarded-For`, `X-Real-IP`) are ignored, otherwise an attacker
 *   rotates them to dodge the lockout.
 * - Trusted proxy: the RIGHTMOST `X-Forwarded-For` entry, i.e. the hop the
 *   trusted proxy appended. The leftmost entry is client-controlled.
 */
export function resolveClientIp(request: Request, clientAddress?: string): string {
  if (isTrustProxyEnabled()) {
    const hops = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    const lastHop = hops.at(-1);
    if (lastHop) return lastHop;
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }
  return clientAddress?.trim() || 'unknown';
}

export function isPrivateRouteAllowed(cookies: AstroCookies): boolean {
  if (isInsecurePrivateModeEnabled()) return true;
  return hasPrivateViewSession(cookies);
}

export function isValidPrivateToken(token: string | undefined): boolean {
  const { mode, privateToken } = getAccessConfig();
  return mode === 'token' && Boolean(privateToken) && safeTokenEqual(token?.trim() ?? '', privateToken ?? '');
}

export function readBearerToken(request: Request): string | undefined {
  const authorization = request.headers.get('authorization');
  if (!authorization) return undefined;
  const trimmed = authorization.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return undefined;
  const value = trimmed.slice(7).trim();
  return value.length > 0 ? value : undefined;
}

function pruneExpiredPrivateSessions(now = Date.now()): void {
  for (const [id, session] of privateSessions) {
    if (session.expiresAt <= now) privateSessions.delete(id);
  }
}

export function hasPrivateViewSession(cookies: AstroCookies): boolean {
  if (isInsecurePrivateModeEnabled()) return true;
  pruneExpiredPrivateSessions();
  const id = cookies.get(PRIVATE_SESSION_COOKIE)?.value;
  return Boolean(id && privateSessions.has(id));
}

export function setPrivateViewSession(cookies: AstroCookies): PrivateSessionRecord {
  pruneExpiredPrivateSessions();
  if (privateSessions.size >= MAX_SESSIONS) {
    throw new Error('Session store full');
  }
  const { sessionMaxAgeHours } = getAccessConfig();
  const now = Date.now();
  const session: PrivateSessionRecord = {
    id: randomUUID(),
    createdAt: now,
    expiresAt: now + sessionMaxAgeHours * 60 * 60 * 1000,
  };
  privateSessions.set(session.id, session);
  cookies.set(PRIVATE_SESSION_COOKIE, session.id, getPrivateSessionCookieOptions());
  return session;
}

export function clearPrivateViewSession(cookies: AstroCookies): void {
  const id = cookies.get(PRIVATE_SESSION_COOKIE)?.value;
  if (id) privateSessions.delete(id);
  cookies.delete(PRIVATE_SESSION_COOKIE, { path: '/' });
}

export function clearPrivateSessionsForTest(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('clearPrivateSessionsForTest is only available in test environment');
  }
  privateSessions.clear();
}

export function createPrivateAuthRequiredResponse(): Response {
  return new Response(JSON.stringify({ ok: false, error: 'private-auth-required' }), {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    },
  });
}
