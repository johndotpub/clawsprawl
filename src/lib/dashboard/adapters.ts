/**
 * Normalizers: raw gateway RPC payloads in, typed snapshot rows out.
 *
 * Written against OpenClaw 2026.12.21 payloads. Every field is read
 * defensively, so a missing or oddly typed value drops out instead of
 * throwing, and only allowlisted fields are copied (see snapshot.ts).
 */
import { formatDuration } from "./format";
import type {
  AgentRow,
  AuditRow,
  AuthRow,
  BackupRow,
  ChannelAccountRow,
  ChannelsInfo,
  CronJobRow,
  HealthInfo,
  JobRun,
  LaneRow,
  McpAuthRow,
  MemoryInfo,
  ModelRow,
  NodeRow,
  PresenceRow,
  QuotaRow,
  SchedulerInfo,
  SessionRow,
  SkillRow,
  StatusInfo,
  SystemHistory,
  SystemInfo,
  SystemSample,
  ToolGroupRow,
  UsageBreakdown,
  UsageInfo,
} from "./snapshot";

type Rec = Record<string, unknown>;

// --- Field readers ---------------------------------------------------------

function rec(value: unknown): Rec {
  return typeof value === "object" && value !== null ? (value as Rec) : {};
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** Object rows of `payload[key]` (or of a bare array). Non-objects are skipped. */
function rows(payload: unknown, key: string): Rec[] {
  const list = Array.isArray(payload) ? payload : rec(payload)[key];
  return Array.isArray(list) ? list.filter((v): v is Rec => typeof v === "object" && v !== null) : [];
}

/** Drop `undefined` values so optional fields stay absent. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** Name of a degraded thing: a plain string, or the first id-like field of an object. */
function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const r = rec(entry);
    const name = str(entry) ?? str(r.name) ?? str(r.pluginId) ?? str(r.id) ?? str(r.ownerId) ?? str(r.owner) ?? str(r.path);
    return name ? [name] : [];
  });
}

// --- Fleet -----------------------------------------------------------------

export function normalizeAgents(payload: unknown): AgentRow[] {
  return rows(payload, "agents").flatMap((agent) => {
    const id = str(agent.id);
    if (!id) return [];
    const identity = rec(agent.identity);
    return [
      compact({
        id,
        name: str(agent.name) ?? str(identity.name),
        emoji: str(identity.emoji) ?? str(agent.emoji),
        model: str(agent.model) ?? str(rec(agent.model).primary),
        degraded: agent.status === "degraded",
      }),
    ];
  });
}

/** `agent:<id>:…` session keys name their agent. */
export function agentOfKey(key: string): string {
  return key.startsWith("agent:") ? (key.split(":")[1] ?? "") : "";
}

/**
 * Is a session row running an agent turn? `hasActiveRun` is authoritative; a
 * present `activeRunIds` array is the exact set. Otherwise the gateway did
 * not say, which is not the same as idle.
 */
export function readRunning(row: Rec): boolean | undefined {
  return bool(row.hasActiveRun) ?? (Array.isArray(row.activeRunIds) ? row.activeRunIds.length > 0 : undefined);
}

export function normalizeSessions(payload: unknown): SessionRow[] {
  return rows(payload, "sessions").flatMap((row) => {
    const key = str(row.key);
    if (!key) return [];
    return [
      compact({
        key,
        agentId: str(row.agentId) ?? agentOfKey(key),
        title: str(row.displayName) ?? str(row.label) ?? str(row.derivedTitle) ?? key,
        kind: str(row.classification) ?? str(row.kind),
        channel: str(row.channel),
        model: str(row.model),
        status: str(row.status),
        updatedAt: num(row.updatedAt),
        totalTokens: num(row.totalTokens),
        contextTokens: num(row.contextTokens),
        running: readRunning(row),
        waitingFor: strings(row.yieldWaitReasons)[0],
        lastError: str(row.lastRunError),
      }),
    ];
  });
}

// --- Automation ------------------------------------------------------------

function describeSchedule(value: unknown): string {
  const schedule = rec(value);
  const everyMs = num(schedule.everyMs);
  if (everyMs) return `every ${formatDuration(everyMs)}`;
  const expr = str(schedule.expr);
  if (expr) return str(schedule.tz) ? `${expr} (${str(schedule.tz)})` : expr;
  const at = str(schedule.at);
  if (at) return `once ${at.slice(0, 16).replace("T", " ")}Z`;
  return str(value) ?? str(schedule.kind) ?? "unknown";
}

