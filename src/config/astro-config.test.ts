import { describe, expect, it } from 'vitest';
import config from '../../astro.config.mjs';

describe('astro.config build output', () => {
  // Base.astro ships a strict `script-src 'self'; font-src 'self'` CSP, so any
  // inlined <script> or data: font is blocked in production (dev serves files
  // and hides it). Regression guard for the dead prod theme switcher.
  it('never inlines assets', () => {
    expect(config.vite?.build?.assetsInlineLimit).toBe(0);
  });
});
