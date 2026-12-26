import type { APIRoute } from 'astro';
import { initializeService } from '../../../lib/gateway/server-service';
import { sse } from '../../../lib/server/responses';

/** GET /api/public/events: snapshot invalidations only, never event contents. */
export const GET: APIRoute = async () => {
  const service = await initializeService();
  return sse((send) => {
    const notify = () => send('snapshot-updated', { ts: Date.now() });
    notify();
    return service.onSnapshotUpdated(notify);
  });
};
