import type { APIRoute } from 'astro';
import { createPrivateAuthRequiredResponse, isPrivateRouteAllowed } from '../../../lib/auth/access';
import { initializeService } from '../../../lib/gateway/server-service';
import type { FeedEvent } from '../../../lib/dashboard/events';
import { sse } from '../../../lib/server/responses';

/** GET /api/private/events: live gateway events plus snapshot invalidations. */
export const GET: APIRoute = async ({ cookies }) => {
  if (!isPrivateRouteAllowed(cookies)) return createPrivateAuthRequiredResponse();
  const service = await initializeService();
  return sse(
    (send) => {
      const forward = (event: FeedEvent) => send('gateway-event', event);
      const notify = () => send('snapshot-updated', { ts: Date.now() });
      // Replay the buffer so the feed is useful from the first paint.
      service.recentEvents().forEach(forward);
      notify();
      const offEvent = service.onEvent(forward);
      const offSnapshot = service.onSnapshotUpdated(notify);
      return () => {
        offEvent();
        offSnapshot();
      };
    },
    () => isPrivateRouteAllowed(cookies),
  );
};
