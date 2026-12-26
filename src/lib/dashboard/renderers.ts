/**
 * Panel renderers: state in, HTML out. Public panels take `isPrivate` and
 * read only `state.summary` when it is false.
 */
import { usedPercent } from "./adapters";
import { buildAttention, DISK_WARN_PERCENT, isFailing, MEMORY_WARN_PERCENT, QUOTA_WARN_PERCENT } from "./attention";
import { eventGroup, type EventGroup } from "./events";
import { formatAge, formatBytes, formatCount, formatDuration, plural } from "./format";
import { badge, bars, empty, facts, html, meter, share, sparkline, table, type Html, type Tone } from "./html";
import type { UsageShare } from "./snapshot";
import type { DashboardState } from "./store";
import type { FleetStatus } from "./summary";

const WAITING = "Waiting for gateway data.";

const STATUS: Record<FleetStatus, readonly [Tone, string]> = {
  ok: ["ok", "operational"],
  degraded: ["warn", "degraded"],
  down: ["error", "offline"],
  unknown: ["muted", "waiting"],
};

/** Nothing has loaded yet, as opposed to loaded and empty. */
const isWaiting = (state: DashboardState) => !state.lastSuccessfulSnapshotAt;

/** `empty(message)`, or the waiting notice before the first snapshot. */
const none = (state: DashboardState, message: string) => empty(isWaiting(state) ? WAITING : message);

const age = (epochMs: number | undefined, fallback = "") => (epochMs ? formatAge(epochMs) : fallback);

// --- Header ----------------------------------------------------------------

/**
 * The server's verdict, unless the browser has since lost the data. Then
 * "stale" beats repeating a verdict that may no longer hold.
 */
export function fleetStatus(state: DashboardState): readonly [Tone, string] {
  const status = state.summary?.status ?? "unknown";
  const lost = state.stale || state.connectionState === "error";
  return lost && (status === "ok" || status === "degraded") ? ["warn", "stale"] : STATUS[status];
}

/** Header KPI values, shared by both views. */
export function kpis(state: DashboardState): Record<"agents" | "channels" | "jobs" | "updated", string> {
  const { summary } = state;
  const updated = state.lastSuccessfulSnapshotAt ? formatAge(Date.parse(state.lastSuccessfulSnapshotAt)) : "–";
  if (!summary || isWaiting(state)) return { agents: "–", channels: "–", jobs: "–", updated };
  return {
    agents: `${summary.agents.filter((agent) => agent.busy).length}/${summary.agents.length} busy`,
    channels: summary.channels.length ? `${summary.channels.filter((c) => c.up).length}/${summary.channels.length} up` : "none",
    jobs: summary.cron.total ? `${summary.cron.healthy}/${summary.cron.total} healthy` : "none",
    updated,
  };
}

/** One line for the screen-reader live region. */
export function announce(state: DashboardState): string {
  if (!state.summary || isWaiting(state)) return WAITING;
  // Not the busy count: it changes all the time and would never stop talking.
  const { channels, jobs } = kpis(state);
  return `Fleet ${fleetStatus(state)[1]}. Channels ${channels}. Jobs ${jobs}.`;
}

// --- Overview --------------------------------------------------------------

export function attention(state: DashboardState): Html {
  const items = buildAttention(state);
  if (items.length === 0) {
    return isWaiting(state) ? empty(WAITING) : html`<p class="all-clear">${badge("ok", "all clear")} No known problems.</p>`;
  }
  return html`<ul class="rows">${items.map(
    ({ tone, area, text, detail }) =>
      html`<li>${badge(tone, area)} <span class="strong">${text}</span>${detail && html`<p class="dim clamp">${detail}</p>`}</li>`,
  )}</ul>`;
}

