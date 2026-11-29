import { describe, expect, it } from "vitest";
import type { DashboardState } from "../store";
import type { FleetSummary } from "../summary";
import {
  announceFleet,
  renderAgentsPanel,
  renderChannelsPanel,
  renderGatewayPanel,
  renderSchedulesPanel,
  renderSkillsPanel,
  renderToolsPanel,
  renderUsagePanel,
  summarizeKpis,
} from "./fleet";
import { badge, emptyRow, isEmptyRow, sparkline } from "./shared";

const NOW = Date.now();

const summary: FleetSummary = {
  status: "degraded",
  agents: [
    { id: "ceo", name: "CEO", emoji: "🦞", busy: true, lastActiveAt: NOW - 60_000, sessions: 2 },
    { id: "ops", busy: false, sessions: 0 },
  ],
  channels: [
    { id: "discord", label: "Discord", up: true },
    { id: "email", label: "Email", up: false },
  ],
  cron: { total: 3, healthy: 2, failing: 1, nextRunAt: NOW + 10 * 60_000 + 500 },
  tokensDaily: [
    { date: "2026-11-27", tokens: 1000 },
    { date: "2026-11-28", tokens: 3000 },
  ],
  toolCount: 27,
  skillCount: 1,
};

/** A state holding private detail, so tests prove the public view ignores it. */
function state(overrides: Partial<DashboardState> = {}): DashboardState {
  return {
    connectionState: "connected",
    lastUpdatedAt: new Date(NOW).toISOString(),
    lastSuccessfulSnapshotAt: new Date(NOW - 5_000).toISOString(),
    stale: false,
    reconnectCount: 3,
    errorCount: 1,
    agents: [{ id: "ceo", model: "ollama/deepseek" }],
    sessions: [],
    cronJobs: [{ id: "nightly", name: "nightly-secret-job", enabled: true }],
    cronRuns: [],
    models: [],
    health: { ok: true, ts: 1, channels: { discord: { running: true, probe: { ok: true, elapsedMs: 9 } } } },
    status: { ok: true, runtimeVersion: "2026.11.12" },
    presence: [],
    usageCost: null,
    usageStatus: null,
    toolsCatalog: { agentId: "ceo", profiles: [], groups: [{ id: "core", label: "Core", source: "core", tools: [{ id: "exec-secret" }] as never }] },
    skillsStatus: null,
    channelsStatus: null,
    cronScheduler: null,
    memoryStatus: null,
    events: [],
    updateAvailable: null,
    shutdown: null,
    activeRunIds: [],
    gatewayCapabilities: [],
    scopeHints: [],
    usageTimeseries: null,
    nodeFleet: null,
    auditTimeline: null,
    skillProposals: null,
    summary,
    availableMethods: [],
    ...overrides,
  } as DashboardState;
}

describe("public renderers use only the summary", () => {
  const renderers = [renderGatewayPanel, renderChannelsPanel, renderAgentsPanel, renderSchedulesPanel, renderUsagePanel, renderToolsPanel, renderSkillsPanel];

  it("never render private detail present in state", () => {
    const html = renderers.map((render) => render(state(), false)).join("");
    for (const secret of ["2026.11.12", "ollama", "nightly-secret-job", "exec-secret", "reconnects", "9ms"]) {
      expect(html, secret).not.toContain(secret);
    }
  });

  it("renders the fleet facts", () => {
    expect(renderGatewayPanel(state(), false)).toContain("degraded");
    expect(renderChannelsPanel(state(), false)).toMatch(/Discord.*up.*Email.*down/s);
    const agents = renderAgentsPanel(state(), false);
    expect(agents).toContain("🦞 CEO");
    expect(agents).toContain("busy");
    expect(agents).toContain("active 1m ago");
    expect(agents).toContain("2 sessions");
    expect(agents).toContain("no activity yet");
    expect(renderSchedulesPanel(state(), false)).toMatch(/2\/3 healthy.*next run in 10m/s);
    expect(renderUsagePanel(state(), false)).toContain("4k tokens");
    expect(renderToolsPanel(state(), false)).toContain("27 tools");
    expect(renderSkillsPanel(state(), false)).toContain("1 skill<");
  });

  it("shows a waiting state before the first snapshot", () => {
    for (const render of renderers) {
      expect(isEmptyRow(render(state({ summary: null }), false))).toBe(true);
    }
  });
});

describe("private renderers compose the detail views", () => {
  it("add runtime, models, probes and job names", () => {
    expect(renderGatewayPanel(state(), true)).toContain("2026.11.12");
    expect(renderGatewayPanel(state(), true)).toContain("reconnects 3");
    expect(renderAgentsPanel(state(), true)).toContain("ollama/deepseek");
    expect(renderChannelsPanel(state(), true)).toContain("probe ok 9ms");
    expect(renderSchedulesPanel(state(), true)).toContain("nightly-secret-job");
    expect(renderToolsPanel(state(), true)).toContain("exec-secret");
  });
});

describe("header KPIs", () => {
  const live = { summary, stale: false, connectionState: "connected" as const };

  it("summarizes the fleet in one line each", () => {
    expect(summarizeKpis(live)).toEqual({
      status: ["warn", "degraded"],
      agents: "2 agents · 1 busy",
      channels: "1/2 channels up",
      cron: "2/3 jobs healthy",
    });
    expect(summarizeKpis({ ...live, summary: null }).status).toEqual(["muted", "unknown"]);
    expect(announceFleet(live)).toBe("Fleet degraded. 2 agents · 1 busy. 1/2 channels up. 2/3 jobs healthy.");
  });

  it("reads stale once the browser loses the data, instead of repeating the last verdict", () => {
    const healthy = { ...live, summary: { ...summary, status: "ok" as const } };
    expect(summarizeKpis(healthy).status).toEqual(["ok", "operational"]);
    expect(summarizeKpis({ ...healthy, stale: true }).status).toEqual(["warn", "stale"]);
    expect(summarizeKpis({ ...healthy, connectionState: "error" }).status).toEqual(["warn", "stale"]);
    // A worse server verdict is kept.
    const down = { ...live, summary: { ...summary, status: "down" as const }, stale: true };
    expect(summarizeKpis(down).status).toEqual(["error", "offline"]);
  });
});

describe("shared primitives", () => {
  it("badge pairs a shape glyph with the word", () => {
    expect(badge("ok", "up")).toContain(">●</span>up<");
    expect(badge("error", "down")).toContain(">■</span>down<");
  });

  it("emptyRow is recognisable by isEmptyRow", () => {
    expect(isEmptyRow(emptyRow("x"))).toBe(true);
    expect(isEmptyRow(badge("ok", "x"))).toBe(false);
  });

  it("sparkline scales values into the viewBox and labels itself", () => {
    const svg = sparkline([0, 50, 100], "Tokens & <stuff>");
    expect(svg).toContain('points="0.0,22.0 50.0,12.0 100.0,2.0"');
    expect(svg).toContain('aria-label="Tokens &amp; &lt;stuff&gt;"');
  });
});
