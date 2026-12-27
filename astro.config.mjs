// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// https://astro.build/config
export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? 'http://localhost:4321',
  output: 'server',
  // The only request body is a login token. The default limit is 1 GB.
  adapter: node({ mode: 'standalone', bodySizeLimit: 16 * 1024 }),
  vite: {
    plugins: [tailwindcss()],
    build: {
      // Never inline assets. The CSP in middleware.ts is `script-src 'self'` and
      // `font-src 'self'`, so Vite's default inlining (inline <script> tags,
      // data: font URIs under 4 KiB) was silently blocked in production: the
      // theme switcher was dead and bundled fonts never loaded. Serving every
      // asset as a file from 'self' keeps the CSP strict with no hashes.
      assetsInlineLimit: 0,
    },
    define: {
      __PACKAGE_VERSION__: JSON.stringify(pkg.version),
    },
  }
});
