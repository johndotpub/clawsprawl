/**
 * Fleet summary: the aggregate "is the fleet alive?" view.
 *
 * This is the ONLY gateway-derived data the public status page receives
 * (see public-private.ts). It is deliberately counts, booleans and names an
 * operator chose to publish (agent names, channel labels): no model names,
 * versions, ports, costs, session keys, account IDs or error strings.
 * The private view gets the same object, so header KPIs render identically.
 */
import type { DashboardSnapshot } from "../gateway/server-service";
import { asString, extractChannelHealth, latestCronRunsByJob } from "./adapters";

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

/** Public-safe channel liveness. */
export interface FleetChannel {
  id: string;
  label: string;
  up: boolean;
}

/** Aggregate fleet view shared by the public and private snapshots. */
export interface FleetSummary {
  status: FleetStatus;
  agents: FleetAgent[];
  channels: FleetChannel[];
  cron: { total: number; healthy: number; failing: number; nextRunAt?: number };
  /** Total tokens per day, oldest first, at most 7 days. No cost. */
  tokensDaily: Array<{ date: string; tokens: number }>;
  toolCount: number;
  skillCount: number;
}

const FAILED_RUN = /^(error|failed|failure|timeout)$/i;
const TOKEN_HISTORY_DAYS = 7;

function agentOf(sessionKey: string): string {
  return sessionKey.startsWith("agent:") ? (sessionKey.split(":")[1] ?? "") : "";
}

function summarizeAgents(snapshot: DashboardSnapshot): FleetAgent[] {
  const busy = new Set(snapshot.activeRunIds.map(agentOf));
  return snapshot.agents.map((agent) => {
    const own = snapshot.sessions.filter(
      (session) => asString(session.agentId, agentOf(session.key)) === agent.id,
    );
    const lastActiveAt = own.reduce<number | undefined>((latest, session) => {
      const ts = typeof session.updatedAt === "number" ? session.updatedAt : undefined;
      return ts !== undefined && (latest === undefined || ts > latest) ? ts : latest;
    }, undefined);
    const identity = (agent.identity ?? {}) as Record<string, unknown>;
    const emoji = asString(identity.emoji, asString(agent.emoji, ""));
    const name = asString(agent.name, asString(identity.name, ""));
    return {
      id: agent.id,
      ...(name ? { name } : {}),
      ...(emoji ? { emoji } : {}),
      busy: busy.has(agent.id),
      ...(lastActiveAt !== undefined ? { lastActiveAt } : {}),
      sessions: own.length,
    };
  });
}

function summarizeChannels(snapshot: DashboardSnapshot): FleetChannel[] {
  // Reuse the panel's parser so public and private views never disagree.
  return extractChannelHealth(snapshot.health).map((channel) => ({
    id: channel.channel,
    label: channel.label,
    // Running, and either not probed or the probe passed.
    up: channel.running && (!channel.probed || channel.probeOk),
  }));
}

function summarizeCron(snapshot: DashboardSnapshot): FleetSummary["cron"] {
  const enabled = snapshot.cronJobs.filter((job) => job.enabled !== false);
  const latest = latestCronRunsByJob(snapshot.cronRuns);
  const failing = enabled.filter((job) => {
    const run = latest.get(job.id) ?? latest.get(job.name);
    return run !== undefined && FAILED_RUN.test(asString(run.status, ""));
  }).length;
  const nextRunAt = snapshot.cronScheduler?.nextWakeAtMs;
  return {
    total: enabled.length,
    healthy: enabled.length - failing,
    failing,
    ...(typeof nextRunAt === "number" ? { nextRunAt } : {}),
  };
}

function summarizeStatus(
  snapshot: DashboardSnapshot,
  channels: FleetChannel[],
  cron: FleetSummary["cron"],
): FleetStatus {
  if (!snapshot.lastSuccessfulSnapshotAt) return "unknown";
  if (snapshot.connectionState !== "connected") return "down";
  const degraded =
    snapshot.stale ||
    snapshot.health?.ok === false ||
    channels.some((channel) => !channel.up) ||
    cron.failing > 0;
  return degraded ? "degraded" : "ok";
}

/** Build the aggregate fleet summary from a full server snapshot. */
export function buildFleetSummary(snapshot: DashboardSnapshot): FleetSummary {
  const channels = summarizeChannels(snapshot);
  const cron = summarizeCron(snapshot);
  return {
    status: summarizeStatus(snapshot, channels, cron),
    agents: summarizeAgents(snapshot),
    channels,
    cron,
    tokensDaily: (snapshot.usageCost?.daily ?? [])
      .slice(-TOKEN_HISTORY_DAYS)
      .map((day) => ({ date: day.date, tokens: day.totalTokens })),
    toolCount: (snapshot.toolsCatalog?.groups ?? []).reduce((n, group) => n + group.tools.length, 0),
    skillCount: snapshot.skillsStatus?.skills.length ?? 0,
  };
}
