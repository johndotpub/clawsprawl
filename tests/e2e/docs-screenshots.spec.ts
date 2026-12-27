import { expect, test } from '@playwright/test';
import { URLS } from '../../playwright.config';

/** Regenerates docs/screenshots from the sample fleet: `npm run docs:screenshots`. */
test.skip(!process.env.DOCS_SCREENSHOTS, 'Set DOCS_SCREENSHOTS=1 to regenerate the docs images.');

for (const [view, url] of [['public', URLS.public], ['operator', URLS.insecure]] as const) {
  for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
    test(`${view} ${device}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(url);
      await expect(page.locator('#panel-usage .bar').first()).toBeVisible();
      if (view === 'operator') await expect(page.locator('#panel-memory')).toContainText('ready');
      if (view === 'operator') await expect(page.locator('#panel-feed')).toContainText('session.tool');
      // A phone page is several screens long: the first one is enough.
      await page.screenshot({ path: `docs/screenshots/${view}-${device}.png`, fullPage: device === 'desktop', animations: 'disabled' });
    });
  }
}
