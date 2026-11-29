/**
 * Public/private dashboard payload shaping.
 *
 * The public snapshot is an allowlist by construction: connection metadata
 * plus the aggregate {@link FleetSummary}, and nothing else. No raw gateway
 * payload (models, versions, tool/skill names, channel accounts, costs,
 * session keys, error strings) can reach an anonymous viewer, because none
 * is copied in. Adding a public field means adding it to the summary.
 */
import type { EventFrame } from "../gateway/types";
import type { DashboardSnapshot } from "../gateway/server-service";
import { buildFleetSummary, type FleetSummary } from "./summary";

/** What an anonymous visitor receives from `/api/public/dashboard.json`. */
export interface PublicSnapshot {
  connectionState: DashboardSnapshot["connectionState"];
  lastUpdatedAt: string | null;
  lastSuccessfulSnapshotAt: string | null;
  stale: boolean;
  /**
   * Gateway restart notice, ETA only: the gateway's `reason` is free text
   * (can carry error detail), so it never reaches anonymous viewers.
   */
  shutdown: { restartExpectedMs?: number } | null;
  summary: FleetSummary;
}

/** Serialize the public status-page snapshot for unauthenticated viewers. */
export function buildPublicSnapshot(snapshot: DashboardSnapshot): PublicSnapshot {
  return {
    connectionState: snapshot.connectionState,
    lastUpdatedAt: snapshot.lastUpdatedAt,
    lastSuccessfulSnapshotAt: snapshot.lastSuccessfulSnapshotAt,
    stale: snapshot.stale,
    shutdown: snapshot.shutdown
      ? snapshot.shutdown.restartExpectedMs !== undefined
        ? { restartExpectedMs: snapshot.shutdown.restartExpectedMs }
        : {}
      : null,
    summary: buildFleetSummary(snapshot),
  };
}

/** Serialize the full private snapshot (plus the shared summary) for operators. */
export function buildPrivateSnapshot(
  snapshot: DashboardSnapshot,
): DashboardSnapshot & { summary: FleetSummary } {
  return { ...snapshot, summary: buildFleetSummary(snapshot) };
}

/** Private dashboards receive the full gateway event frame. */
export function buildPrivateEvent(event: EventFrame): EventFrame {
  return event;
}
