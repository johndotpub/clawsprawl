import type { ClawSprawlTheme } from './types';

/** Built-in themes, in the order the switcher shows them. */
export const BUILTIN_THEMES: ClawSprawlTheme[] = [
  // Neon green on black. Must match the defaults in `global.css`.
  {
    id: 'sprawl',
    label: 'Sprawl',
    tokens: {
      '--color-terminal-bg': '#0a0a0a',
      '--color-terminal-surface': '#111111',
      '--color-terminal-surface-2': '#151515',
      '--color-terminal-border': '#2a2a2a',
      '--color-terminal-text': '#e6e6e6',
      '--color-terminal-muted': '#9a9a9a',
      '--color-terminal-accent': '#00ff41',
      '--color-terminal-cyan': '#00d4ff',
      '--color-terminal-green': '#00ff41',
      '--color-terminal-amber': '#ffb000',
      '--color-terminal-error': '#ff4d4f',
    },
  },
  // Magenta and cyan neon on deep purple.
  {
    id: 'cyberpunk',
    label: 'Cyberpunk',
    tokens: {
      '--color-terminal-bg': '#0d0220',
      '--color-terminal-surface': '#160832',
      '--color-terminal-surface-2': '#1d0a3f',
      '--color-terminal-border': '#3b1a6b',
      '--color-terminal-text': '#f4e6ff',
      '--color-terminal-muted': '#a48cc2',
      '--color-terminal-accent': '#ff2bd6',
      '--color-terminal-cyan': '#00f0ff',
      '--color-terminal-green': '#2bff88',
      '--color-terminal-amber': '#ffb52b',
      '--color-terminal-error': '#ff4d5e',
    },
  },
  // Deep navy with cool blue accents.
  {
    id: 'midnight',
    label: 'Midnight',
    tokens: {
      '--color-terminal-bg': '#070d1a',
      '--color-terminal-surface': '#0d1830',
      '--color-terminal-surface-2': '#11203f',
      '--color-terminal-border': '#1e3a66',
      '--color-terminal-text': '#d6e2ff',
      '--color-terminal-muted': '#8aa0c4',
      '--color-terminal-accent': '#5ab8ff',
      '--color-terminal-cyan': '#5ab8ff',
      '--color-terminal-green': '#5bd6a0',
      '--color-terminal-amber': '#ffb454',
      '--color-terminal-error': '#ff6b81',
    },
  },
  // Warm charcoal with a forge-orange accent.
  {
    id: 'ember',
    label: 'Ember',
    tokens: {
      '--color-terminal-bg': '#150a06',
      '--color-terminal-surface': '#1f120b',
      '--color-terminal-surface-2': '#2a1810',
      '--color-terminal-border': '#4a2a1a',
      '--color-terminal-text': '#f4e3d6',
      '--color-terminal-muted': '#b39478',
      '--color-terminal-accent': '#ff8c42',
      '--color-terminal-cyan': '#e8c39e',
      '--color-terminal-green': '#7fcf7a',
      '--color-terminal-amber': '#ffb81a',
      '--color-terminal-error': '#ff5a52',
    },
  },
  // Grayscale. Only status has color.
  {
    id: 'mono',
    label: 'Mono',
    tokens: {
      '--color-terminal-bg': '#0b0b0b',
      '--color-terminal-surface': '#161616',
      '--color-terminal-surface-2': '#1c1c1c',
      '--color-terminal-border': '#3a3a3a',
      '--color-terminal-text': '#e8e8e8',
      '--color-terminal-muted': '#969696',
      '--color-terminal-accent': '#ffffff',
      '--color-terminal-cyan': '#c4c4c4',
      '--color-terminal-green': '#6fcf97',
      '--color-terminal-amber': '#ecb040',
      '--color-terminal-error': '#ff6e6e',
    },
  },
  // Desaturated blue-gray.
  {
    id: 'slate',
    label: 'Slate',
    tokens: {
      '--color-terminal-bg': '#0f1419',
      '--color-terminal-surface': '#161c24',
      '--color-terminal-surface-2': '#1c242e',
      '--color-terminal-border': '#2c3947',
      '--color-terminal-text': '#cdd6e0',
      '--color-terminal-muted': '#96a1ad',
      '--color-terminal-accent': '#6cb6ff',
      '--color-terminal-cyan': '#6cb6ff',
      '--color-terminal-green': '#7ee787',
      '--color-terminal-amber': '#e3b341',
      '--color-terminal-error': '#ff7b72',
    },
  },
];
