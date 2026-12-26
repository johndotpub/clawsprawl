import type { APIRoute } from 'astro';
import { createPrivateAuthRequiredResponse, isPrivateRouteAllowed } from '../../../lib/auth/access';
import { buildPrivateSnapshot } from '../../../lib/dashboard/public-private';
import { initializeService } from '../../../lib/gateway/server-service';
import { json } from '../../../lib/server/responses';

/** GET /api/private/dashboard.json: the full operator snapshot. */
export const GET: APIRoute = async ({ cookies }) => {
  if (!isPrivateRouteAllowed(cookies)) return createPrivateAuthRequiredResponse();
  return json(buildPrivateSnapshot((await initializeService()).getSnapshot()));
};
