import { expect, test } from '@playwright/test';

test.skip(!process.env.E2E_COVERAGE, 'Run only in e2e coverage mode.');

interface CoverageFunction {
  ranges?: Array<{ count: number; startOffset: number; endOffset: number }>;
}

interface CoverageEntry {
  url?: string;
  ranges?: Array<{ start: number; end: number }>;
  functions?: Array<CoverageFunction>;
}

function isAppEntry(entry: CoverageEntry): boolean {
  const url = String(entry?.url ?? '');
  if (!url) return true;
  if (url.includes('/src/')) return true;
  if (url.includes('/_astro/')) return true;
  if (url.includes('/@fs/') && url.includes('/src/')) return true;
  return false;
}

function usedBytes(entry: CoverageEntry): number {
  const mergeRanges = (ranges: Array<{ start: number; end: number }>): number => {
    if (ranges.length === 0) {
      return 0;
    }

    const sorted = [...ranges].sort((left, right) => left.start - right.start);
    const merged: Array<{ start: number; end: number }> = [];

    for (const range of sorted) {
      const last = merged[merged.length - 1];
      if (!last || range.start > last.end) {
        merged.push({ ...range });
      } else if (range.end > last.end) {
        last.end = range.end;
      }
    }

    return merged.reduce((sum, range) => sum + (range.end - range.start), 0);
  };

  if (Array.isArray(entry?.ranges)) {
    return mergeRanges(entry.ranges.map((range: { start: number; end: number }) => ({ start: range.start, end: range.end })));
  }
  if (Array.isArray(entry?.functions)) {
    const ranges = entry.functions.flatMap((fn: CoverageFunction) => {
      if (!Array.isArray(fn?.ranges)) {
        return [];
      }
      return fn.ranges
        .filter((range: { count: number }) => range.count > 0)
        .map((range: { startOffset: number; endOffset: number }) => ({ start: range.startOffset, end: range.endOffset }));
    });
    return mergeRanges(ranges);
  }
  return 0;
}

test('e2e code coverage for dashboard runtime is >= 80%', async ({ page }) => {
  await page.coverage.startJSCoverage({ resetOnNavigation: false });

  // Serve a realistic public snapshot so the panel renderers actually run.
  const now = Date.now();
  await page.route('**/api/public/dashboard.json', (route) => route.fulfill({ json: {
    connectionState: 'connected',
    lastUpdatedAt: new Date(now).toISOString(),
    lastSuccessfulSnapshotAt: new Date(now).toISOString(),
    stale: false,
    shutdown: null,
    summary: {
      status: 'degraded',
      agents: [{ id: 'ceo', name: 'CEO', busy: true, lastActiveAt: now - 60_000, sessions: 2 }, { id: 'ops', busy: false, sessions: 0 }],
      channels: [{ id: 'discord', label: 'Discord', up: true }, { id: 'email', label: 'Email', up: false }],
      cron: { total: 3, healthy: 2, failing: 1, nextRunAt: now + 600_000 },
      tokensDaily: [{ date: '2026-11-28', tokens: 1200 }, { date: '2026-11-29', tokens: 3400 }],
      toolCount: 27,
      skillCount: 72,
    },
  } }));

  await page.goto('/');
  await expect(page.locator('#kpi-agents')).toHaveText('2 agents · 1 busy');
  // Exercise the interactive paths: theme switch and, where the page offers
  // it, the operator login form's validation.
  await page.locator('#cs-theme-select').selectOption('midnight');
  const login = page.locator('details.operator-login > summary');
  if (await login.count()) {
    await login.click();
    await page.locator('#private-view-form button[type="submit"]').click();
  }

  const entries = await page.coverage.stopJSCoverage();

  const appEntries = entries.filter(isAppEntry);

  const total = appEntries.reduce((sum, entry) => {
    const source = String((entry as { source?: string; text?: string }).source ?? (entry as { text?: string }).text ?? '');
    return sum + source.length;
  }, 0);
  const used = appEntries.reduce((sum, entry) => sum + usedBytes(entry), 0);
  const percent = total > 0 ? (used / total) * 100 : 0;

  console.log(`E2E runtime code coverage: ${percent.toFixed(2)}%`);

  expect(appEntries.length).toBeGreaterThan(0);
  expect(percent).toBeGreaterThanOrEqual(80);
});
