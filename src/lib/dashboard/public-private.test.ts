import { describe, expect, it } from "vitest";
import { buildPrivateEvent, buildPrivateSnapshot, buildPublicSnapshot } from "./public-private";
import { buildFleetSummary } from "./summary";
import { normalizeAgents } from "./adapters";
import type { DashboardSnapshot } from "../gateway/server-service";
import type { EventFrame } from "../gateway/types";

const NOW = Date.parse("2026-11-29T12:00:00.000Z");

/** A full private snapshot seeded with every kind of value that must stay private. */
function makeSnapshot(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  return {
    connectionState: "connected",
    lastUpdatedAt: "2026-11-29T12:00:00.000Z",
    lastSuccessfulSnapshotAt: "2026-11-29T12:00:00.000Z",
    stale: false,
    reconnectCount: 1,
    errorCount: 2,
    agents: [
      { id: "ceo", name: "CEO", model: "ollama-3090/deepseek", workspace: "/home/private/ws", identity: { emoji: "🦞" } },
      { id: "ops", model: { primary: "secret-model" } },
    ],
    sessions: [
      { key: "agent:ceo:main", agentId: "ceo", updatedAt: NOW - 60_000 },
      { key: "agent:ceo:discord", agentId: "ceo", updatedAt: NOW - 5_000 },
      { key: "agent:ops:main", agentId: "ops" },
    ],
    activeRunIds: ["agent:ceo:discord"],
    cronJobs: [
      { id: "nightly", name: "nightly", enabled: true },
      { id: "hourly", name: "hourly", enabled: true },
      { id: "off", name: "off", enabled: false },
    ],
    cronRuns: [
      { ts: 2, jobId: "nightly", status: "ok" },
      { ts: 3, jobId: "hourly", status: "error", error: "secret stack trace" },
    ],
    cronScheduler: { enabled: true, jobs: 3, nextWakeAtMs: NOW + 32 * 60_000, storePath: "/private/cron.db" },
    models: [{ id: "ollama-5090/qwen", provider: "ollama-5090" }],
    health: {
      ok: true,
      ts: 1,
      channelOrder: ["discord", "slack"],
      channelLabels: { discord: "Discord" },
      channels: {
        discord: { running: true, probeOk: true, botUsername: "secret-bot" },
        slack: { running: false, lastError: "token revoked" },
      },
    },
    status: { ok: true, runtimeVersion: "2026.11.12", channelSummary: ["Discord: configured (token:config)"] },
    presence: [{ ts: 1, host: "private-host", ip: "10.0.0.9" }],
    usageCost: {
      updatedAt: 1,
      days: 8,
      daily: Array.from({ length: 8 }, (_, i) => ({
        date: `2026-11-${String(20 + i).padStart(2, "0")}`,
        input: 1, output: 1, cacheRead: 0, cacheWrite: 0,
        totalTokens: 1000 * (i + 1),
        totalCost: 12.34,
      })),
      totals: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 36_000, totalCost: 98.76 },
    },
    usageStatus: null,
    toolsCatalog: {
      agentId: "ceo",
      profiles: [],
      groups: [{ id: "core", label: "Core", source: "core", tools: [{ id: "exec" }, { id: "secrets" }] as never }],
    },
    skillsStatus: {
      workspaceDir: "/private/skills",
      managedSkillsDir: "/private/managed",
      skills: [{ name: "agent-containment-audit", description: "d", source: "s", bundled: false, always: false, disabled: false, eligible: true }],
    },
    channelsStatus: null,
    memoryStatus: null,
    sessionsByAgent: new Map(),
    serverVersion: "2026.11.12",
    availableMethods: ["status"],
    availableEvents: [],
    gatewayCapabilities: ["agent-kind"],
    scopeHints: [],
    updateAvailable: { currentVersion: "2026.11.12", latestVersion: "2026.11.13", channel: "stable" },
    shutdown: null,
    usageTimeseries: null,
    nodeFleet: null,
    auditTimeline: null,
    skillProposals: null,
    ...overrides,
  } as DashboardSnapshot;
}

