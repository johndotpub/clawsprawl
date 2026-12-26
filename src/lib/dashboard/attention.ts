/**
 * "What needs me right now?" Every known problem in one ranked list.
 *
 * One rule set drives both views: operators see the items, and the public
 * status page only learns whether any `error` exists (summary.ts).
 */
import { usedPercent } from "./adapters";
import { formatAge, plural } from "./format";
import type { DashboardSnapshot } from "./snapshot";

export interface AttentionItem {
  tone: "error" | "warn";
  /** Where the problem is: `Channel`, `Job`, `Quota`… */
  area: string;
  /**
   * Identifies the problem itself: the same while its wording or tone changes,
   * different for two things that share a name.
   */
  key: string;
  text: string;
  detail?: string;
}

export const QUOTA_WARN_PERCENT = 80;
const QUOTA_ERROR_PERCENT = 100;
export const DISK_WARN_PERCENT = 90;
const DISK_ERROR_PERCENT = 97;
export const MEMORY_WARN_PERCENT = 95;

const FAILED_RUN = /^(error|failed|failure|timeout)$/i;

/** Did the job's most recent run fail? */
export function isFailing(job: { enabled: boolean; lastStatus?: string }): boolean {
  return job.enabled && FAILED_RUN.test(job.lastStatus ?? "");
}

