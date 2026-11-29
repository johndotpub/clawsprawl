/**
 * View-aware panel renderers.
 *
 * Every public panel renders from the aggregate {@link FleetSummary} for
 * anonymous visitors and composes the detailed renderers in `panels.ts` when
 * the private view is unlocked. One renderer per panel, no duplicated copies.
 */
import { formatTokenCount } from "../adapters";
import type { DashboardState } from "../store";
import type { FleetStatus, FleetSummary } from "../summary";
import {
  renderChannelsStatusRows,
  renderCronRows,
  renderCronSchedulerRows,
  renderHealthRows,
  renderSkillsRows,
  renderStatusRows,
  renderToolCatalogRows,
  renderUsageCostRows,
  renderUsageTimeseriesRows,
} from "./panels";
import { badge, emptyRow, formatAge, formatAgentModel, isEmptyRow, label, muted, row, sparkline, tag } from "./shared";

type Tone = "ok" | "warn" | "error" | "muted";

/** Display tone + word for the overall fleet status. */
export const FLEET_STATUS_LABEL: Record<FleetStatus, readonly [Tone, string]> = {
  ok: ["ok", "operational"],
  degraded: ["warn", "degraded"],
  down: ["error", "offline"],
  unknown: ["muted", "unknown"],
};

const NO_DATA = "Waiting for gateway data.";

function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** Join detail renderers, dropping their empty states when others have rows. */
function compose(...parts: string[]): string {
  return parts.filter((html) => html && !isEmptyRow(html)).join("") || parts[0] || "";
}

/** Gateway: status + freshness for everyone; runtime detail for operators. */
export function renderGatewayPanel(state: DashboardState, isPrivate: boolean): string {
  const summary = state.summary;
  if (!summary) return emptyRow(NO_DATA);
  const [tone, word] = FLEET_STATUS_LABEL[summary.status];
  const updatedMs = state.lastSuccessfulSnapshotAt ? Date.parse(state.lastSuccessfulSnapshotAt) : NaN;
  const rows = [
    row([label("Status"), badge(tone, word)]),
    row([
      label("Data"),
      badge(state.stale ? "warn" : "ok", state.stale ? "stale" : "fresh"),
      muted(Number.isFinite(updatedMs) ? `updated ${formatAge(updatedMs)}` : "never updated"),
    ]),
  ];
  if (!isPrivate) return rows.join("");
  rows.push(
    row([
      label("Connection"),
      muted(state.connectionState),
      muted(`reconnects ${state.reconnectCount}`),
      muted(`errors ${state.errorCount}`),
    ]),
  );
  return rows.join("") + compose(renderStatusRows(state));
}

/** Channels: up/down per channel publicly; probes and accounts privately. */
export function renderChannelsPanel(state: DashboardState, isPrivate: boolean): string {
  if (isPrivate) return compose(renderHealthRows(state), renderChannelsStatusRows(state));
  const channels = state.summary?.channels ?? [];
  if (channels.length === 0) return emptyRow(state.summary ? "No channels configured." : NO_DATA);
  return channels.map((channel) => row([label(channel.label), badge(channel.up ? "ok" : "error", channel.up ? "up" : "down")])).join("");
}

/** Agents: presence for everyone; model per agent for operators. */
export function renderAgentsPanel(state: DashboardState, isPrivate: boolean): string {
  const agents = state.summary?.agents ?? [];
  if (agents.length === 0) return emptyRow(state.summary ? "No agents registered." : NO_DATA);
  const models = new Map(state.agents.map((agent) => [agent.id, formatAgentModel(agent.model)]));
  return agents
    .map((agent) => {
      const children = [
        label(`${agent.emoji ? `${agent.emoji} ` : ""}${agent.name ?? agent.id}`),
        badge(agent.busy ? "ok" : "muted", agent.busy ? "busy" : "idle"),
        muted(agent.lastActiveAt ? `active ${formatAge(agent.lastActiveAt)}` : "no activity yet"),
        muted(plural(agent.sessions, "session")),
      ];
      const model = models.get(agent.id);
      if (isPrivate && model && model !== "n/a") children.push(tag(model));
      return row(children);
    })
    .join("");
}

