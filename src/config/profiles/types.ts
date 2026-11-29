/**
 * Mainframe profile — branding-only configuration for dashboard chrome.
 *
 * Profiles control the header title and tagline. They contain **zero** operational data — all agent/session/model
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
  /** Header tagline: one sentence shown under the title on wide screens. */
  heroDescription: string;
  /** @deprecated Unused since the header redesign; kept so existing local profiles still compile. */
  heroTag?: string;
  /** @deprecated Unused: the gateway port is no longer shown (recon surface). */
  statGateway?: string;
  /** @deprecated Unused since the header redesign. */
  statAccess?: string;
}