export function gateway(state: DashboardState, isPrivate: boolean): Html {
  const { summary } = state;
  if (!summary) return empty(WAITING);
  const capabilities = isWaiting(state) ? undefined : `${plural(summary.toolCount, "tool")}, ${plural(summary.skillCount, "skill")}`;
  // Operators read status and age in the header; here they get the machine.
  if (isPrivate) {
    return html`${state.system && host(state)}${facts([
      ["OpenClaw", state.status?.version ?? state.serverVersion],
      ["Connection", state.connectionState],
      ["Health check", state.health?.durationMs === undefined ? undefined : `${state.health.durationMs}ms`],
      ["Reconnects", state.reconnectCount || undefined],
    ])}`;
  }
  const [tone, word] = fleetStatus(state);
  return facts([
    ["Status", badge(tone, word)],
    ["Data", kpis(state).updated === "–" ? "never loaded" : `updated ${kpis(state).updated}`],
    ["Capabilities", capabilities],
  ]);
}

export function channels(state: DashboardState, isPrivate: boolean): Html {
  const list = state.summary?.channels ?? [];
  if (list.length === 0) return none(state, "No channels configured.");
  const status = (up: boolean) => badge(up ? "ok" : "error", up ? "up" : "down");
  if (!isPrivate) return html`<ul class="tiles">${list.map((c) => html`<li><span class="strong">${c.label}</span>${status(c.up)}</li>`)}</ul>`;

  const health = new Map(state.health?.channels.map((channel) => [channel.id, channel]));
  return table(
    "Channels",
    [{ label: "Channel" }, { label: "Status" }, { label: "Probe", hint: "wide num" }, { label: "Received", hint: "num" }, { label: "Sent", hint: "num" }],
    list.flatMap((channel) => {
      const probe = health.get(channel.id);
      const accounts = state.channels?.accounts[channel.id] ?? [];
      const probeCell = probe?.probeMs === undefined ? "" : `${probe.probeMs}ms`;
      if (accounts.length === 0) return [[html`<span class="strong">${channel.label}</span>`, status(channel.up), probeCell, "", ""]];
      return accounts.map((account) => [
        html`<span class="strong">${channel.label}</span>${(account.bot ?? probe?.bot) && html` <span class="dim">@${account.bot ?? probe?.bot}</span>`}${accounts.length > 1 && html` <span class="dim">${account.id}</span>`}`,
        html`${status(channel.up && account.up)}${account.reconnectAttempts > 0 && html` <span class="dim">retry ${account.reconnectAttempts}</span>`}`,
        probeCell,
        age(account.lastInboundAt, "–"),
        age(account.lastOutboundAt, "–"),
      ]);
    }),
  );
}

export function host(state: DashboardState): Html {
  const { system, systemHistory } = state;
  if (!system) return none(state, "No host data.");
  const memory = usedPercent(system.memoryTotal, system.memoryFree);
  const disk = usedPercent(system.diskTotal, system.diskFree);
  const free = (bytes: number | undefined) => (bytes === undefined ? undefined : `${formatBytes(bytes)} free`);
  const loads = systemHistory.flatMap((sample) => sample.load ?? []);
  return html`${system.load !== undefined && system.cpuCount && meter("CPU load", (system.load / system.cpuCount) * 100, `${system.load.toFixed(1)} on ${plural(system.cpuCount, "core")}`)}
${memory !== undefined && meter("Memory", memory, free(system.memoryFree), MEMORY_WARN_PERCENT)}
${disk !== undefined && meter("Disk", disk, free(system.diskFree), DISK_WARN_PERCENT)}
${facts([
    ["Load trend", loads.length > 1 && sparkline("Load average, recent samples", loads)],
    ["Event loop", html`${badge(system.loopDegraded ? "warn" : "ok", system.loopDegraded ? "degraded" : "healthy")}${system.loopDelayMs !== undefined && html` <span class="dim">p99 ${Math.round(system.loopDelayMs)}ms</span>`}`],
    ["Gateway memory", system.rss !== undefined && formatBytes(system.rss)],
    ["Uptime", system.uptimeMs !== undefined && formatDuration(system.uptimeMs)],
    ["System", system.os],
    ["Node.js", system.nodeVersion],
  ])}`;
}

