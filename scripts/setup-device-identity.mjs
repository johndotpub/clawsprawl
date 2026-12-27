#!/usr/bin/env node
/**
 * Print a new OpenClaw device identity, ready to paste into .env.
 *
 * The device id is the SHA-256 of the raw Ed25519 public key, which is how the
 * gateway checks it. Keys are printed on one line, with `\n` for newlines, so
 * any .env reader can load them.
 */
import { createHash, generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
// The raw key is the last 32 bytes of the DER encoding.
const id = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)).digest('hex');
const line = (pem) => pem.trim().replaceAll('\n', '\\n');

console.log(`CLAWSPRAWL_DEVICE_ID=${id}
CLAWSPRAWL_DEVICE_PUBLIC_KEY="${line(publicKey.export({ type: 'spki', format: 'pem' }))}"
CLAWSPRAWL_DEVICE_PRIVATE_KEY="${line(privateKey.export({ type: 'pkcs8', format: 'pem' }))}"`);

// Instructions go to stderr, so `npm run -s setup:device >> .env` works.
console.error(`
Add these lines to .env and keep the private key secret. Start ClawSprawl,
then approve it on the gateway host:

  openclaw devices list
  openclaw devices approve <requestId>`);
