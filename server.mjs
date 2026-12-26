/**
 * Production entry: Astro's server, plus what it leaves out.
 *
 * - Node ignores SIGTERM as a container's first process unless it is handled.
 * - Astro loads the app on the first request. Asking for /readyz right away
 *   connects to the gateway, so alerts work before anyone opens the page.
 */
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => process.exit(0));

await import('./dist/server/entry.mjs');

// `||`, because an empty value in .env means unset, as it does to Astro.
const HOST = process.env.HOST || 'localhost';
const PORT = process.env.PORT || '4321';
const host = ['0.0.0.0', '::'].includes(HOST) ? '127.0.0.1' : HOST.includes(':') ? `[${HOST}]` : HOST;
for (let attempt = 0; attempt < 20; attempt += 1) {
  try {
    await fetch(`http://${host}:${PORT}/readyz`);
    break;
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
