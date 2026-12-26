import type { APIRoute } from 'astro';
import { initializeService } from '../lib/gateway/server-service';
import { json } from '../lib/server/responses';

/** GET /readyz: 200 while the gateway is connected and the data is fresh, otherwise 503. For uptime monitors. */
export const GET: APIRoute = async () => {
  const { connectionState, stale } = (await initializeService()).getSnapshot();
  const ok = connectionState === 'connected' && !stale;
  return json({ ok }, ok ? 200 : 503);
};
