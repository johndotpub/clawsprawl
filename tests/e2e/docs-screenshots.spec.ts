import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

const screenshotDir = path.join(process.cwd(), 'docs', 'screenshots');
const mode = process.env.CLAWSPRAWL_MODE ?? 'public';

test.skip(!process.env.DOCS_SCREENSHOTS, 'Run only when DOCS_SCREENSHOTS=1 is set.');

async function stabilize(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addStyleTag({
    content:
      '*{animation:none!important;transition:none!important;caret-color:transparent!important;} html{scroll-behavior:auto!important;} astro-dev-toolbar{display:none!important;}',
  });
}

async function waitForLiveData(page: Page): Promise<void> {
  // "connected" only proves the browser reached the SSR server; its gateway
  // snapshot can still be empty on first paint (a zero-agent screenshot
  // shipped on 2026-10-27). Wait for a real, positive agent count.
  await expect(page.locator('#fleet-status')).not.toContainText('unknown', { timeout: 20_000 });
  await expect
    .poll(async () => Number.parseInt((await page.locator('#kpi-agents').textContent()) ?? '', 10), {
      timeout: 45_000,
      message: 'waiting for gateway agent data to populate',
    })
    .toBeGreaterThan(0);
  await page.waitForTimeout(1_500);
}

/**
 * Assert the page rendered in the mode this pass intends to capture. A reused
 * dev server keeps the mode it booted with; without this guard the "public"
 * image could silently ship private data. Failing loudly is the only safe move.
 */
async function expectMode(page: Page, expected: 'public' | 'insecure'): Promise<void> {
  const operatorView = (await page.locator('#gateway-event-list').count()) > 0;
  if (expected === 'public' && operatorView) {
    throw new Error('Refusing to capture a public screenshot: the server is in insecure mode (operator view rendered).');
  }
  if (expected === 'insecure' && !operatorView) {
    throw new Error('Refusing to capture an operator screenshot: the server is in public mode.');
  }
}

const VIEWPORTS = [
  ['desktop', { width: 1600, height: 1200 }],
  ['mobile', { width: 390, height: 844 }],
] as const;

async function capture(browser: Browser, expected: 'public' | 'insecure', suffix: string): Promise<void> {
  await mkdir(screenshotDir, { recursive: true });
  for (const [device, viewport] of VIEWPORTS) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.goto('/');
    await waitForLiveData(page);
    await expectMode(page, expected);
    await stabilize(page);
    await page.screenshot({ path: path.join(screenshotDir, `main-overview-${device}-${suffix}.png`), fullPage: true });
    await context.close();
  }
}

test('capture public-locked screenshots (desktop + mobile)', async ({ browser }) => {
  test.skip(mode !== 'public', 'Public-locked screenshots only captured in public mode.');
  test.setTimeout(120_000);
  await capture(browser, 'public', 'public-locked');
});

test('capture private-unlocked screenshots (desktop + mobile)', async ({ browser }) => {
  test.skip(mode !== 'insecure', 'Private-unlocked screenshots only captured in insecure mode.');
  test.setTimeout(120_000);
  await capture(browser, 'insecure', 'private-unlocked');
});
