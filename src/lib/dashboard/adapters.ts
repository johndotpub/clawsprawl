import type {
  AgentSummary,
  ChannelsStatusResponse,
  CronJobSummary,
  CronRunEntry,
  CronSchedulerStatus,
  GatewayStatus,
  HealthResponse,
  MemoryStatusResponse,
  ModelInfo,
  PresenceEntry,
  AuditTimelineEntry,
  NodeFleetEntry,
  SkillProposalEntry,
  UsageTimeseriesEntry,
  SessionSummary,
  SkillsStatusResponse,
  ToolsCatalogResponse,
  UsageCostResponse,
  UsageStatusResponse,
} from "../gateway/types";


/** Coerce `value` to an array, returning an empty array if it is not one. */
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Coerce `value` to a plain object record, returning an empty record if it is not one. */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Return `value` as a string if it is one, otherwise return `fallback`.
 *
 * @param value - The value to check.
 * @param fallback - Default string returned when `value` is not a string.
 * @returns `value` if it is a string, otherwise `fallback`.
 */
export function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

/**
 * Return `value` as a number if it is one, otherwise return `fallback`.
 *
 * @param value - The value to check.
 * @param fallback - Default number returned when `value` is not a number.
 * @returns `value` if it is a number, otherwise `fallback`.
 */
export function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" ? value : fallback;
}

/** Return `value` as a number if it is one, otherwise `null`. */
function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

/** Return `value` as a string if it is one, otherwise `null`. */
function asStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Build an optional spread object `{ [key]: value }` when `value` is a string.
 * Returns `{}` when `value` is not a string, so it vanishes in a spread.
 *
 * @param key - Object key to produce.
 * @param value - Value to check — included only when it is a string.
 * @returns `{ [key]: value }` or `{}`.
 */
function optionalString<K extends string>(
  key: K,
  value: unknown,
): { [P in K]?: string } {
  return typeof value === "string"
    ? ({ [key]: value } as { [P in K]?: string })
    : ({} as { [P in K]?: string });
}

/**
 * Build an optional spread object `{ [key]: value }` when `value` is a number.
 * Returns `{}` when `value` is not a number, so it vanishes in a spread.
 *
 * @param key - Object key to produce.
 * @param value - Value to check — included only when it is a number.
 * @returns `{ [key]: value }` or `{}`.
 */
function optionalNumber<K extends string>(
  key: K,
  value: unknown,
): { [P in K]?: number } {
  return typeof value === "number"
    ? ({ [key]: value } as { [P in K]?: number })
    : ({} as { [P in K]?: number });
}

/**
 * Unwrap a gateway response envelope.
 *
 * Many gateway RPC responses wrap their payload in `{ [key]: [...] }`.
 * This helper extracts the inner array from the named property, falling
 * back to treating the payload as a bare array for backwards compat.
 */
function unwrapEnvelope(payload: unknown, key: string): unknown[] {
  const record = asRecord(payload);
  return asArray(record[key] ?? payload);
}

/**
 * Normalize agents.list response.
 *
 * The native gateway returns `{ defaultId, mainKey, scope, agents: [...] }`.
 * We also tolerate a bare array for backwards compat with test fixtures.
 *
 * @param payload - Raw gateway response to normalize.
 * @returns Normalized array of agent summaries.
 */
export function normalizeAgents(payload: unknown): AgentSummary[] {
  // Native protocol: { agents: [...] }
  const source = unwrapEnvelope(payload, "agents");
  return source
    .map((entry) => asRecord(entry))
    .map((entry, index) => {
      // Display identity (OpenClaw agents.list `identity: { name, emoji }`):
      // only the two display strings are kept; they feed the status page.
      const identity = asRecord(entry.identity);
      const display = { ...optionalString("name", identity.name), ...optionalString("emoji", identity.emoji) };
      return {
        id: asString(entry.id, `agent-${index}`),
        ...optionalString("name", entry.name),
        ...(entry.model !== undefined ? { model: entry.model } : {}),
        ...optionalString("workspace", entry.workspace),
        ...optionalString("emoji", entry.emoji),
        ...(Object.keys(display).length > 0 ? { identity: display } : {}),
      };
    }) as AgentSummary[];
}

/**
 * Normalize sessions.list response.
 *
 * The native gateway returns `{ ts, path, count, defaults, sessions: [...] }`.
 * We also tolerate a bare array for backwards compat.
 *
 * @param payload - Raw gateway response to normalize.
 * @returns Normalized array of session summaries.
 */