// --- Agents ----------------------------------------------------------------

export function agents(state: DashboardState, isPrivate: boolean): Html {
  const list = state.summary?.agents ?? [];
  if (list.length === 0) return none(state, "No agents registered.");
  const model = new Map(state.agents.map((agent) => [agent.id, agent.model]));
  return html`<ul class="${isPrivate ? "rows" : "tiles"}">${list.map(
    (agent) => html`<li><div class="spread"><span class="strong">${agent.emoji && `${agent.emoji} `}${agent.name ?? agent.id}</span>${badge(agent.busy ? "ok" : "muted", agent.busy ? "busy" : "idle")}</div>
<p class="dim">${plural(agent.sessions, "session")} · ${agent.lastActiveAt ? `active ${formatAge(agent.lastActiveAt)}` : "no activity yet"}</p>${isPrivate && model.get(agent.id) && html`<p class="dim">${model.get(agent.id)}</p>`}</li>`,
  )}</ul>`;
}

export function sessions(state: DashboardState): Html {
  if (state.sessions.length === 0) return none(state, "No sessions.");
  const agentName = new Map(state.agents.map((agent) => [agent.id, agent.name ?? agent.id]));
  const ordered = [...state.sessions].sort(
    (a, b) => Number(b.running ?? false) - Number(a.running ?? false) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
  );
  return table(
    "Sessions, running first, then most recent",
    [{ label: "Session" }, { label: "Agent", hint: "wide" }, { label: "Model", hint: "wide" }, { label: "Context", hint: "num" }, { label: "Active", hint: "num" }],
    ordered.map((s) => [
      html`<span class="strong">${s.title}</span>${s.running && html` ${badge("ok", "running")}`}${!s.running && s.status && s.status !== "done" && html` ${badge(/fail|error|timeout/.test(s.status) ? "error" : "muted", s.status)}`}${s.channel && html` <span class="dim">${s.channel}</span>`}`,
      agentName.get(s.agentId) ?? s.agentId,
      s.model ?? "default",
      contextCell(s.totalTokens, s.contextTokens),
      age(s.updatedAt),
    ]),
  );
}

/** `62% of 200k`, or the bare token count when the window is unknown. */
function contextCell(total: number | undefined, window: number | undefined): string {
  if (!total) return "–";
  return window ? `${Math.round((total / window) * 100)}% of ${formatCount(window)}` : formatCount(total);
}

// --- Automation ------------------------------------------------------------

export function jobs(state: DashboardState, isPrivate: boolean): Html {
  const cron = state.summary?.cron;
  if (!cron || isWaiting(state)) return empty(WAITING);
  if (!isPrivate) {
    if (cron.total === 0) return empty("No scheduled jobs.");
    return facts([
      ["Healthy", badge(cron.failing ? "error" : "ok", `${cron.healthy} of ${cron.total}`)],
      ["Next run", cron.nextRunAt ? formatAge(cron.nextRunAt) : "none scheduled"],
    ]);
  }
  if (state.cronJobs.length === 0) return empty("No scheduled jobs.");
  // Failing first, then soonest. Disabled jobs last.
  const rank = (job: (typeof state.cronJobs)[number]) => (isFailing(job) ? 0 : job.enabled ? 1 : 2);
  const ordered = [...state.cronJobs].sort((a, b) => rank(a) - rank(b) || (a.nextRunAt ?? Infinity) - (b.nextRunAt ?? Infinity));
  return table(
    "Scheduled jobs, failing first",
    [{ label: "Job" }, { label: "Last run" }, { label: "Schedule", hint: "wide" }, { label: "Agent", hint: "wide" }, { label: "Took", hint: "wide num" }, { label: "Next", hint: "num" }],
    ordered.map((job) => {
      const [tone, word]: readonly [Tone, string] = !job.enabled
        ? job.autoDisabled
          ? ["error", "switched off"]
          : ["muted", "disabled"]
        : job.running
          ? ["ok", "running"]
          : isFailing(job)
            ? ["error", job.consecutiveErrors > 1 ? `failed ×${job.consecutiveErrors}` : "failed"]
            : job.lastStatus
              ? [job.lastStatus === "ok" ? "ok" : "muted", job.lastStatus]
              : ["muted", "not run yet"];
      return [
        html`<span class="strong">${job.name}</span>${isFailing(job) && job.lastError && html`<p class="text-terminal-error clamp">${job.lastError}</p>`}`,
        html`${badge(tone, word)} <span class="dim">${age(job.lastRunAt)}</span>`,
        job.schedule,
        job.agentId ?? "",
        job.lastDurationMs === undefined ? "" : formatDuration(job.lastDurationMs),
        job.enabled ? age(job.nextRunAt, "–") : "–",
      ];
    }),
  );
}