describe("buildPublicSnapshot", () => {
  it("contains only connection metadata and the fleet summary", () => {
    expect(Object.keys(buildPublicSnapshot(makeSnapshot())).sort()).toEqual(
      ["connectionState", "lastSuccessfulSnapshotAt", "lastUpdatedAt", "shutdown", "stale", "summary"],
    );
  });

  it("never serializes private values (models, versions, tools, skills, costs, keys, errors, hosts)", () => {
    const json = JSON.stringify(buildPublicSnapshot(makeSnapshot()));
    for (const secret of [
      "ollama", "deepseek", "secret-model", "2026.11", "exec", "secrets", "agent-containment-audit",
      "12.34", "98.76", "agent:ceo", "secret stack trace", "token revoked", "secret-bot",
      "private-host", "10.0.0.9", "/private", "/home/private", "token:config", "agent-kind",
    ]) {
      expect(json, secret).not.toContain(secret);
    }
  });
});

describe("public shutdown notice", () => {
  it("carries the restart ETA but never the gateway's free-text reason", () => {
    const withReason = makeSnapshot({ shutdown: { reason: "OOM in /srv/secret/worker", restartExpectedMs: 30_000 } });
    expect(buildPublicSnapshot(withReason).shutdown).toEqual({ restartExpectedMs: 30_000 });
    expect(buildPublicSnapshot(makeSnapshot({ shutdown: { reason: "x" } })).shutdown).toEqual({});
    expect(buildPublicSnapshot(makeSnapshot()).shutdown).toBeNull();
  });
});

describe("buildFleetSummary", () => {
  const summary = buildFleetSummary(makeSnapshot());

  it("reports agents with busy/idle, last activity and session counts", () => {
    expect(summary.agents).toEqual([
      { id: "ceo", name: "CEO", emoji: "🦞", busy: true, lastActiveAt: NOW - 5_000, sessions: 2 },
      { id: "ops", busy: false, sessions: 1 },
    ]);
  });

  it("reports channel liveness with labels, cron health, tokens and counts", () => {
    expect(summary.channels).toEqual([
      { id: "discord", label: "Discord", up: true },
      { id: "slack", label: "slack", up: false },
    ]);
    expect(summary.cron).toEqual({ total: 2, healthy: 1, failing: 1, nextRunAt: NOW + 32 * 60_000 });
    expect(summary.tokensDaily).toHaveLength(7);
    expect(summary.tokensDaily.at(-1)).toEqual({ date: "2026-11-27", tokens: 8000 });
    expect(summary.toolCount).toBe(2);
    expect(summary.skillCount).toBe(1);
  });

  it("derives the overall status", () => {
    expect(summary.status).toBe("degraded"); // slack down + failing cron
    const healthy = makeSnapshot({
      cronRuns: [],
      health: { ok: true, ts: 1, channels: { discord: { running: true, probeOk: true } } },
    });
    expect(buildFleetSummary(healthy).status).toBe("ok");
    expect(buildFleetSummary({ ...healthy, connectionState: "reconnecting" }).status).toBe("down");
    expect(buildFleetSummary({ ...healthy, lastSuccessfulSnapshotAt: null }).status).toBe("unknown");
  });
});

describe("agent identity through the real normalizer", () => {
  it("keeps identity emoji/name from agents.list so the status page can show them", () => {
    const agents = normalizeAgents({
      agents: [
        { id: "ceo", identity: { name: "CEO", emoji: "🦞", theme: "ignored", avatar: "/private/a.png" } },
        { id: "ops", emoji: "🛠️" },
        { id: "bare" },
      ],
    });
    expect(agents[0]?.identity).toEqual({ name: "CEO", emoji: "🦞" });
    const summary = buildFleetSummary(makeSnapshot({ agents, sessions: [], activeRunIds: [] }));
    expect(summary.agents.map((a) => a.emoji)).toEqual(["🦞", "🛠️", undefined]);
    expect(summary.agents[0]?.name).toBe("CEO");
  });
});

describe("private payloads", () => {
  it("private snapshot is the full snapshot plus the summary", () => {
    const full = makeSnapshot();
    const priv = buildPrivateSnapshot(full);
    expect(priv.models).toBe(full.models);
    expect(priv.summary.agents).toHaveLength(2);
  });

  it("private events pass through unchanged", () => {
    const event: EventFrame = { type: "event", event: "session.tool", payload: { tool: "bash" } };
    expect(buildPrivateEvent(event)).toBe(event);
  });
});