export function normalizeSessions(payload: unknown): SessionSummary[] {
  const source = unwrapEnvelope(payload, "sessions");
  return source.map((entry, index) => {
    const rec = asRecord(entry);
    // The native protocol uses 'key' as the unique ID, not 'id'
    const key = asString(rec.key, asString(rec.id, `session-${index}`));
    // Extract agentId from the key if not explicit (e.g. "agent:ceo:main" → "ceo")
    const agentId = asString(
      rec.agentId,
      key.startsWith("agent:") ? (key.split(":")[1] ?? "unknown") : "unknown",
    );
    return {
      ...rec,
      key,
      agentId,
      ...optionalString("displayName", rec.displayName),
      ...optionalString("channel", rec.channel),
      ...(rec.updatedAt !== undefined
        ? { updatedAt: rec.updatedAt as number }
        : {}),
    };
  });
}

/**
 * Normalize cron.list response.
 *
 * The native gateway returns `{ jobs: [...] }`.
 * We also tolerate a bare array.
 *
 * @param payload - Raw gateway response to normalize.
 * @returns Normalized array of cron job summaries.
 */
export function normalizeCronJobs(payload: unknown): CronJobSummary[] {
  const source = unwrapEnvelope(payload, "jobs");
  return source.map((entry, index) => {
    const rec = asRecord(entry);
    return {
      ...rec,
      id: asString(rec.id, `cron-job-${index}`),
      name: asString(rec.name, `cron-job-${index}`),
      ...(rec.enabled !== undefined ? { enabled: Boolean(rec.enabled) } : {}),
      ...(rec.schedule ? { schedule: rec.schedule } : {}),
    };
  }) as CronJobSummary[];
}

/**
 * Normalize cron.runs response.
 *
 * The native gateway returns `{ entries: [...] }`.
 * We also tolerate a bare array.
 *
 * @param payload - Raw gateway response to normalize.
 * @returns Normalized array of cron run entries.
 */
export function normalizeCronRuns(payload: unknown): CronRunEntry[] {
  if (Array.isArray(payload))
    return payload.map((entry) => ({ ...asRecord(entry) })) as CronRunEntry[];
  const source = unwrapEnvelope(payload, "entries");
  return source.map((entry) => ({ ...asRecord(entry) })) as CronRunEntry[];
}

/**
 * Normalize models.list response.
 *
 * The native gateway returns `{ models: [...] }`.
 * We also tolerate a bare array.
 *
 * @param payload - Raw gateway response to normalize.
 * @returns Normalized array of model info objects.
 */
export function normalizeModels(payload: unknown): ModelInfo[] {
  const source = unwrapEnvelope(payload, "models");
  return source.map((entry) => {
    const rec = asRecord(entry);
    const id = asString(rec.id, asString(rec.name, ""));
    const provider =
      asString(rec.provider, id.includes("/") ? id.split("/")[0] : "") ||
      undefined;

    return {
      ...rec,
      ...(id ? { id } : {}),
      ...(rec.name ? { name: String(rec.name) } : {}),
      ...(provider ? { provider } : {}),
      ...(rec.contextWindow !== undefined
        ? { contextWindow: Number(rec.contextWindow) }
        : {}),
      ...(rec.reasoning !== undefined
        ? { reasoning: Boolean(rec.reasoning) }
        : {}),
    };
  }) as ModelInfo[];
}

/**
 * Count the number of sessions attributed to each agent.
 *
 * @param sessions - Array of session summaries to aggregate.
 * @returns Map from agent ID to session count.
 */
