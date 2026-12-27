/**
 * Mainframe profile — branding-only configuration for dashboard chrome.
 *
 * Profiles control the title and description. They contain **zero** operational data — all agent/session/model
 * information comes exclusively from the live WebSocket connection.
 *
 * @see {@link resolveMainframeProfile} in `index.ts` for runtime resolution.
 */
export interface MainframeProfile {
  /** Unique slug used for profile lookup (e.g. `"sprawl-lab"`). */
  id: string;
  /** Human-readable display label (e.g. `"Sprawl Lab"`). */
  label: string;
  /** Header title (e.g. `"Sprawl Lab"`). */
  heroTitle: string;
  /** One sentence about the fleet, shown in the footer. */
  heroDescription: string;
}
