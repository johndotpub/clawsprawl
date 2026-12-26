import type { APIRoute } from 'astro';
import {
  checkAuthRateLimit,
  clearAuthFailures,
  clearPrivateViewSession,
  getAccessConfig,
  getAccessState,
  isPrivateViewConfigured,
  isValidPrivateToken,
  readBearerToken,
  recordAuthFailure,
  resolveClientIp,
  setPrivateViewSession,
} from '../../../lib/auth/access';

/** Socket peer address; Astro throws when the adapter cannot provide it. */
function readClientAddress(context: { clientAddress?: string }): string | undefined {
  try {
    return context.clientAddress;
  } catch {
    return undefined;
  }
}

/** Create a private-view session from a validated ClawSprawl bearer token. */
export const POST: APIRoute = async (context) => {
  const { request, cookies } = context;
  const clientIp = resolveClientIp(request, readClientAddress(context));
  if (!checkAuthRateLimit(clientIp)) {
    return new Response(JSON.stringify({ ok: false, error: 'rate-limited' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const accessState = getAccessState(cookies);
  if (accessState.insecureModeEnabled) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!isPrivateViewConfigured()) {
    return new Response(JSON.stringify({ ok: false, error: 'private-view-disabled' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeaderToken = readBearerToken(request);

  let resolvedToken: string | undefined;
  if (authHeaderToken) {
    resolvedToken = authHeaderToken;
  } else {
    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return new Response(JSON.stringify({ ok: false, error: 'invalid-content-type' }), {
        status: 415,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    resolvedToken = await request.json()
      .catch(() => ({}))
      .then((r: { token?: unknown }) => typeof r.token === 'string' ? r.token : undefined);
  }

  if (!isValidPrivateToken(resolvedToken)) {
    recordAuthFailure(clientIp);
    return new Response(JSON.stringify({ ok: false, error: 'invalid-token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  clearAuthFailures(clientIp);
  setPrivateViewSession(cookies);
  const expiresInSeconds = getAccessConfig().sessionMaxAgeHours * 3600;
  return new Response(JSON.stringify({ ok: true, expiresInSeconds }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

/** Clear the authenticated private-view session cookie. */
export const DELETE: APIRoute = async ({ cookies }) => {
  clearPrivateViewSession(cookies);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