export function countSessionsByAgent(
  sessions: SessionSummary[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    const agentId = asString(session.agentId, "unknown");
    counts.set(agentId, (counts.get(agentId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Format an event frame as a compact preview string for the Activity Feed.
 *
 * @param event - Raw event object to format.
 * @returns A compact single-line preview string.
 */
export function formatEventPreview(event: unknown): string {
  const record = asRecord(event);
  const name = asString(record.event, "event");
  const payload = "payload" in record ? record.payload : null;
  const raw = payload ? JSON.stringify(payload) : "no payload";
  const payloadText = raw.length > 120 ? `${raw.slice(0, 120)}…` : raw;
  return `${name}: ${payloadText}`;
}


/**
 * Return the newest run (highest `ts`) for each unique job ID or name.
 * Order-independent: the gateway does not guarantee newest-first.
 *
 * @param runs - Cron run entries in any order.
 * @returns Map from job key to the latest cron run entry.
 */
export function latestCronRunsByJob(
  runs: CronRunEntry[],
): Map<string, CronRunEntry> {
  const map = new Map<string, CronRunEntry>();

  for (const run of runs) {
    const key = asString(
      run.jobId,
      asString(run.name, asString(run.jobName, "")),
    );
    if (!key) continue;
    // Keep the newest run by `ts`: the gateway does not guarantee ordering.
    // Ties keep the first seen, preserving input order.
    const current = map.get(key);
    if (!current || (run.ts ?? 0) > (current.ts ?? 0)) map.set(key, run);
  }

  return map;
}

/**
 * Extract a human-readable error message from a cron run entry.
 *
 * @param run - The cron run entry to inspect, or `undefined`.
 * @returns A trimmed error string, or an empty string if no error is found.
 */
export function extractCronRunError(run: CronRunEntry | undefined): string {
  if (!run) {
    return "";
  }

  if (typeof run.error === "string" && run.error.trim().length > 0) {
    return run.error.trim();
  }

  const nested = run.error as Record<string, unknown> | undefined;
  if (
    nested &&
    typeof nested.message === "string" &&
    nested.message.trim().length > 0
  ) {
    return nested.message.trim();
  }

  return "";
}

/**
 * Normalize health response payload.
 *
 * The gateway returns a rich health object. We pass it through with
 * minimal transformation — just ensure the top-level shape is valid.
 *
 * @param payload - Raw gateway health response to normalize.
 * @returns Normalized health response object.
 */
export function normalizeHealth(payload: unknown): HealthResponse {
  const record = asRecord(payload);
  return {
    ok: record.ok === true,
    ts: asNumber(record.ts, 0),
    ...optionalNumber("durationMs", record.durationMs),
    ...(record.channels
      ? { channels: record.channels as Record<string, unknown> }
      : {}),
    ...(Array.isArray(record.channelOrder)
      ? { channelOrder: record.channelOrder as string[] }
      : {}),
    ...(record.channelLabels
      ? { channelLabels: record.channelLabels as Record<string, string> }
      : {}),
    ...optionalNumber("heartbeatSeconds", record.heartbeatSeconds),
    ...optionalString("defaultAgentId", record.defaultAgentId),
    ...(Array.isArray(record.agents) ? { agents: record.agents } : {}),
  };
}

/**
 * Normalize status response to GatewayStatus.
 *
 * The gateway returns tasks, taskAudit, sessions, heartbeat, channelSummary, etc.
 *
 * @param payload - Raw gateway status response to normalize.
 * @returns Normalized gateway status object.
 */
export function normalizeStatus(payload: unknown): GatewayStatus {
  const record = asRecord(payload);
  return {
    ok: true,
    ...optionalString("runtimeVersion", record.runtimeVersion),
    ...(record.tasks ? { tasks: record.tasks as GatewayStatus["tasks"] } : {}),
    ...(record.taskAudit
      ? { taskAudit: record.taskAudit as GatewayStatus["taskAudit"] }
      : {}),
    ...(Array.isArray(record.channelSummary)
      ? { channelSummary: record.channelSummary as string[] }
      : {}),
    ...(record.sessions
      ? { sessions: normalizeStatusSessions(record.sessions) }
      : {}),
    ...(record.heartbeat
      ? { heartbeat: record.heartbeat as GatewayStatus["heartbeat"] }
      : {}),
  };
}

function normalizeStatusSessions(payload: unknown): GatewayStatus["sessions"] {
  const record = asRecord(payload);
  const byAgent = asArray(record.byAgent).map((entry) => {
    const rec = asRecord(entry);
    return {
      agentId: asString(rec.agentId, "unknown"),
      count: asNumber(rec.count, 0),
      ...optionalString("path", rec.path),
    };
  });
  return {
    count: asNumber(record.count, 0),
    ...(byAgent.length > 0 ? { byAgent } : {}),
    ...(record.defaults
      ? { defaults: record.defaults as Record<string, unknown> }
      : {}),
  };
}

/**
 * Normalize presence entries from the HelloOk snapshot.
 *
 * @param payload - Raw presence array from the gateway.
 * @returns Normalized array of presence entries.
 */
export function normalizePresence(payload: unknown): PresenceEntry[] {
  const rows = asArray(payload).map((entry): PresenceEntry => {
    const rec = asRecord(entry);
    return {
      ts: asNumber(rec.ts, 0),
      ...optionalString("host", rec.host),
      ...optionalString("ip", rec.ip),
      ...optionalString("version", rec.version),
      ...optionalString("platform", rec.platform),
      ...optionalString("deviceFamily", rec.deviceFamily),
      ...optionalString("mode", rec.mode),
      ...optionalString("reason", rec.reason),
      ...optionalString("text", rec.text),
      ...(Array.isArray(rec.roles) ? { roles: rec.roles as string[] } : {}),
      ...(Array.isArray(rec.scopes) ? { scopes: rec.scopes as string[] } : {}),
      ...optionalString("deviceId", rec.deviceId),
      ...optionalString("instanceId", rec.instanceId),
      ...optionalString("connectionId", rec.connectionId),
      ...optionalString("clientId", rec.clientId),
      ...optionalNumber("connectionLastActivityAt", rec.connectionLastActivityAt),
    };
  });

  // OpenClaw >= 2026.11.5 returns one row per live CONNECTION (each tab or
  // reconnect), which inflated client counts. Collapse to one row per device
  // (deviceId, then instanceId), keeping the most recent. Rows without either
  // stay distinct.
  const byDevice = new Map<string, PresenceEntry>();
  const unkeyed: PresenceEntry[] = [];
  for (const row of rows) {
    const key = row.deviceId ?? row.instanceId;
    if (!key) {
      unkeyed.push(row);
      continue;
    }
    // Most recently active connection wins (per-connection activity when the
    // gateway reports it, else the row timestamp).
    const current = byDevice.get(key);
    const activity = (r: PresenceEntry) => r.connectionLastActivityAt ?? r.ts;
    if (!current || activity(row) > activity(current)) byDevice.set(key, row);
  }
  return [...byDevice.values(), ...unkeyed];
}

/**
 * Extract channel health summaries from the health response.
 * Returns a flat array of { channel, label, ok, probeMs, botUsername } objects.
 */
export interface ChannelHealthSummary {
  channel: string;
  label: string;
  configured: boolean;
  running: boolean;
  /** The gateway ran a probe for this channel (`probe` object present). */
  probed: boolean;
  probeOk: boolean;
  probeMs: number | null;
  botUsername: string | null;
  lastError: string | null;
}

/**
 * Extract channel health summaries from a health response.
 *
 * @param health - The normalized health response, or `null`.
 * @returns Flat array of per-channel health summary objects.
 */
export function extractChannelHealth(
  health: HealthResponse | null,
): ChannelHealthSummary[] {
  if (!health?.channels) return [];

  const order = health.channelOrder ?? Object.keys(health.channels);
  const labels = health.channelLabels ?? {};

  return order.map((channel) => {
    const data = asRecord(
      (health.channels as Record<string, unknown>)?.[channel],
    );
    const probe = asRecord(data.probe);
    const bot = asRecord(probe.bot);
    return {
      channel,
      label: labels[channel] ?? channel,
      configured: data.configured === true,
      running: data.running === true,
      probed: typeof data.probe === "object" && data.probe !== null,
      probeOk: probe.ok === true,
      probeMs: asNumberOrNull(probe.elapsedMs),
      botUsername: asStringOrNull(bot.username),
      lastError: asStringOrNull(data.lastError),
    };
  });
}

// ---------------------------------------------------------------------------
// Extended data normalizers — new dashboard panels
// ---------------------------------------------------------------------------

/**
 * Normalize `usage.cost` response into {@link UsageCostResponse}.
 * Returns safe defaults if the payload is missing or malformed.
 *
 * @param payload - Raw gateway usage cost response to normalize.
 * @returns Normalized usage cost response with daily breakdown and totals.
 */
export function normalizeUsageCost(payload: unknown): UsageCostResponse {
  const record = asRecord(payload);
  const daily = asArray(record.daily).map((entry) => {
    const rec = asRecord(entry);
    return {
      date: asString(rec.date, ""),
      input: asNumber(rec.input, 0),
      output: asNumber(rec.output, 0),
      cacheRead: asNumber(rec.cacheRead, 0),
      cacheWrite: asNumber(rec.cacheWrite, 0),
      totalTokens: asNumber(rec.totalTokens, 0),
      totalCost: asNumber(rec.totalCost, 0),
    };
  });
  const totals = asRecord(record.totals);
  return {
    updatedAt: asNumber(record.updatedAt, 0),
    days: asNumber(record.days, daily.length),
    daily,
    totals: {
      input: asNumber(totals.input, 0),
      output: asNumber(totals.output, 0),
      cacheRead: asNumber(totals.cacheRead, 0),
      cacheWrite: asNumber(totals.cacheWrite, 0),
      totalTokens: asNumber(totals.totalTokens, 0),
      totalCost: asNumber(totals.totalCost, 0),
    },
  };
}

/**
 * Normalize `usage.status` response into {@link UsageStatusResponse}.
 *
 * The upstream shape can vary by provider/runtime; this normalizer extracts a
 * stable per-provider summary for dashboard display.
 *
 * @param payload - Raw gateway usage status response to normalize.
 * @returns Normalized provider usage summary payload.
 */
export function normalizeUsageStatus(payload: unknown): UsageStatusResponse {
  const record = asRecord(payload);

  const sourceRows = Array.isArray(record.providers)
    ? record.providers
    : Array.isArray(record.status)
      ? record.status
      : Array.isArray(record.windows)
        ? record.windows
        : [];

  const providers = sourceRows
    .map((entry) => {
      const rec = asRecord(entry);
      const provider = asString(
        rec.provider,
        asString(rec.name, asString(rec.id, "")),
      ).trim();
      if (!provider) return null;

      const used = asNumberOrNull(rec.used ?? rec.current ?? rec.consumed);
      const limit = asNumberOrNull(rec.limit ?? rec.max ?? rec.quota);
      const remaining = asNumberOrNull(rec.remaining ?? rec.left);
      const resetAt = asNumberOrNull(
        rec.resetAt ?? rec.resetAtMs ?? rec.windowEndsAt,
      );
      const status = asString(
        rec.status,
        remaining !== null && remaining <= 0 ? "exhausted" : "ok",
      );

      return {
        provider,
        status,
        used,
        limit,
        remaining,
        resetAt,
      };
    })
    .filter(
      (entry): entry is UsageStatusResponse["providers"][number] =>
        entry !== null,
    );

  return {
    updatedAt: asNumber(record.updatedAt ?? record.ts, Date.now()),
    providers,
  };
}

/**
 * Normalize `tools.catalog` response into {@link ToolsCatalogResponse}.
 *
 * @param payload - Raw gateway tools catalog response to normalize.
 * @returns Normalized tools catalog with profiles and grouped tools.
 */
export function normalizeToolsCatalog(payload: unknown): ToolsCatalogResponse {
  const record = asRecord(payload);
  const groups = asArray(record.groups).map((group) => {
    const g = asRecord(group);
    const tools = asArray(g.tools).map((tool) => {
      const t = asRecord(tool);
      return {
        id: asString(t.id, ""),
        label: asString(t.label, ""),
        description: asString(t.description, ""),
        source: asString(t.source, ""),
        ...(Array.isArray(t.defaultProfiles)
          ? { defaultProfiles: t.defaultProfiles as string[] }
          : {}),
      };
    });
    return {
      id: asString(g.id, ""),
      label: asString(g.label, ""),
      source: asString(g.source, ""),
      tools,
    };
  });
  return {
    agentId: asString(record.agentId, ""),
    profiles: asArray(record.profiles).map((p) => {
      const pr = asRecord(p);
      return { id: asString(pr.id, ""), label: asString(pr.label, "") };
    }),
    groups,
  };
}

/**
 * Normalize `skills.status` response into {@link SkillsStatusResponse}.
 *
 * @param payload - Raw gateway skills status response to normalize.
 * @returns Normalized skills status with workspace info and skill entries.
 */
export function normalizeSkillsStatus(payload: unknown): SkillsStatusResponse {
  const record = asRecord(payload);
  const skills = asArray(record.skills).map((entry) => {
    const rec = asRecord(entry);
    const missing = asRecord(rec.missing);
    return {
      name: asString(rec.name, ""),
      description: asString(rec.description, ""),
      source: asString(rec.source, ""),
      bundled: rec.bundled === true,
      ...optionalString("emoji", rec.emoji),
      ...optionalString("homepage", rec.homepage),
      always: rec.always === true,
      disabled: rec.disabled === true,
      eligible: rec.eligible === true,
      missing: {
        bins: asArray(missing.bins).map(String),
        env: asArray(missing.env).map(String),
      },
    };
  });
  return {
    workspaceDir: asString(record.workspaceDir, ""),
    managedSkillsDir: asString(record.managedSkillsDir, ""),
    skills,
  };
}

/**
 * Normalize `channels.status` response into {@link ChannelsStatusResponse}.
 *
 * @param payload - Raw gateway channels status response to normalize.
 * @returns Normalized channels status with per-channel details and accounts.
 */
export function normalizeChannelsStatus(
  payload: unknown,
): ChannelsStatusResponse {
  const record = asRecord(payload);
  const channelOrder = Array.isArray(record.channelOrder)
    ? (record.channelOrder as string[])
    : [];
  const channelLabels =
    typeof record.channelLabels === "object" && record.channelLabels !== null
      ? (record.channelLabels as Record<string, string>)
      : {};
  const rawChannels = asRecord(record.channels);
  const channels: ChannelsStatusResponse["channels"] = {};
  for (const [key, val] of Object.entries(rawChannels)) {
    const ch = asRecord(val);
    channels[key] = {
      configured: ch.configured === true,
      running: ch.running === true,
      lastStartAt: asNumberOrNull(ch.lastStartAt),
      lastStopAt: asNumberOrNull(ch.lastStopAt),
      lastError: asStringOrNull(ch.lastError),
    };
  }
  const rawAccounts = asRecord(record.channelAccounts);
  const channelAccounts: ChannelsStatusResponse["channelAccounts"] = {};
  for (const [key, val] of Object.entries(rawAccounts)) {
    channelAccounts[key] = asArray(val).map((entry) => {
      const acc = asRecord(entry);
      const bot = asRecord(acc.bot);
      return {
        accountId: asString(acc.accountId, "default"),
        enabled: acc.enabled === true,
        configured: acc.configured === true,
        running: acc.running === true,
        connected: acc.connected === true,
        lastStartAt: asNumberOrNull(acc.lastStartAt),
        lastStopAt: asNumberOrNull(acc.lastStopAt),
        lastError: asStringOrNull(acc.lastError),
        lastInboundAt: asNumberOrNull(acc.lastInboundAt),
        lastOutboundAt: asNumberOrNull(acc.lastOutboundAt),
        reconnectAttempts: asNumber(acc.reconnectAttempts, 0),
        ...(bot.id
          ? {
              bot: { id: String(bot.id), username: asString(bot.username, "") },
            }
          : {}),
      };
    });
  }
  return {
    ts: asNumber(record.ts, 0),
    channelOrder,
    channelLabels,
    channels,
    channelAccounts,
  };
}

/**
 * Normalize `cron.status` response into {@link CronSchedulerStatus}.
 *
 * @param payload - Raw gateway cron scheduler response to normalize.
 * @returns Normalized cron scheduler status object.
 */
export function normalizeCronScheduler(payload: unknown): CronSchedulerStatus {
  const record = asRecord(payload);
  return {
    enabled: record.enabled === true,
    jobs: asNumber(record.jobs, 0),
    nextWakeAtMs: asNumberOrNull(record.nextWakeAtMs),
    ...optionalString("storePath", record.storePath),
  };
}

/**
 * Normalize `doctor.memory.status` response into {@link MemoryStatusResponse}.
 *
 * @param payload - Raw gateway memory status response to normalize.
 * @returns Normalized memory status with embedding and dreaming details.
 */
export function normalizeMemoryStatus(payload: unknown): MemoryStatusResponse {
  const record = asRecord(payload);
  const dreaming = asRecord(record.dreaming);
  const rawPhases = asRecord(dreaming.phases);
  const phases: Record<
    string,
    { enabled: boolean; cron: string; [key: string]: unknown }
  > = {};
  for (const [key, val] of Object.entries(rawPhases)) {
    const phase = asRecord(val);
    phases[key] = {
      ...phase,
      enabled: phase.enabled === true,
      cron: asString(phase.cron, ""),
    };
  }
  const embedding = asRecord(record.embedding);
  return {
    agentId: asString(record.agentId, ""),
    provider: asString(record.provider, ""),
    embedding: { ok: embedding.ok === true },
    dreaming: {
      enabled: dreaming.enabled === true,
      phases,
      shortTermCount: asNumber(dreaming.shortTermCount, 0),
      recallSignalCount: asNumber(dreaming.recallSignalCount, 0),
      totalSignalCount: asNumber(dreaming.totalSignalCount, 0),
      promotedTotal: asNumber(dreaming.promotedTotal, 0),
      promotedToday: asNumber(dreaming.promotedToday, 0),
    },
  };
}

/**
 * Format a raw token count compactly for display (e.g. 30_386_855 → "30.4M").
 *
 * When `trimZero` is true, trailing `.0` is stripped (e.g. 1_000_000 → "1M"
 * instead of "1.0M"). This mode is used by {@link formatContextWindow} in
 * renderers.ts for concise context-window labels.
 *
 * @param tokens - Raw token count to format.
 * @param trimZero - When true, strip trailing `.0` from rounded values.
 * @returns Compact human-readable token count string (e.g. "30.4M", "1k").
 */
export function formatTokenCount(tokens: number, trimZero = false): string {
  const fmt = (value: number, divisor: number, suffix: string): string => {
    const scaled = value / divisor;
    return trimZero && value % divisor === 0
      ? `${scaled.toFixed(0)}${suffix}`
      : `${scaled.toFixed(1)}${suffix}`;
  };
  if (tokens >= 1_000_000_000) return fmt(tokens, 1_000_000_000, "B");
  if (tokens >= 1_000_000) return fmt(tokens, 1_000_000, "M");
  if (tokens >= 1_000) return fmt(tokens, 1_000, "k");
  return String(tokens);
}

// ---------------------------------------------------------------------------
// RPC normalizers — progress card panel (agent-scoped, gateway ≥ 2026.9)
// ---------------------------------------------------------------------------

/** Valid progress-card step statuses (unknown raw statuses default to `pending`). */

// ---------------------------------------------------------------------------
// RPC normalizers — Phase 3 read-only panels (gateway ≥ 2026.9)
// ---------------------------------------------------------------------------

/** Format a byte count as GB (one decimal, `n/a` for absent/invalid values). */
export function formatBytesToGb(bytes: unknown): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0)
    return "n/a";
  const gb = bytes / 1_000_000_000;
  return gb >= 100 ? `${Math.round(gb)}GB` : `${gb.toFixed(1)}GB`;
}

/**
 * Extract a tolerant list from an RPC payload that may be a bare array or an
 * object wrapping one under a common key (`tasks`, `items`, `entries`,
 * `nodes`, `events`, `lanes`, `entries`, `proposals`, ...). Returns `null` when
 * no array can be found so callers can distinguish "absent" from "empty".
 */
function tolerantList(payload: unknown, keys: string[]): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }
  return null;
}


/**
 * Normalize a `sessions.usage.timeseries` RPC response into
 * {@link UsageTimeseriesEntry} buckets.
 *
 * Tolerant by design — accepts a bare array or an object wrapping one under
 * `timeseries`/`buckets`/`items`. Per bucket: `ts` (falls back to `date`) and
 * numeric `tokens`/`cost` when present; malformed entries are skipped.
 */
export function normalizeUsageTimeseries(
  payload: unknown,
): UsageTimeseriesEntry[] {
  const raw = tolerantList(payload, ["timeseries", "buckets", "items"]) ?? [];
  return raw.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return []; // skip malformed
    const rec = entry as Record<string, unknown>;
    const ts = asString(rec.ts, asString(rec.date, ""));
    if (ts.length === 0) return []; // skip malformed — a bucket without a label renders nothing
    const tokens = asNumberOrNull(rec.tokens) ?? undefined;
    const cost = asNumberOrNull(rec.cost) ?? undefined;
    const fallbackTs = ts || `bucket-${index}`;
    return [
      {
        ts: fallbackTs,
        ...(tokens !== undefined ? { tokens } : {}),
        ...(cost !== undefined ? { cost } : {}),
      },
    ];
  });
}