export function normalizeCronJobs(payload: unknown): CronJobRow[] {
  return rows(payload, "jobs").flatMap((job) => {
    const id = str(job.id);
    if (!id) return [];
    const state = rec(job.state);
    return [
      compact({
        id,
        name: str(job.displayName) ?? str(job.name) ?? id,
        enabled: job.enabled !== false,
        schedule: describeSchedule(job.schedule),
        agentId: str(job.effectiveAgentId) ?? str(job.agentId),
        running: num(state.runningAtMs) !== undefined,
        nextRunAt: num(state.nextRunAtMs),
        lastRunAt: num(state.lastRunAtMs),
        lastStatus: str(state.lastRunStatus) ?? str(state.lastStatus),
        lastDurationMs: num(state.lastDurationMs),
        lastError: str(state.lastError),
        consecutiveErrors: num(state.consecutiveErrors) ?? 0,
        autoDisabled: Boolean(state.autoDisabled),
        deliveryError: str(state.lastDeliveryError),
      }),
    ];
  });
}

const RUNS_SHOWN = 20;

/** The last runs of each job, oldest first. Output and summaries stay behind. */
export function normalizeJobRuns(payload: unknown): Record<string, JobRun[]> {
  const byJob: Record<string, JobRun[]> = {};
  for (const run of rows(payload, "entries")) {
    const jobId = str(run.jobId);
    const at = num(run.runAtMs) ?? num(run.ts);
    if (!jobId || at === undefined) continue;
    const worked = run.status === "ok" || (run.status === undefined && run.completionStatus !== "failed");
    const outcome = run.status === "skipped" ? "skipped" : !worked ? "failed" : run.completionStatus === "failed" ? "undelivered" : "ok";
    (byJob[jobId] ??= []).push(compact({ at, outcome, durationMs: num(run.durationMs) }));
  }
  for (const [jobId, runs] of Object.entries(byJob)) byJob[jobId] = runs.sort((a, b) => a.at - b.at).slice(-RUNS_SHOWN);
  return byJob;
}

export function normalizeScheduler(payload: unknown): SchedulerInfo {
  const status = rec(payload);
  return compact({ enabled: status.enabled === true, nextWakeAt: num(status.nextWakeAtMs) });
}

// --- Gateway, channels, host -----------------------------------------------

export function normalizeStatus(payload: unknown): StatusInfo {
  const status = rec(payload);
  return compact({
    version: str(status.runtimeVersion),
    failedPlugins: names(status.failedPlugins),
    degradedPlugins: names(status.degradedPlugins),
    degradedSecrets: names(status.degradedSecretOwners),
    modelRuntimeDegraded: rec(status.modelRuntime).degraded === true,
  });
}

/** The gateway's own verdicts for a channel that runs but does not work. */
const UNHEALTHY = /^(terminal-disconnect|blocked|ingress-unavailable|not-running|stuck|disconnected|stale-socket)$/;

/** Not every channel reports a link. A short reconnect is not an outage yet. */
function isLinkUp(row: Rec): boolean {
  const state = str(row.healthState) ?? "";
  return !UNHEALTHY.test(state) && (row.connected !== false || state === "reconnect-grace");
}

export function normalizeHealth(payload: unknown): HealthInfo {
  const health = rec(payload);
  const channels = rec(health.channels);
  const labels = rec(health.channelLabels);
  const order = strings(health.channelOrder);
  const ids = [...new Set([...order, ...Object.keys(channels)])].filter((id) => id in channels);
  return compact({
    // `ok` is always true on current gateways; `coreReady` is the real signal.
    ok: health.ok === true && health.coreReady !== false,
    durationMs: num(health.durationMs),
    channels: ids.flatMap((id) => {
      const channel = rec(channels[id]);
      // Unconfigured or switched-off channels are not outages.
      if (channel.configured === false || channel.enabled === false) return [];
      const probe = channel.probe ? rec(channel.probe) : undefined;
      return [
        compact({
          id,
          label: str(labels[id]) ?? id,
          up: channel.running === true && (!probe || probe.ok === true) && isLinkUp(channel),
          bot: str(rec(probe?.bot).username),
          probeMs: num(probe?.elapsedMs),
          error: str(channel.lastError) ?? str(probe?.error),
        }),
      ];
    }),
    pluginErrors: names(rec(health.plugins).errors),
    crashes: rows(health.recentCrashes, "").length,
  });
}

