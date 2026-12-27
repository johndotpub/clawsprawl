import type { APIRoute } from 'astro';
import { buildPublicSnapshot } from '../../../lib/dashboard/public-private';
import { initializeService } from '../../../lib/gateway/server-service';
import { json } from '../../../lib/server/responses';

/** GET /api/public/dashboard.json: the status-page allowlist, serialized as-is. */
export const GET: APIRoute = async () => json(buildPublicSnapshot((await initializeService()).getSnapshot()));
