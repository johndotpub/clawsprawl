/**
 * A theme is one value per `--color-terminal-*` token. The defaults live in
 * the `@theme` block of `src/styles/global.css`. Every theme is dark.
 */
export const THEME_TOKENS = [
  '--color-terminal-bg',
  '--color-terminal-surface',
  '--color-terminal-surface-2',
  '--color-terminal-border',
  '--color-terminal-text',
  '--color-terminal-muted',
  /** The theme's signature color: brand and current section. Never a status. */
  '--color-terminal-accent',
  /** Charts, links and focus. */
  '--color-terminal-cyan',
  /** Status: ok, warning, error. They must stay tellable apart in every theme. */
  '--color-terminal-green',
  '--color-terminal-amber',
  '--color-terminal-error',
] as const;

export interface ClawSprawlTheme {
  /** Unique slug, e.g. `sprawl`. */
  id: string;
  /** Name shown in the switcher. */
  label: string;
  tokens: Record<(typeof THEME_TOKENS)[number], string>;
}

export const DEFAULT_THEME_ID = 'sprawl';