// --- Usage -----------------------------------------------------------------

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function dayLabel(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(time) ? date : DATE.format(time);
}

export function usage(state: DashboardState, isPrivate: boolean): Html {
  const detail = isPrivate ? state.usage : null;
  const days: Array<{ date: string; tokens: number; cost?: number }> = detail?.days ?? state.summary?.tokensDaily ?? [];
  const total = days.reduce((sum, day) => sum + day.tokens, 0);
  if (total === 0) return none(state, "No usage recorded.");
  const chart = bars(
    `Tokens per day, last ${plural(days.length, "day")}`,
    days.map((day) => {
      const cost = day.cost ? ` · $${day.cost.toFixed(2)}` : "";
      return { label: dayLabel(day.date), value: day.tokens, tip: `${dayLabel(day.date)}: ${formatCount(day.tokens)} tokens${cost}` };
    }),
  );
  const headline = html`<p class="headline"><strong>${formatCount(total)}</strong> tokens in the last ${plural(days.length, "day")}${detail && detail.cost > 0 && html` · <strong>$${detail.cost.toFixed(2)}</strong>`}</p>`;
  if (!detail) return html`${headline}${chart}`;
  return html`${headline}${chart}${table(
    "Most recent days with usage",
    [{ label: "Day" }, { label: "Input", hint: "num" }, { label: "Output", hint: "num" }, { label: "Cached", hint: "wide num" }, { label: "Total", hint: "num" }, { label: "Cost", hint: "num" }],
    detail.days
      .filter((day) => day.tokens > 0)
      .slice(-5)
      .reverse()
      .map((day) => [dayLabel(day.date), formatCount(day.input), formatCount(day.output), formatCount(day.cached), formatCount(day.tokens), `$${day.cost.toFixed(2)}`]),
  )}`;
}

export function breakdown(state: DashboardState): Html {
  const data = state.breakdown;
  if (!data || data.models.length === 0) return none(state, "No usage recorded.");
  const agentName = new Map(state.agents.map((agent) => [agent.id, agent.name ?? agent.id]));
  const shares = (title: string, list: UsageShare[]) => {
    const total = list.reduce((sum, item) => sum + item.tokens, 0);
    return html`<section><h4>${title}</h4>${list.slice(0, 5).map((item) => share(item.name, item.tokens, total, `${formatCount(item.tokens)} · $${item.cost.toFixed(2)}`))}</section>`;
  };
  const calls = data.tools.reduce((sum, tool) => sum + tool.calls, 0);
  return html`<div class="columns">${shares("By model", data.models)}${shares("By agent", data.agents.map((item) => ({ ...item, name: agentName.get(item.name) ?? item.name })))}
${data.tools.length > 0 && html`<section><h4>Tool calls</h4>${data.tools.slice(0, 5).map((tool) => share(tool.name, tool.calls, calls, formatCount(tool.calls)))}</section>`}</div>`;
}

const AUTH_TONE: Record<string, Tone> = { ok: "ok", static: "ok", expiring: "warn", expired: "error", missing: "warn" };

