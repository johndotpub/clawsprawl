/**
 * Public/private dashboard payload shaping.
 *
 * The public snapshot is an allowlist by construction: connection metadata
 * plus the aggregate {@link FleetSummary}, and nothing else. No raw gateway
 * payload (models, versions, tool/skill names, channel accounts, costs,
 * session keys, error strings) can reach an anonymous viewer, because none
 * is copied in. Adding a public field means adding it to the summary.
 */
import type { DashboardSnapshot } from "./snapshot";
import { buildFleetSummary, type FleetSummary } from "./summary";

/** What an anonymous visitor receives from `/api/public/dashboard.json`. */
export interface PublicSnapshot
  extends Pick<DashboardSnapshot, "connectionState" | "lastUpdatedAt" | "lastSuccessfulSnapshotAt" | "stale"> {
  /**
   * Gateway restart notice, ETA only: the gateway's `reason` is free text
   * (can carry error detail), so it never reaches anonymous viewers.
   */
  shutdown: { restartExpectedMs?: number } | null;
  summary: FleetSummary;
}

/** The operator payload: the whole snapshot plus the shared summary. */
export type PrivateSnapshot = DashboardSnapshot & { summary: FleetSummary };

/** Serialize the public status-page snapshot for unauthenticated viewers. */
export function buildPublicSnapshot(snapshot: DashboardSnapshot): PublicSnapshot {
  const eta = snapshot.shutdown?.restartExpectedMs;
  return {
    connectionState: snapshot.connectionState,
    lastUpdatedAt: snapshot.lastUpdatedAt,
    lastSuccessfulSnapshotAt: snapshot.lastSuccessfulSnapshotAt,
    stale: snapshot.stale,
    shutdown: snapshot.shutdown && (eta === undefined ? {} : { restartExpectedMs: eta }),
    summary: buildFleetSummary(snapshot),
  };
}

/** Serialize the full private snapshot (plus the shared summary) for operators. */
export function buildPrivateSnapshot(snapshot: DashboardSnapshot): PrivateSnapshot {
  return { ...snapshot, summary: buildFleetSummary(snapshot) };
}
