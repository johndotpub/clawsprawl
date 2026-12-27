import { BUILTIN_THEMES } from './presets';
import { DEFAULT_THEME_ID, type ClawSprawlTheme } from './types';

/** The theme with this id, or the default. */
export function resolveTheme(id?: string | null): ClawSprawlTheme {
  const find = (wanted?: string | null) => BUILTIN_THEMES.find((theme) => theme.id === wanted);
  return find(id) ?? find(DEFAULT_THEME_ID)!;
}