export function buildAttention(s: DashboardSnapshot, now = Date.now()): AttentionItem[] {
  const items: AttentionItem[] = [];
  const add = (tone: AttentionItem["tone"], area: string, subject: string, message: string, detail?: string, id = subject) =>
    items.push({ tone, area, key: `${area}/${id}`, text: `${subject} ${message}`.trim(), ...(detail ? { detail } : {}) });

  // Everything below may be out of date without a live connection, so say so first.
  const lastUpdate = s.lastSuccessfulSnapshotAt && `Showing data from ${formatAge(Date.parse(s.lastSuccessfulSnapshotAt), now)}.`;
  if (s.connectionError) {
    add("error", "Connection", s.connectionError.code, "", [s.connectionError.hint, lastUpdate].filter(Boolean).join(" "), "gateway");
  } else if (lastUpdate && s.connectionState !== "connected") {
    add("error", "Connection", "Contact lost,", "reconnecting", lastUpdate, "gateway");
  } else if (lastUpdate && s.stale) {
    add("error", "Connection", "No fresh data", "", lastUpdate, "gateway");
  }
  for (const hint of s.scopeHints) add("warn", "Access", hint.method, `needs ${hint.missingScopes.join(", ")}`);

  if (s.health && !s.health.ok) add("error", "Gateway", "Health check", "is failing");
  if (s.system?.loopDegraded) add("warn", "Gateway", "Event loop", "is degraded", s.system.loopReasons.join(", "));
  if (s.health?.crashes) add("warn", "Gateway", "Crashed", `${plural(s.health.crashes, "time")} recently`);
  if (s.status?.modelRuntimeDegraded) add("warn", "Gateway", "Model runtime", "is degraded");

  for (const channel of s.health?.channels ?? []) {
    if (!channel.up) add("error", "Channel", channel.label, "is down", channel.error, channel.id);
  }
  for (const issue of s.channels?.issues ?? []) add("warn", "Channel", `${issue.channel}:`, issue.message, issue.fix, `${issue.channel}/${issue.message}`);

  for (const agent of s.agents) if (agent.degraded) add("warn", "Agent", agent.name ?? agent.id, "is degraded", undefined, agent.id);

  for (const job of s.cronJobs) {
    if (job.autoDisabled) {
      add("error", "Job", job.name, "was switched off after repeated failures", job.lastError, job.id);
    } else if (isFailing(job)) {
      add("error", "Job", job.name, job.consecutiveErrors > 1 ? `failed ${job.consecutiveErrors} times in a row` : "failed", job.lastError, job.id);
    } else if (job.enabled && job.deliveryError) {
      add("warn", "Job", job.name, "ran but was not delivered", job.deliveryError, `${job.id}/delivery`);
    }
  }
  if (s.scheduler && !s.scheduler.enabled) add("warn", "Job", "Scheduler", "is disabled");

  for (const backup of s.backups) {
    const overdue = backup.everyMs !== undefined && backup.lastOkAt !== undefined && now - backup.lastOkAt > 2 * backup.everyMs;
    if (backup.failed) add("error", "Backup", backup.name, "failed", backup.error);
    else if (overdue) add("warn", "Backup", backup.name, "is overdue", `Last good backup ${formatAge(backup.lastOkAt!, now)}`);
    if (backup.pushFailed) add("warn", "Backup", backup.name, "was not copied off the host", backup.error, `${backup.name}/copy`);
  }

  const failedPlugins = new Set([...(s.status?.failedPlugins ?? []), ...(s.health?.pluginErrors ?? [])]);
  for (const name of failedPlugins) add("error", "Plugin", name, "failed to load");
  for (const name of s.status?.degradedPlugins ?? []) add("warn", "Plugin", name, "is degraded");
  for (const name of s.status?.degradedSecrets ?? []) add("warn", "Secret", name, "is degraded");

  for (const auth of s.modelAuth) {
    if (auth.status === "expired") add("error", "Model auth", auth.provider, "sign-in expired");
    if (auth.status === "expiring") {
      add("warn", "Model auth", auth.provider, `sign-in expires ${auth.expiresAt ? formatAge(auth.expiresAt, now) : "soon"}`);
    }
    if (auth.status === "missing") add("warn", "Model auth", auth.provider, "has no credentials");
  }
  for (const { server, state } of s.mcpAuth) {
    if (state !== "authorized") add("warn", "MCP", server, "needs sign-in");
  }
  for (const quota of s.quotas) {
    if (quota.error) add("warn", "Quota", `${quota.provider}:`, quota.error, undefined, `${quota.provider}/error`);
    for (const window of quota.windows) {
      if (window.usedPercent < QUOTA_WARN_PERCENT) continue;
      add(
        window.usedPercent >= QUOTA_ERROR_PERCENT ? "error" : "warn",
        "Quota",
        `${quota.provider} ${window.label}`,
        `at ${Math.round(window.usedPercent)}%`,
        window.resetAt ? `Resets ${formatAge(window.resetAt, now)}` : undefined,
      );
    }
  }

  const disk = usedPercent(s.system?.diskTotal, s.system?.diskFree);
  if (disk !== undefined && disk >= DISK_WARN_PERCENT) {
    add(disk >= DISK_ERROR_PERCENT ? "error" : "warn", "Host", "Disk", `is ${Math.round(disk)}% full`);
  }
  const memory = usedPercent(s.system?.memoryTotal, s.system?.memoryFree);
  if (memory !== undefined && memory >= MEMORY_WARN_PERCENT) add("warn", "Host", "Memory", `is ${Math.round(memory)}% used`);
  if (s.memory?.embedding === "failed") add("warn", "Memory", "Embedding provider", "is failing", s.memory.error);

  for (const node of s.nodes) {
    if (node.pendingApproval) add("warn", "Node", node.name, "is waiting for approval", undefined, node.id);
    else if (node.updateRequired) add("warn", "Node", node.name, "needs an update", undefined, node.id);
  }
  for (const lane of s.lanes) {
    // A full lane with nothing waiting is just busy.
    if (lane.blockedBy && lane.queued > 0) add("warn", "Queue", lane.lane, "is full", `${plural(lane.queued, "task")} waiting`);
  }
  if (s.updateAvailable) {
    add("warn", "Update", `OpenClaw ${s.updateAvailable.latestVersion}`, "is available", `Running ${s.updateAvailable.currentVersion}`);
  }

  return items.sort((a, b) => Number(b.tone === "error") - Number(a.tone === "error"));
}

