/**
 * Fleet summary: the aggregate "is the fleet alive?" view.
 *
 * This is the ONLY gateway-derived data the public status page receives
 * (see public-private.ts). It is deliberately counts, booleans and names an
 * operator chose to publish (agent names, channel labels): no model names,
 * versions, ports, costs, session keys, account IDs or error strings.
 * The private view gets the same object, so header KPIs render identically.
 */
import { buildAttention, isFailing } from "./attention";
import type { DashboardSnapshot } from "./snapshot";

/** Overall fleet state shown in the header status pill. */
export type FleetStatus = "ok" | "degraded" | "down" | "unknown";

/** Public-safe agent presence. */
export interface FleetAgent {
  id: string;
  name?: string;
  emoji?: string;
  /** An agent run is active in at least one of its sessions. */
  busy: boolean;
  /** Epoch ms of the agent's most recently updated session. */
  lastActiveAt?: number;
  sessions: number;
}

/** Aggregate fleet view shared by the public and private snapshots. */
export interface FleetSummary {
  status: FleetStatus;
  agents: FleetAgent[];
  channels: Array<{ id: string; label: string; up: boolean }>;
  cron: { total: number; healthy: number; failing: number; nextRunAt?: number };
  /** Total tokens per day, oldest first, at most 7 days. No cost. */
  tokensDaily: Array<{ date: string; tokens: number }>;
  toolCount: number;
  skillCount: number;
}

const TOKEN_HISTORY_DAYS = 7;

function summarizeAgents(snapshot: DashboardSnapshot): FleetAgent[] {
  return snapshot.agents.map(({ id, name, emoji }) => {
    const own = snapshot.sessions.filter((session) => session.agentId === id);
    const lastActiveAt = own.reduce((latest, session) => Math.max(latest, session.updatedAt ?? 0), 0);
    return {
      id,
      ...(name ? { name } : {}),
      ...(emoji ? { emoji } : {}),
      busy: own.some((session) => session.running),
      ...(lastActiveAt > 0 ? { lastActiveAt } : {}),
      sessions: own.length,
    };
  });
}

function summarizeStatus(snapshot: DashboardSnapshot): FleetStatus {
  if (!snapshot.lastSuccessfulSnapshotAt) return snapshot.connectionError ? "down" : "unknown";
  if (snapshot.connectionState !== "connected") return "down";
  const hasError = buildAttention(snapshot).some((item) => item.tone === "error");
  return snapshot.stale || hasError ? "degraded" : "ok";
}

/** Build the aggregate fleet summary from a full server snapshot. */
export function buildFleetSummary(snapshot: DashboardSnapshot): FleetSummary {
  const jobs = snapshot.cronJobs.filter((job) => job.enabled);
  const failing = jobs.filter(isFailing).length;
  const nextRunAt = snapshot.scheduler?.nextWakeAt;
  return {
    status: summarizeStatus(snapshot),
    agents: summarizeAgents(snapshot),
    channels: (snapshot.health?.channels ?? []).map(({ id, label, up }) => ({ id, label, up })),
    cron: { total: jobs.length, healthy: jobs.length - failing, failing, ...(nextRunAt ? { nextRunAt } : {}) },
    tokensDaily: (snapshot.usage?.days ?? []).slice(-TOKEN_HISTORY_DAYS).map(({ date, tokens }) => ({ date, tokens })),
    toolCount: snapshot.tools.reduce((count, group) => count + group.tools.length, 0),
    skillCount: snapshot.skills.length,
  };
}