export function normalizeChannels(payload: unknown): ChannelsInfo {
  const status = rec(payload);
  const accounts: Record<string, ChannelAccountRow[]> = {};
  for (const [id, list] of Object.entries(rec(status.channelAccounts))) {
    const enabled = rows(list, "").filter((account) => account.enabled !== false);
    accounts[id] = enabled.map((account) =>
      compact({
        id: str(account.accountId) ?? "default",
        up: isLinkUp(account),
        bot: str(rec(account.bot).username),
        lastInboundAt: num(account.lastInboundAt),
        lastOutboundAt: num(account.lastOutboundAt),
        reconnectAttempts: num(account.reconnectAttempts) ?? 0,
        error: str(account.lastError),
      }),
    );
  }
  return {
    accounts,
    issues: rows(status, "statusIssues").flatMap((issue) => {
      const message = str(issue.message);
      return message ? [compact({ channel: str(issue.channel) ?? "channel", message, fix: str(issue.fix) })] : [];
    }),
  };
}

export function normalizeSystem(payload: unknown): SystemInfo {
  const info = rec(payload);
  const loop = rec(info.eventLoop);
  return compact({
    host: str(info.machineName) ?? str(info.hostname) ?? "gateway",
    os: str(info.osLabel) ?? str(info.platform) ?? "unknown",
    nodeVersion: str(info.nodeVersion),
    uptimeMs: num(info.uptimeMs),
    cpuCount: num(info.cpuCount),
    load: num((info.loadAverage as unknown[] | undefined)?.[0]),
    memoryTotal: num(info.memoryTotalBytes),
    memoryFree: num(info.memoryFreeBytes),
    diskTotal: num(info.diskTotalBytes),
    diskFree: num(info.diskAvailableBytes),
    rss: num(rec(info.processMemory).rssBytes),
    loopDegraded: loop.degraded === true,
    loopReasons: strings(loop.reasons),
    loopDelayMs: num(loop.delayP99Ms),
  });
}

/** Percentage of `total` in use, given what is free. */
export function usedPercent(total: number | undefined, free: number | undefined): number | undefined {
  return total && free !== undefined ? Math.min(100, Math.max(0, ((total - free) / total) * 100)) : undefined;
}

const TREND_POINTS = 72;

/** Host samples, thinned to what a sparkline can show. */
function samples(payload: unknown, key: string): SystemSample[] {
  const all = rows(payload, key);
  const step = Math.ceil(all.length / TREND_POINTS);
  return all.flatMap((sample, i) => {
    const at = num(sample.atMs);
    // Counted from the end, so the newest sample always stays.
    if (at === undefined || (all.length - 1 - i) % step !== 0) return [];
    return [
      compact({
        at,
        load: num((sample.loadAverage as unknown[] | undefined)?.[0]),
        memoryPercent: usedPercent(num(sample.memoryTotalBytes), num(sample.memoryFreeBytes)),
        diskPercent: usedPercent(num(sample.diskTotalBytes), num(sample.diskAvailableBytes)),
      }),
    ];
  });
}

export function normalizeSystemHistory(payload: unknown): SystemHistory {
  const nodes = rows(payload, "nodes").flatMap((node) => (str(node.nodeId) ? [[str(node.nodeId)!, samples(node, "samples")] as const] : []));
  return { gateway: samples(payload, "gateway"), nodes: Object.fromEntries(nodes) };
}

/** Backup targets may be file paths: only the end is shown. */
const pathEnd = (target: string, parts: number) => target.split(/[\\/]/).filter(Boolean).slice(-parts).join("/") || target;

export function normalizeBackups(payload: unknown): BackupRow[] {
  const idOf = (row: Rec) => `${str(row.target) ?? ""}\n${str(row.namespace) ?? ""}`;
  const schedules = new Map(rows(payload, "schedules").filter((row) => row.enabled === true).map((row) => [idOf(row), row]));
  const targets = rows(payload, "targets");
  const known = new Set(targets.map(idOf));
  const ends = [...new Set([...targets, ...schedules.values()].map((row) => str(row.target) ?? ""))].map((target) => pathEnd(target, 1));
  /** The last folder, or the last two where that would name two targets alike. */
  const nameOf = (target: string) => pathEnd(target, ends.filter((end) => end === pathEnd(target, 1)).length > 1 ? 2 : 1);
  // A schedule that never ran has no target yet, which is worth showing.
  return [...targets, ...[...schedules.values()].filter((row) => !known.has(idOf(row)))].flatMap((row) => {
    const target = str(row.target);
    if (!target) return [];
    const latest = rec(row.latest);
    const good = latest.status === "ok" ? latest : rec(row.latestOk);
    const schedule = schedules.get(idOf(row));
    return [
      compact({
        name: str(row.namespace) ? `${nameOf(target)} (${str(row.namespace)})` : nameOf(target),
        kind: str(row.kind) ?? str(row.mode) ?? "backup",
        lastOkAt: num(good.createdAt),
        bytes: num(good.bytes),
        failed: latest.status === "failed",
        error: str(latest.error),
        pushFailed: latest.pushFailed === true,
        everyMs: num(schedule?.everyMs),
        nextRunAt: num(schedule?.nextRunAtMs),
      }),
    ];
  });
}

