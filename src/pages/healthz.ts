import type { APIRoute } from 'astro';
import { json } from '../lib/server/responses';

/** GET /healthz: the process is alive. Says nothing about the gateway, so a gateway outage never restarts the container. */
export const GET: APIRoute = () => json({ ok: true });
