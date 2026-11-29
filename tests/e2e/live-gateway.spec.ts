/**
 * E2E tests against a live OpenClaw gateway.
 *
 * These tests are gated behind the `E2E_LIVE_GATEWAY=1` environment variable
 * and require a running gateway at `http://127.0.0.1:18789` plus the Astro
 * dev server. They exercise the full stack: browser → Astro SSR → gateway.
 *
 * Run:
 *   E2E_LIVE_GATEWAY=1 npx playwright test tests/e2e/live-gateway.spec.ts
 */

import { expect, test } from '@playwright/test';

const LIVE = process.env.E2E_LIVE_GATEWAY === '1';

test.describe('live gateway integration', () => {
  test.skip(!LIVE, 'Skipped — set E2E_LIVE_GATEWAY=1 to enable live gateway E2E tests');

  test('GET /api/public/dashboard.json returns valid public snapshot with live data', async ({ request }) => {
    const response = await request.get('/api/public/dashboard.json');
    expect(response.ok()).toBe(true);

    const data = await response.json();
    expect(data.connectionState).toBe('connected');
    expect(Array.isArray(data.agents)).toBe(true);
    expect(Array.isArray(data.sessions)).toBe(true);
    expect(Array.isArray(data.models)).toBe(true);
    expect(data.status).toBeTruthy();
    expect(data.health).toBeTruthy();
    expect(data.sessions).toEqual([]);
    expect(data.presence).toEqual([]);
    expect(data.configData).toBeNull();
  });

  test('GET /api/private/health.json requires private auth by default', async ({ request }) => {
    const response = await request.get('/api/private/health.json');
    expect(response.status()).toBe(401);

    const data = await response.json();
    expect(data.error).toBe('private-auth-required');
  });

  test('legacy mixed routes return 410', async ({ request }) => {
    const [dashboard, events, health] = await Promise.all([
      request.get('/api/dashboard.json'),
      request.get('/api/events'),
      request.get('/api/health.json'),
    ]);

    expect(dashboard.status()).toBe(410);
    expect(events.status()).toBe(410);
    expect(health.status()).toBe(410);
  });

  test('SSE /api/public/events connects and receives ping', async ({ page }) => {
    test.setTimeout(60_000); // keepalive is 30s; wait safely past it
    // Navigate first so the relative EventSource URL resolves against the
    // page origin (page.evaluate on about:blank makes '/api/...' invalid).
    await page.goto('/');
    const pingReceived = await page.evaluate(async () => {
      return new Promise<boolean>((resolve) => {
        const es = new EventSource('/api/public/events');
        const timeout = setTimeout(() => { es.close(); resolve(false); }, 45_000);
        es.addEventListener('ping', () => {
          clearTimeout(timeout);
          es.close();
          resolve(true);
        });
        // EventSource auto-reconnects on transient errors; don't bail on the
        // first onerror — only the hard timeout above resolves false.
        es.onerror = () => { /* keep waiting for the keepalive ping */ };
      });
    });

    expect(pingReceived).toBe(true);
  });

  test('homepage renders the public status page by default', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('#fleet-status')).not.toContainText('unknown', { timeout: 15_000 });
    await expect(page.locator('#gateway-agent-list li').first()).toBeVisible({ timeout: 5_000 });

    for (const id of ['gateway-status-list', 'gateway-health-list', 'gateway-agent-list', 'gateway-cron-list', 'gateway-usage-cost-list', 'gateway-tool-catalog-list', 'gateway-skills-list']) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    for (const id of ['gateway-event-list', 'gateway-session-list', 'gateway-model-list', 'gateway-presence-list']) {
      await expect(page.locator(`#${id}`)).toHaveCount(0);
    }
    await expect(page.getByText('The operator view adds')).toBeVisible();
  });

  test('public snapshot exposes only the fleet summary', async ({ request }) => {
    const data = await (await request.get('/api/public/dashboard.json')).json();
    expect(Object.keys(data).sort()).toEqual(['connectionState', 'lastSuccessfulSnapshotAt', 'lastUpdatedAt', 'shutdown', 'stale', 'summary']);
    expect(Array.isArray(data.summary.agents)).toBe(true);
    expect(data.models).toBeUndefined();
  });
});