/**
 * Normalize a `node.list` RPC response into {@link NodeFleetEntry} rows.
 *
 * Tolerant by design — accepts a bare array or an object wrapping one under
 * `nodes`/`items`/`list`. Per node: `nodeId` falls back to `name`;
 * `connected` is only kept when a boolean; `hostStats` is kept when the
 * nested object carries any recognized field. Malformed entries are skipped.
 */
export function normalizeNodeFleet(payload: unknown): NodeFleetEntry[] {
  const raw = tolerantList(payload, ["nodes", "items", "list"]) ?? [];
  return raw.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return []; // skip malformed
    const rec = entry as Record<string, unknown>;
    const nodeId = asString(
      rec.nodeId,
      asString(rec.id, asString(rec.name, `node-${index}`)),
    );
    const name = asString(rec.name, "") || undefined;
    const platform = asString(rec.platform, "") || undefined;
    const version = asString(rec.version, "") || undefined;
    const connected =
      typeof rec.connected === "boolean" ? rec.connected : undefined;
    const lastSeenAtMs =
      typeof rec.lastSeenAtMs === "number" ? rec.lastSeenAtMs : undefined;
    const stats =
      typeof rec.hostStats === "object" && rec.hostStats !== null
        ? (rec.hostStats as Record<string, unknown>)
        : {};
    const cpuCount =
      typeof stats.cpuCount === "number" ? stats.cpuCount : undefined;
    const memoryTotalBytes =
      typeof stats.memoryTotalBytes === "number"
        ? stats.memoryTotalBytes
        : undefined;
    const memoryFreeBytes =
      typeof stats.memoryFreeBytes === "number"
        ? stats.memoryFreeBytes
        : undefined;
    const hostStats =
      cpuCount !== undefined ||
      memoryTotalBytes !== undefined ||
      memoryFreeBytes !== undefined
        ? {
            ...(cpuCount !== undefined ? { cpuCount } : {}),
            ...(memoryTotalBytes !== undefined ? { memoryTotalBytes } : {}),
            ...(memoryFreeBytes !== undefined ? { memoryFreeBytes } : {}),
          }
        : undefined;
    return [
      {
        nodeId,
        ...(name ? { name } : {}),
        ...(platform ? { platform } : {}),
        ...(version ? { version } : {}),
        ...(connected !== undefined ? { connected } : {}),
        ...(lastSeenAtMs !== undefined ? { lastSeenAtMs } : {}),
        ...(hostStats ? { hostStats } : {}),
      },
    ];
  });
}