export function normalizeLanes(payload: unknown): LaneRow[] {
  return rows(payload, "lanes").flatMap((lane) => {
    const name = str(lane.lane);
    if (!name) return [];
    return [
      compact({
        lane: name,
        active: num(lane.activeCount) ?? 0,
        queued: num(lane.queuedCount) ?? 0,
        max: num(lane.maxConcurrent),
        draining: lane.draining === true,
        blockedBy: str(lane.blockedBy) ?? str(rec(lane.blockedBy).lane) ?? str(rec(lane.blockedBy).reason),
      }),
    ];
  });
}

export function normalizeNodes(payload: unknown): NodeRow[] {
  return rows(payload, "nodes").flatMap((node) => {
    const id = str(node.nodeId);
    if (!id) return [];
    const stats = rec(node.hostStats);
    return [
      compact({
        id,
        name: str(node.displayName) ?? id,
        platform: str(node.platform),
        version: str(node.version) ?? str(node.coreVersion),
        connected: node.connected === true,
        lastSeenAt: num(node.lastSeenAtMs) ?? num(node.lastConnectedAtMs),
        pendingApproval: /^pending/.test(str(node.approvalState) ?? ""),
        updateRequired: rows(node, "issues").some((issue) => issue.code === "update-required"),
        cpuCount: num(stats.cpuCount),
        load: num((stats.loadAverage as unknown[] | undefined)?.[0]),
        memoryTotal: num(stats.memoryTotalBytes),
        memoryFree: num(stats.memoryFreeBytes),
      }),
    ];
  });
}

/**
 * Connected clients, one row per device. The gateway reports one row per
 * CONNECTION (each tab or reconnect), so keep the most recently active.
 */
export function normalizePresence(payload: unknown): PresenceRow[] {
  const byDevice = new Map<string, PresenceRow>();
  rows(payload, "presence").forEach((entry, index) => {
    const row = compact({
      host: str(entry.host),
      platform: str(entry.platform),
      version: str(entry.version),
      mode: str(entry.mode),
      reason: str(entry.reason),
      deviceId: str(entry.deviceId),
      instanceId: str(entry.instanceId),
      lastActivityAt: num(entry.connectionLastActivityAt) ?? num(entry.ts) ?? 0,
    });
    const key = row.deviceId ?? row.instanceId ?? `#${index}`;
    const current = byDevice.get(key);
    if (!current || row.lastActivityAt > current.lastActivityAt) byDevice.set(key, row);
  });
  return [...byDevice.values()];
}

export function normalizeMemory(payload: unknown): MemoryInfo {
  const memory = rec(payload);
  const embedding = rec(memory.embedding);
  return compact<MemoryInfo>({
    agentId: str(memory.agentId) ?? "",
    provider: str(memory.provider) ?? "none",
    // `checked: false` means the probe never ran, which is not a failure.
    embedding: embedding.ok === true ? "ok" : embedding.checked === false ? "unchecked" : "failed",
    error: embedding.checked === false ? undefined : str(embedding.error),
  });
}

export function normalizeAudit(payload: unknown): AuditRow[] {
  return rows(payload, "events").flatMap((event) => {
    const at = num(event.occurredAt);
    const action = str(event.action);
    if (at === undefined || !action) return [];
    const actor = rec(event.actor);
    return [
      compact({
        at,
        action,
        // Channel senders are HMAC references: opaque, so show the type.
        actor: actor.type === "channel_sender" ? "channel sender" : (str(actor.id) ?? str(event.agentId) ?? "system"),
        status: str(event.status) ?? "unknown",
        target: str(event.toolName) ?? str(event.channel) ?? str(event.sessionKey),
      }),
    ];
  });
}

// --- Models and usage ------------------------------------------------------

export function normalizeModels(payload: unknown): ModelRow[] {
  return rows(payload, "models").flatMap((model) => {
    const id = str(model.id) ?? str(model.name);
    if (!id) return [];
    return [
      compact({
        id,
        name: str(model.name) ?? id,
        provider: str(model.provider) ?? (id.includes("/") ? id.split("/")[0] : undefined),
        contextWindow: num(model.contextWindow),
        reasoning: bool(model.reasoning),
        available: model.available !== false,
      }),
    ];
  });
}