export function quotas(state: DashboardState): Html {
  const { quotas: list, modelAuth, mcpAuth } = state;
  if (list.length + modelAuth.length + mcpAuth.length === 0) return none(state, "No model providers connected.");
  return html`${list.map(
    (quota) => html`<section class="group"><h4>${quota.provider}${quota.plan && html` <span class="dim">${quota.plan}</span>`}</h4>
${quota.windows.map((w) => meter(w.label, w.usedPercent, w.resetAt ? `resets ${formatAge(w.resetAt)}` : undefined, QUOTA_WARN_PERCENT))}${quota.error && html`<p class="text-terminal-amber">${quota.error}</p>`}</section>`,
  )}${modelAuth.length + mcpAuth.length > 0 &&
  html`<section class="group"><h4>Sign-ins</h4><ul class="rows">${modelAuth.map(
    (auth) =>
      html`<li class="spread"><span>${auth.provider}</span><span>${badge(AUTH_TONE[auth.status] ?? "muted", auth.status === "static" ? "API key" : auth.status)}${auth.expiresAt && html` <span class="dim">${formatAge(auth.expiresAt)}</span>`}</span></li>`,
  )}${mcpAuth.map(
    ({ server, state: auth }) =>
      html`<li class="spread"><span>${server} <span class="dim">MCP</span></span>${badge(auth === "authorized" ? "ok" : "warn", auth === "authorized" ? "ok" : "needs sign-in")}</li>`,
  )}</ul></section>`}`;
}

// --- Capabilities ----------------------------------------------------------

export function models(state: DashboardState): Html {
  if (state.models.length === 0) return none(state, "No models available.");
  return table(
    "Models",
    [{ label: "Model" }, { label: "Context", hint: "num" }],
    state.models.map((model) => [
      html`<span class="strong">${model.name}</span> <span class="dim">${[model.provider, model.reasoning && "reasoning"].filter(Boolean).join(" · ")}</span>${!model.available && html` ${badge("warn", "unavailable")}`}`,
      model.contextWindow ? formatCount(model.contextWindow) : "–",
    ]),
  );
}

export function tools(state: DashboardState): Html {
  if (state.tools.length === 0) return none(state, "No tools available.");
  return html`<ul class="rows">${state.tools.map(
    (group) => html`<li><div class="spread"><span class="strong">${group.label}</span><span class="dim">${plural(group.tools.length, "tool")}</span></div><p class="dim">${group.tools.join(", ")}</p></li>`,
  )}</ul>`;
}

export function skills(state: DashboardState): Html {
  if (state.skills.length === 0) return none(state, "No skills installed.");
  const ready = state.skills.filter((skill) => skill.eligible && !skill.disabled);
  const blocked = state.skills.filter((skill) => !skill.eligible && !skill.disabled && skill.missing.length > 0);
  return html`<p class="headline"><strong>${ready.length}</strong> of ${state.skills.length} ready</p>
<ul class="chips">${ready.map((skill) => html`<li>${skill.emoji && `${skill.emoji} `}${skill.name}</li>`)}</ul>
${blocked.length > 0 &&
  html`<section class="group"><h4>Missing requirements</h4><ul class="rows">${blocked.map(
    (skill) => html`<li><span class="strong">${skill.name}</span> <span class="dim">${skill.missing.join(", ")}</span></li>`,
  )}</ul></section>`}`;
}

// --- Infrastructure --------------------------------------------------------

export function nodes(state: DashboardState): Html {
  if (state.nodes.length === 0) return none(state, "No paired nodes.");
  const percent = (value: number | undefined) => (value === undefined ? "–" : `${Math.round(value)}%`);
  return table(
    "Nodes",
    [{ label: "Node" }, { label: "Status" }, { label: "Version", hint: "wide" }, { label: "Load", hint: "wide num" }, { label: "Memory", hint: "num" }, { label: "Seen", hint: "num" }],
    state.nodes.map((node) => [
      html`<span class="strong">${node.name}</span>${node.platform && html` <span class="dim">${node.platform}</span>`}`,
      node.pendingApproval ? badge("warn", "needs approval") : badge(node.connected ? "ok" : "muted", node.connected ? "connected" : "offline"),
      html`${node.version ?? "–"}${node.updateRequired && html` ${badge("warn", "update")}`}`,
      percent(node.load !== undefined && node.cpuCount ? (node.load / node.cpuCount) * 100 : undefined),
      percent(usedPercent(node.memoryTotal, node.memoryFree)),
      node.connected ? "now" : age(node.lastSeenAt, "–"),
    ]),
  );
}

