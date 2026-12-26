/**
 * Branding chosen by the operator. Read at runtime first, so one container
 * image can serve any profile or theme; Vite inlines the build-time value.
 */
import { resolveMainframeProfile } from './profiles';
import { resolveTheme } from './themes';

export const activeProfile = () => resolveMainframeProfile(process.env.PUBLIC_MAINFRAME_PROFILE ?? import.meta.env.PUBLIC_MAINFRAME_PROFILE);

export const activeTheme = () => resolveTheme(process.env.PUBLIC_CLAWSPRAWL_THEME ?? import.meta.env.PUBLIC_CLAWSPRAWL_THEME);
