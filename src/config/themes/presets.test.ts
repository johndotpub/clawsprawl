import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTheme } from './index';
import { BUILTIN_THEMES } from './presets';
import { THEME_TOKENS } from './types';

type Rgb = [number, number, number];

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const linear = (color: Rgb): Rgb => color.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb;
/** What `color-mix(in srgb, a 14%, transparent)` over `b` looks like: a status badge. */
const tint = (a: Rgb, b: Rgb): Rgb => a.map((c, i) => c * 0.14 + b[i]! * 0.86) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** Perceived difference: OKLab distance x 100. Below about 15, two colors are easy to confuse. */
function difference(a: Rgb, b: Rgb): number {
  const lab = (color: Rgb): Rgb => {
    const [r, g, bl] = linear(color);
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * bl);
    const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * bl);
    const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * bl);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
  };
  const other = lab(b);
  return 100 * Math.hypot(...lab(a).map((value, i) => value - other[i]!));
}

describe.each(BUILTIN_THEMES)('theme $id', ({ tokens }) => {
  const color = (name: string) => rgb(tokens[`--color-terminal-${name}` as keyof typeof tokens]);

  it('sets every token, and nothing else', () => {
    expect(Object.keys(tokens).sort()).toEqual([...THEME_TOKENS].sort());
    for (const value of Object.values(tokens)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('is dark', () => {
    expect(luminance(color('bg'))).toBeLessThan(0.02);
  });

  it('keeps all text readable (WCAG AA, 4.5:1)', () => {
    for (const background of ['bg', 'surface', 'surface-2']) {
      for (const text of ['text', 'muted', 'accent', 'cyan', 'error']) {
        expect(contrast(color(text), color(background)), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const status of ['green', 'amber', 'error', 'muted']) {
      expect(contrast(color(status), tint(color(status), color('surface'))), `${status} badge`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps ok, warning, error and inactive tellable apart', () => {
    const states = ['green', 'amber', 'error', 'muted'];
    for (const [i, a] of states.entries()) {
      for (const b of states.slice(i + 1)) expect(difference(color(a), color(b)), `${a} vs ${b}`).toBeGreaterThanOrEqual(15);
    }
  });
});

describe('theme list', () => {
  it('has unique ids, and falls back to the default', () => {
    expect(new Set(BUILTIN_THEMES.map(({ id }) => id)).size).toBe(BUILTIN_THEMES.length);
    expect(resolveTheme('ember').id).toBe('ember');
    for (const id of ['nope', null, undefined]) expect(resolveTheme(id).id).toBe('sprawl');
  });

  it('matches the defaults in global.css', () => {
    const css = readFileSync('src/styles/global.css', 'utf8');
    const defaults = Object.fromEntries([...css.matchAll(/^ {2}(--color-terminal-[\w-]+): (#\w+);/gm)].map(([, name, value]) => [name, value]));
    expect(defaults).toEqual(resolveTheme().tokens);
  });

  it('matches the ids that `npm run ops -- theme` accepts', () => {
    const script = readFileSync('scripts/cs-ops.sh', 'utf8');
    expect(/^THEME_IDS="(.*)"$/m.exec(script)?.[1]?.split(' ')).toEqual(BUILTIN_THEMES.map(({ id }) => id));
  });
});
