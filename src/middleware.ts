import { defineMiddleware } from 'astro:middleware';
import { createPrivateAuthRequiredResponse, isPrivateRouteAllowed, requiresPrivateSession } from './lib/auth/access';
import { randomUUID } from 'node:crypto';

const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const PAGE_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

// Node ignores SIGTERM as a container's first process unless it is handled.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => process.exit(0));

export const onRequest = defineMiddleware(async (context, next) => {
  if (requiresPrivateSession(context.url.pathname) && !isPrivateRouteAllowed(context.cookies)) {
    return createPrivateAuthRequiredResponse();
  }

  const response = await next();

  const corsOrigin = process.env.CORS_ALLOW_ORIGIN;
  if (corsOrigin) {
    response.headers.set('Access-Control-Allow-Origin', corsOrigin);
  }

  response.headers.set('X-Request-ID', randomUUID());
  response.headers.set('Strict-Transport-Security', 'max-age=63072000');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()');
  response.headers.set('Content-Security-Policy', context.url.pathname.startsWith('/api/') ? API_CSP : PAGE_CSP);

  // Repetitive JSON and HTML shrink about tenfold. Event streams must not be buffered.
  const compressible = /json|html/.test(response.headers.get('Content-Type') ?? '');
  if (!response.body || !compressible || !/\bgzip\b/.test(context.request.headers.get('Accept-Encoding') ?? '')) return response;
  response.headers.set('Content-Encoding', 'gzip');
  response.headers.append('Vary', 'Accept-Encoding');
  response.headers.delete('Content-Length');
  return new Response(response.body.pipeThrough(new CompressionStream('gzip')), { status: response.status, headers: response.headers });
});