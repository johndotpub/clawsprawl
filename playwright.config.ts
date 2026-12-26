import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run the production build (`npm run start`) against the mock
 * gateway, once per access mode. That covers what a dev server hides: the
 * start script's permission flags, the CSP, and bundled assets.
 */
const GATEWAY_PORT = 18790;
export const OPERATOR_TOKEN = 'e2e-operator-token';
export const URLS = { public: 'http://127.0.0.1:4401', token: 'http://127.0.0.1:4402', insecure: 'http://127.0.0.1:4403' };

const app = (mode: keyof typeof URLS, theme = '') => ({
  command: 'npm run start',
  url: URLS[mode],
  reuseExistingServer: false,
  env: {
    HOST: '127.0.0.1',
    PORT: new URL(URLS[mode]).port,
    CLAWSPRAWL_MODE: mode,
    PUBLIC_CLAWSPRAWL_THEME: theme,
    CLAWSPRAWL_PRIVATE_TOKEN: OPERATOR_TOKEN,
    OPENCLAW_GATEWAY_TOKEN: 'mock',
    OPENCLAW_GATEWAY_WS_URL: `ws://127.0.0.1:${GATEWAY_PORT}/ws`,
  },
});

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  outputDir: 'test-results',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'retain-on-failure',
    // Use an installed Chrome instead of Playwright's download when set.
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  webServer: [
    { command: `node tests/support/mock-gateway.mjs ${GATEWAY_PORT}`, url: `http://127.0.0.1:${GATEWAY_PORT}`, reuseExistingServer: false },
    app('public'),
    app('token', 'ember'),
    app('insecure'),
  ],
});
