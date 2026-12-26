#!/usr/bin/env node
/** `npm run demo`: the operator view on sample data. No gateway or .env needed. */
import { spawn } from 'node:child_process';
import { startMockGateway } from '../tests/support/mock-gateway.mjs';

const { url } = await startMockGateway();
const astro = spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1'], {
  stdio: 'inherit',
  env: { ...process.env, OPENCLAW_GATEWAY_WS_URL: url, OPENCLAW_GATEWAY_TOKEN: 'demo', CLAWSPRAWL_MODE: 'insecure' },
});
astro.on('exit', (code) => process.exit(code ?? 0));