export function clients(state: DashboardState): Html {
  if (state.presence.length === 0) return none(state, "No connected clients.");
  return html`<ul class="rows">${state.presence.map(
    (client) => html`<li><div class="spread"><span class="strong">${client.host ?? "unknown host"}</span><span class="dim">${age(client.lastActivityAt)}</span></div>
<p class="dim">${[client.mode, client.platform, client.version && `v${client.version}`].filter(Boolean).join(" · ")}</p></li>`,
  )}</ul>`;
}

export function queues(state: DashboardState): Html {
  if (state.lanes.length === 0) return none(state, "No work queues.");
  const ordered = [...state.lanes].sort((a, b) => b.active + b.queued - (a.active + a.queued) || a.lane.localeCompare(b.lane));
  return table(
    "Work queues, busiest first",
    [{ label: "Queue" }, { label: "State" }, { label: "Active", hint: "num" }, { label: "Queued", hint: "num" }],
    ordered.map((lane) => {
      const state_: readonly [Tone, string] = lane.blockedBy && lane.queued > 0
        ? ["warn", "full"]
        : lane.draining
          ? ["warn", "draining"]
          : lane.active > 0
            ? ["ok", "working"]
            : lane.queued > 0
              ? ["muted", "waiting"]
              : ["muted", "idle"];
      return [html`<span class="strong">${lane.lane}</span>`, badge(...state_), `${lane.active}${lane.max ? `/${lane.max}` : ""}`, lane.queued];
    }),
  );
}

export function memory(state: DashboardState): Html {
  const info = state.memory;
  if (!info) return none(state, "No memory provider.");
  const embedding: Record<typeof info.embedding, readonly [Tone, string]> = {
    ok: ["ok", "ready"],
    failed: ["error", "failing"],
    unchecked: ["muted", "not checked"],
  };
  return facts([
    ["Embeddings", badge(...embedding[info.embedding])],
    ["Provider", info.provider],
    ["Agent", info.agentId],
  ]);
}

// --- Activity --------------------------------------------------------------

const FEED_LIMIT = 50;

export function feed(state: DashboardState, _isPrivate = true, groups?: ReadonlySet<EventGroup>): Html {
  const shown = state.events.filter((event) => !groups || groups.has(eventGroup(event.event)));
  if (shown.length === 0) return empty(state.events.length ? "No events match these filters." : "No events yet.");
  return html`<ul class="rows feed">${shown.slice(0, FEED_LIMIT).map((event) => {
    const at = new Date(event.receivedAt);
    return html`<li><time datetime="${at.toISOString()}">${at.toLocaleTimeString()}</time> <span class="strong">${event.event}</span> <span class="dim">${event.detail}</span></li>`;
  })}</ul>`;
}

const AUDIT_TONE: Record<string, Tone> = { succeeded: "ok", failed: "error", timed_out: "error", blocked: "warn", cancelled: "warn" };

export function audit(state: DashboardState): Html {
  if (state.audit.length === 0) return none(state, "No audited activity yet.");
  return html`<ul class="rows">${state.audit.slice(0, FEED_LIMIT).map(
    (entry) => html`<li><div class="spread"><span class="strong">${entry.action}</span>${badge(AUDIT_TONE[entry.status] ?? "muted", entry.status.replace("_", " "))}</div>
<p class="dim">${[entry.actor, entry.target, formatAge(entry.at)].filter(Boolean).join(" · ")}</p></li>`,
  )}</ul>`;
}
