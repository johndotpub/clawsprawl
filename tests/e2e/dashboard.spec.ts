import { expect, test, type Page } from '@playwright/test';
import { OPERATOR_TOKEN, URLS } from '../../playwright.config';

/** Fail a test on any page error or console error, CSP violations included. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

const panel = (page: Page, id: string) => page.locator(`#panel-${id}`);
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe('public view', () => {
  test('is a one-page status summary with no operator data', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(URLS.public);
    await expect(page.locator('#fleet-status')).toContainText('degraded');
    await expect(page.locator('#kpi-agents')).toHaveText('2/4 busy');
    await expect(page.locator('#kpi-jobs')).toHaveText('4/5 healthy');
    await expect(panel(page, 'channels')).toContainText('Email');
    await expect(panel(page, 'usage').locator('.bar')).toHaveCount(7);
    await expect(page.locator('article')).toHaveCount(5);
    await expect(page.getByRole('navigation', { name: 'Sections' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /lock/i })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('refuses operator endpoints', async ({ request }) => {
    for (const path of ['dashboard.json', 'events', 'health.json']) {
      expect((await request.get(`${URLS.public}/api/private/${path}`)).status(), path).toBe(401);
    }
  });

  test('sends security headers', async ({ request }) => {
    const headers = (await request.get(`${URLS.public}/api/public/dashboard.json`)).headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['cache-control']).toBe('no-store');
  });
});

test.describe('operator view', () => {
  test('renders every panel with live data', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(URLS.insecure);
    const expected: Record<string, string> = {
      attention: 'mail-digest failed 3 times in a row', gateway: '2026.12.21', channels: '@sprawl-bot', host: 'Ubuntu 26.04 LTS', agents: 'Molt', sessions: '62% of 200k',
      jobs: 'every 30m', usage: '$59.01', breakdown: 'claude-opus-5-6', quotas: 'OpenAI', models: 'Llama 4', tools: 'web_search', skills: 'NOTION_API_KEY', nodes: 'atlas', clients: 'workstation',
      queues: 'working', memory: 'ready', feed: 'session.tool', audit: 'tool.action.finished',
    };
    for (const [id, text] of Object.entries(expected)) await expect(panel(page, id), id).toContainText(text);
    await expect(page.locator('article')).toHaveCount(Object.keys(expected).length);
    expect(errors).toEqual([]);
  });

  test('streams new events and filters them', async ({ page, request }) => {
    await page.goto(URLS.insecure);
    await expect(panel(page, 'feed')).toContainText('backup-verify');
    const name = `probe-${Date.now()}`;
    await request.post('http://127.0.0.1:18790/emit', { data: { event: 'cron', payload: { name } } });
    await expect(panel(page, 'feed')).toContainText(name);
    // Keepalive traffic is hidden until asked for.
    await expect(panel(page, 'feed').getByText('tick', { exact: true })).toHaveCount(0);
    await page.getByText('Filter events').click();
    await page.getByLabel('Keepalive').check();
    await expect(panel(page, 'feed').getByText('tick', { exact: true }).first()).toBeVisible();
    await page.getByLabel('Jobs', { exact: true }).uncheck();
    await expect(panel(page, 'feed')).not.toContainText(name);
  });

  test('navigates by section and marks the current one', async ({ page }) => {
    await page.goto(URLS.insecure);
    await expect(panel(page, 'nodes')).toContainText('atlas');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await nav.getByRole('link', { name: 'Infrastructure' }).click();
    await expect(page.getByRole('heading', { name: 'Infrastructure' })).toBeInViewport();
    await expect(nav.locator('[aria-current]')).toHaveText('Infrastructure');
  });

  test('stays inside the screen on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(URLS.insecure);
    await expect(panel(page, 'jobs')).toContainText('heartbeat');
    expect(await noOverflow(page)).toBe(true);
  });
});

test.describe('operator login', () => {
  test('rejects a bad token, unlocks with the right one, and locks again', async ({ page }) => {
    await page.goto(URLS.token);
    await page.getByText('Operator login', { exact: true }).click();
    const token = page.getByLabel('Operator token');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Enter your operator token' })).toBeVisible();
    await token.fill('wrong');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'not accepted' })).toBeVisible();
    await token.fill(OPERATOR_TOKEN);
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(panel(page, 'sessions')).toContainText('Main session');
    await page.getByRole('button', { name: 'Lock' }).click();
    await expect(page.getByText('Operators also see')).toBeVisible();
    await expect(panel(page, 'sessions')).toHaveCount(0);
  });
});

test.describe('themes', () => {
  test('switch, persist, and ignore an unknown stored theme', async ({ page }) => {
    await page.goto(URLS.public);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-cs-theme', 'sprawl');
    for (const theme of ['cyberpunk', 'midnight', 'ember', 'mono', 'slate']) {
      await page.locator('#cs-theme-select').selectOption(theme);
      await expect(root).toHaveAttribute('data-cs-theme', theme);
    }
    await page.reload();
    await expect(root).toHaveAttribute('data-cs-theme', 'slate');
    await page.evaluate(() => localStorage.setItem('clawsprawl:theme', 'nope'));
    await page.reload();
    await expect(root).toHaveAttribute('data-cs-theme', 'sprawl');
  });
});
