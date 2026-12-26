import type { APIRoute } from 'astro';
import { createPrivateAuthRequiredResponse, isPrivateRouteAllowed } from '../../../lib/auth/access';
import { CLIENT_VERSION } from '../../../lib/gateway/protocol';
import { initializeService } from '../../../lib/gateway/server-service';
import { json } from '../../../lib/server/responses';

/** GET /api/private/health.json: gateway connection health (503 when not connected). */
export const GET: APIRoute = async ({ cookies }) => {
  if (!isPrivateRouteAllowed(cookies)) return createPrivateAuthRequiredResponse();
  const snapshot = (await initializeService()).getSnapshot();
  const ok = snapshot.connectionState === 'connected';
  return json(
    {
      ok,
      connectionState: snapshot.connectionState,
      connectionError: snapshot.connectionError,
      lastUpdatedAt: snapshot.lastUpdatedAt,
      lastSuccessfulSnapshotAt: snapshot.lastSuccessfulSnapshotAt,
      stale: snapshot.stale,
      reconnectCount: snapshot.reconnectCount,
      errorCount: snapshot.errorCount,
      serverVersion: snapshot.serverVersion,
      clientVersion: CLIENT_VERSION,
      availableMethods: snapshot.availableMethods.length,
    },
    ok ? 200 : 503,
  );
};