/**
 * Normalize an `audit.activity.list` RPC response into {@link AuditTimelineEntry}
 * rows.
 *
 * Tolerant by design — accepts a bare array or an object wrapping one under
 * `entries`/`activity`/`audit`. Per entry: `actor` falls back to `agentId`,
 * `action` to `kind`, `target` to `summary`; `outcome` is kept only when a
 * string. Malformed entries are skipped.
 */
export function normalizeAuditTimeline(payload: unknown): AuditTimelineEntry[] {
  const raw = tolerantList(payload, ["entries", "activity", "audit"]) ?? [];
  return raw.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return []; // skip malformed
    const rec = entry as Record<string, unknown>;
    const ts = asString(rec.ts, asString(rec.at, `#${index}`));
    const actor = asString(rec.actor, asString(rec.agentId, "")) || undefined;
    const action = asString(rec.action, asString(rec.kind, ""));
    if (action.length === 0) return []; // skip malformed — no action to render
    const target = asString(rec.target, asString(rec.summary, "")) || undefined;
    const outcome = asString(rec.outcome, "") || undefined;
    return [
      {
        ts,
        ...(actor ? { actor } : {}),
        action,
        ...(target ? { target } : {}),
        ...(outcome ? { outcome } : {}),
      },
    ];
  });
}


