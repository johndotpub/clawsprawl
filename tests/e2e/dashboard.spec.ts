import { expect, test, type Page } from '@playwright/test';
import { OPERATOR_TOKEN, URLS } from '../../playwright.config';
import { resolveTheme } from '../../src/config/themes';
import { BUILTIN_THEMES } from '../../src/config/themes/presets';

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

  test('cannot be framed, and refuses oversized logins', async ({ request }) => {
    expect((await request.get(URLS.public)).headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    const login = await request.post(`${URLS.token}/api/private/session`, { data: { token: 'x'.repeat(100_000) } });
    expect(login.ok()).toBe(false);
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
      attention: 'mail-digest failed 3 times in a row', gateway: 'Ubuntu 26.04 LTS', channels: '@sprawl-bot', agents: 'Molt', sessions: '62% of 200k',
      jobs: 'every 30m', usage: '$59.01', breakdown: 'claude-opus-5-6', quotas: 'OpenAI', models: 'Llama 4', tools: 'web_search', skills: 'NOTION_API_KEY', nodes: 'atlas', clients: 'workstation',
      queues: 'working', backups: 'workspace', memory: 'ready', feed: 'session.tool', audit: 'tool.action.finished',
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

test.describe('monitoring', () => {
  test('health endpoints answer, and the tab shows trouble', async ({ page, request }) => {
    expect(await (await request.get(`${URLS.public}/healthz`)).json()).toEqual({ ok: true });
    const ready = await request.get(`${URLS.public}/readyz`);
    expect([ready.status(), await ready.json()]).toEqual([200, { ok: true }]);
    await page.goto(URLS.insecure);
    await expect(page).toHaveTitle(/^\(2\) degraded · /);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image/);
  });

  test('a problem links to its panel', async ({ page }) => {
    await page.goto(URLS.insecure);
    await panel(page, 'attention').getByRole('link', { name: /mail-digest/ }).click();
    await expect(panel(page, 'jobs')).toBeInViewport();
    // From the wall, which has no jobs panel, it opens the full dashboard.
    await page.goto(`${URLS.insecure}/?wall`);
    await panel(page, 'attention').getByRole('link', { name: /mail-digest/ }).click();
    await expect(panel(page, 'jobs')).toContainText('mail-digest');
  });

  for (const [view, url] of [['public', URLS.public], ['operator', URLS.insecure]] as const) {
    test(`the ${view} wall view fits one TV screen`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.goto(`${url}/?wall`);
      await expect(panel(page, 'agents')).toContainText('Molt');
      await expect(page.locator('#cs-theme-select, footer, .section-nav')).toHaveCount(0);
      expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight])).toEqual([true, true]);
      expect(errors).toEqual([]);
    });
  }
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

test.describe('while the operator is reading', () => {
  test('losing contact is the first problem on the list', async ({ page, context }) => {
    await page.clock.install();
    await page.goto(URLS.insecure);
    await expect(panel(page, 'attention')).toContainText('Email is down');
    await context.setOffline(true);
    await page.clock.runFor(31_000);
    await expect(panel(page, 'attention').locator('li').first()).toContainText('Contact lost');
    await expect(page.locator('#fleet-status')).toContainText('stale');
  });

  test('updates leave selected text and the open feed alone', async ({ page }) => {
    await page.clock.install();
    await page.goto(URLS.insecure);
    const agents = panel(page, 'agents');
    await expect(agents).toContainText('active 1m ago');
    await agents.locator('li').first().selectText();
    await page.clock.runFor(130_000);
    expect(await page.evaluate(() => String(getSelection()))).toContain('Molt');
    await expect(agents).toContainText('active 1m ago');
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await page.clock.runFor(10_000);
    await expect(agents).toContainText('active 3m ago');
  });

  test('only panels that scroll are tab stops, and the current section is marked', async ({ page }) => {
    await page.goto(URLS.insecure);
    await expect(panel(page, 'memory')).toContainText('ready');
    const wrong = await page.locator('.panel-body').evaluateAll((nodes) => nodes.filter((node) => node.hasAttribute('tabindex') !== node.scrollHeight > node.clientHeight + 1).map((node) => node.id));
    expect(wrong).toEqual([]);
    await expect(page.locator('.section-nav a[aria-current="true"]')).toHaveText('Overview');
  });
});

test.describe('themes', () => {
  const background = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const toRgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

  test('every theme recolors the whole page', async ({ page }) => {
    await page.goto(URLS.insecure);
    const badge = page.locator('#panel-channels .status-ok').first();
    await expect(badge).toBeVisible();
    for (const { id, tokens } of BUILTIN_THEMES) {
      await page.locator('#cs-theme-select').selectOption(id);
      await expect(page.locator('html')).toHaveCSS('background-color', toRgb(tokens['--color-terminal-bg']));
      await expect(page.locator('.panel').first()).toHaveCSS('background-color', toRgb(tokens['--color-terminal-surface']));
      await expect(page.locator('.brand > span').first()).toHaveCSS('color', toRgb(tokens['--color-terminal-accent']));
      await expect(badge).toHaveCSS('color', toRgb(tokens['--color-terminal-green']));
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', tokens['--color-terminal-bg']);
    }
  });

  test('a saved theme applies before the first paint, and in other tabs', async ({ page, context }) => {
    await page.goto(URLS.public);
    const other = await context.newPage();
    await other.goto(URLS.public);
    await page.locator('#cs-theme-select').selectOption('slate');
    await expect(other.locator('#cs-theme-select')).toHaveValue('slate');

    // Hold back the app's scripts: the theme must not depend on them.
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/_astro/*.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(URLS.public, { waitUntil: 'commit' });
    await expect(page.locator('.site-header')).toBeVisible();
    expect(await background(page)).toBe(toRgb(resolveTheme('slate').tokens['--color-terminal-bg']));
    release();
  });

  test('the server default applies, also when the saved theme is unknown', async ({ page }) => {
    await page.goto(URLS.token);
    await expect(page.locator('#cs-theme-select')).toHaveValue('ember');
    await page.evaluate(() => localStorage.setItem('clawsprawl:theme', 'nope'));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-cs-theme', 'ember');
    await expect(page.locator('#cs-theme-select')).toHaveValue('ember');
  });
});
