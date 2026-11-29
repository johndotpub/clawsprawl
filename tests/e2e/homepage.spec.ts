import { expect, test } from '@playwright/test';

/** Status-page payload as `/api/public/dashboard.json` serves it. */
const now = Date.now();
const publicSnapshot = {
  connectionState: 'connected',
  lastUpdatedAt: new Date(now - 5_000).toISOString(),
  lastSuccessfulSnapshotAt: new Date(now - 5_000).toISOString(),
  stale: false,
  shutdown: null,
  summary: {
    status: 'degraded',
    agents: [
      { id: 'ceo', name: 'CEO', emoji: '🦞', busy: true, lastActiveAt: now - 60_000, sessions: 2 },
      { id: 'ops', busy: false, sessions: 0 },
    ],
    channels: [
      { id: 'discord', label: 'Discord', up: true },
      { id: 'email', label: 'Email', up: false },
    ],
    cron: { total: 3, healthy: 2, failing: 1, nextRunAt: now + 30 * 60_000 },
    tokensDaily: [{ date: '2026-11-28', tokens: 1200 }, { date: '2026-11-29', tokens: 3400 }],
    toolCount: 27,
    skillCount: 72,
  },
};

test('header, sections and the operator notice render', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
  await expect(page.locator('#fleet-status')).toBeVisible();
  for (const section of ['Overview', 'Agents & Sessions', 'Schedules', 'Models & Usage', 'Capabilities']) {
    await expect(page.getByRole('heading', { level: 2, name: section })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: section })).toBeVisible();
  }
  // Operator-only sections are not in the public nav or body.
  await expect(page.getByRole('heading', { level: 2, name: 'Infrastructure' })).toHaveCount(0);
  await expect(page.getByText('The operator view adds')).toBeVisible();
});

test('public view renders the fleet summary and no private panels', async ({ page }) => {
  await page.route('**/api/public/dashboard.json', (route) => route.fulfill({ json: publicSnapshot }));
  await page.goto('/');

  await expect(page.locator('#fleet-status')).toContainText('degraded');
  await expect(page.locator('#kpi-agents')).toHaveText('2 agents · 1 busy');
  await expect(page.locator('#kpi-channels')).toHaveText('1/2 channels up');
  await expect(page.locator('#kpi-cron')).toHaveText('2/3 jobs healthy');
  await expect(page.locator('#gateway-agent-list')).toContainText('CEO');
  await expect(page.locator('#gateway-health-list')).toContainText('down');
  await expect(page.locator('#gateway-tool-catalog-list')).toHaveText('27 tools');
  await expect(page.locator('#gateway-usage-cost-list svg.sparkline')).toBeVisible();

  for (const id of ['gateway-event-list', 'gateway-session-list', 'gateway-model-list', 'gateway-presence-list', 'gateway-memory-status-list']) {
    await expect(page.locator(`#${id}`)).toHaveCount(0);
  }
});

test('mobile layout does not introduce horizontal overflow', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route('**/api/public/dashboard.json', (route) => route.fulfill({ json: publicSnapshot }));

  await page.goto('/');
  await expect(page.locator('#kpi-agents')).toHaveText('2 agents · 1 busy');

  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(hasOverflow).toBe(false);
  await context.close();
});