/** Valid skill-proposal statuses (unknown raw statuses default to `unknown`). */
const SKILL_PROPOSAL_STATUSES = new Set(["pending", "approved", "rejected"]);

/**
 * Normalize a `skills.proposals.list` RPC response into {@link SkillProposalEntry}
 * rows.
 *
 * Tolerant by design — accepts a bare array or an object wrapping one under
 * `proposals`/`items`. Per proposal: `id` falls back to `name`; unrecognized
 * `status` values default to `unknown`; `verdict` falls back to
 * `securityVerdict`/`verdict` when a string. Malformed entries are skipped.
 */
export function normalizeSkillProposals(
  payload: unknown,
): SkillProposalEntry[] {
  const raw = tolerantList(payload, ["proposals", "items", "entries"]) ?? [];
  return raw.flatMap((entry, index) => {
    if (typeof entry !== "object" || entry === null) return []; // skip malformed
    const rec = entry as Record<string, unknown>;
    const id = asString(rec.id, asString(rec.name, `proposal-${index}`));
    const status = asString(
      rec.status,
      "unknown",
    ) as SkillProposalEntry["status"];
    const author = asString(rec.author, "") || undefined;
    const verdict =
      asString(rec.verdict, asString(rec.securityVerdict, "")) || undefined;
    return [
      {
        id,
        status: SKILL_PROPOSAL_STATUSES.has(status) ? status : "unknown",
        ...(author ? { author } : {}),
        ...(verdict ? { verdict } : {}),
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// RPC normalizers — config panel
// ---------------------------------------------------------------------------



// ---------------------------------------------------------------------------