/** Schedules: health ratio for everyone; scheduler + every job for operators. */
export function renderSchedulesPanel(state: DashboardState, isPrivate: boolean): string {
  const cron = state.summary?.cron;
  if (!cron) return emptyRow(NO_DATA);
  const summaryRow = row([
    label("Jobs"),
    badge(cron.failing > 0 ? "error" : cron.total > 0 ? "ok" : "muted", `${cron.healthy}/${cron.total} healthy`),
    muted(cron.nextRunAt ? `next run ${formatAge(cron.nextRunAt)}` : "no run scheduled"),
  ]);
  if (!isPrivate) return summaryRow;
  return summaryRow + compose(renderCronSchedulerRows(state), renderCronRows(state));
}

/** Token usage: 7-day sparkline for everyone (no cost); costs + quotas privately. */
export function renderUsagePanel(state: DashboardState, isPrivate: boolean): string {
  const days = state.summary?.tokensDaily ?? [];
  const total = days.reduce((sum, day) => sum + day.tokens, 0);
  const trend =
    days.length > 0
      ? row([
          sparkline(days.map((day) => day.tokens), "Tokens per day, last 7 days"),
          label(`${formatTokenCount(total, true)} tokens`),
          muted(`last ${plural(days.length, "day")}`),
        ])
      : emptyRow(state.summary ? "No usage recorded." : NO_DATA);
  if (!isPrivate) return trend;
  return trend + compose(renderUsageCostRows(state), state.usageTimeseries ? renderUsageTimeseriesRows(state.usageTimeseries) : "");
}

function countPanel(count: number | undefined, noun: string): string {
  return count === undefined ? emptyRow(NO_DATA) : row([label(plural(count, noun))]);
}

/** Tools: count publicly (names are recon surface); full catalog privately. */
export function renderToolsPanel(state: DashboardState, isPrivate: boolean): string {
  return isPrivate ? renderToolCatalogRows(state) : countPanel(state.summary?.toolCount, "tool");
}

/** Skills: count publicly; full inventory privately. */
export function renderSkillsPanel(state: DashboardState, isPrivate: boolean): string {
  return isPrivate ? renderSkillsRows(state) : countPanel(state.summary?.skillCount, "skill");
}

/**
 * Header status: the server's fleet verdict, unless the browser has since
 * lost the data (stale snapshot or failed refresh). Then it reads "stale"
 * rather than repeating a verdict that may no longer hold.
 */
function headerStatus(state: Pick<DashboardState, "summary" | "stale" | "connectionState">): readonly [Tone, string] {
  const status = state.summary?.status ?? "unknown";
  const dataLost = state.stale || state.connectionState === "error";
  return dataLost && status !== "down" && status !== "unknown" ? ["warn", "stale"] : FLEET_STATUS_LABEL[status];
}

/** Header KPI strings, shared by both views. */
export function summarizeKpis(state: Pick<DashboardState, "summary" | "stale" | "connectionState">): {
  status: readonly [Tone, string];
  agents: string;
  channels: string;
  cron: string;
} {
  const summary = state.summary;
  if (!summary) return { status: FLEET_STATUS_LABEL.unknown, agents: "-", channels: "-", cron: "-" };
  const busy = summary.agents.filter((agent) => agent.busy).length;
  const up = summary.channels.filter((channel) => channel.up).length;
  return {
    status: headerStatus(state),
    agents: `${plural(summary.agents.length, "agent")} · ${busy} busy`,
    channels: `${up}/${summary.channels.length} channels up`,
    cron: `${summary.cron.healthy}/${summary.cron.total} jobs healthy`,
  };
}

/** Accessible one-line announcement of the fleet state (single aria-live region). */
export function announceFleet(state: Pick<DashboardState, "summary" | "stale" | "connectionState">): string {
  if (!state.summary) return "Waiting for gateway data.";
  const kpis = summarizeKpis(state);
  return [`Fleet ${kpis.status[1]}`, kpis.agents, kpis.channels, kpis.cron].join(". ") + ".";
}