export function normalizeUsage(payload: unknown): UsageInfo {
  const usage = rec(payload);
  return {
    days: rows(usage, "daily").map((day) => ({
      date: str(day.date) ?? "",
      tokens: num(day.totalTokens) ?? 0,
      cost: num(day.totalCost) ?? 0,
      input: num(day.input) ?? 0,
      output: num(day.output) ?? 0,
      cached: (num(day.cacheRead) ?? 0) + (num(day.cacheWrite) ?? 0),
    })),
    cost: num(rec(usage.totals).totalCost) ?? 0,
  };
}

/** `sessions.usage` aggregates, largest first. */
export function normalizeBreakdown(payload: unknown): UsageBreakdown {
  const aggregates = rec(rec(payload).aggregates);
  const shares = (key: string, name: (row: Rec) => string | undefined) =>
    rows(aggregates, key)
      .map((row) => ({ name: name(row) ?? "unknown", tokens: num(rec(row.totals).totalTokens) ?? 0, cost: num(rec(row.totals).totalCost) ?? 0 }))
      .filter((row) => row.tokens > 0)
      .sort((a, b) => b.tokens - a.tokens);
  return {
    models: shares("byModel", (row) => str(row.model)),
    agents: shares("byAgent", (row) => str(row.agentId)),
    tools: rows(rec(aggregates.tools), "tools")
      .flatMap((tool) => (str(tool.name) ? [{ name: str(tool.name)!, calls: num(tool.count) ?? 0 }] : []))
      .sort((a, b) => b.calls - a.calls),
    sessions: rows(payload, "sessions")
      .map((row) => ({ name: str(row.label) ?? str(row.key) ?? "unknown", tokens: num(rec(row.usage).totalTokens) ?? 0, cost: num(rec(row.usage).totalCost) ?? 0 }))
      .filter((row) => row.cost > 0)
      .sort((a, b) => b.cost - a.cost),
    cost: num(rec(rec(payload).totals).totalCost) ?? 0,
  };
}

/** `undefined` while the gateway is still fetching: keep the previous quotas. */
export function normalizeQuotas(payload: unknown): QuotaRow[] | undefined {
  if (rec(payload).refreshing === true && rows(payload, "providers").length === 0) return undefined;
  return rows(payload, "providers").flatMap((entry) => {
    const provider = str(entry.displayName) ?? str(entry.provider);
    if (!provider) return [];
    return [
      compact({
        provider,
        plan: str(entry.plan),
        windows: rows(entry, "windows").flatMap((window) => {
          const used = num(window.usedPercent);
          return used === undefined
            ? []
            : [compact({ label: str(window.label) ?? "quota", usedPercent: used, resetAt: num(window.resetAt) })];
        }),
        error: str(entry.error),
      }),
    ];
  });
}

export function normalizeModelAuth(payload: unknown): AuthRow[] {
  return rows(payload, "providers").flatMap((entry) => {
    const provider = str(entry.displayName) ?? str(entry.provider);
    if (!provider) return [];
    return [compact({ provider, status: str(entry.status) ?? "unknown", expiresAt: num(rec(entry.expiry).at) })];
  });
}

export function normalizeMcpAuth(payload: unknown): McpAuthRow[] {
  return rows(payload, "servers").flatMap((entry) => {
    const server = str(entry.serverName);
    return server ? [{ server, state: str(entry.state) ?? "unknown" }] : [];
  });
}

// --- Capabilities ----------------------------------------------------------

export function normalizeTools(payload: unknown): ToolGroupRow[] {
  return rows(payload, "groups").map((group) => ({
    label: str(group.label) ?? str(group.id) ?? "tools",
    source: str(group.source) ?? "",
    tools: rows(group, "tools").flatMap((tool) => str(tool.label) ?? str(tool.id) ?? []),
  }));
}

export function normalizeSkills(payload: unknown): SkillRow[] {
  return rows(payload, "skills").flatMap((skill) => {
    const name = str(skill.name);
    if (!name) return [];
    const missing = rec(skill.missing);
    return [
      compact({
        name,
        emoji: str(skill.emoji),
        source: str(skill.source) ?? "",
        eligible: skill.eligible === true,
        disabled: skill.disabled === true,
        missing: ["bins", "anyBins", "env", "config", "os"].flatMap((key) => strings(missing[key])),
      }),
    ];
  });
}
