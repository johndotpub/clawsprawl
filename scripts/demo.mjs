#!/usr/bin/env node
/** `npm run demo`: the operator view on sample data. No gateway or .env needed. */
import { dev } from 'astro';
import { startMockGateway } from '../tests/support/mock-gateway.mjs';

const { url } = await startMockGateway();
Object.assign(process.env, { OPENCLAW_GATEWAY_WS_URL: url, OPENCLAW_GATEWAY_TOKEN: 'demo', CLAWSPRAWL_MODE: 'insecure' });
await dev({ server: { host: '127.0.0.1' } });
