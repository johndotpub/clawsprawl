import { describe, expect, it } from "vitest";
import { buildFleet } from "../../../tests/support/fleet.mjs";
import { sampleSnapshot } from "../../../tests/support/snapshot";
import { buildPrivateSnapshot, buildPublicSnapshot } from "./public-private";
import { buildFleetSummary } from "./summary";

describe("public snapshot", () => {
  const snapshot = sampleSnapshot({
    shutdown: { reason: "private reason", restartExpectedMs: 5000 },
    connectionError: { code: "X", hint: "private hint" },
    updateAvailable: { currentVersion: "2026.12.21", latestVersion: "2026.12.24", channel: "private-channel" },
  });
  const published = buildPublicSnapshot(snapshot);
  const text = JSON.stringify(published);

  it("has exactly the allowlisted fields", () => {
    expect(Object.keys(published).sort()).toEqual(["connectionState", "lastSuccessfulSnapshotAt", "lastUpdatedAt", "shutdown", "stale", "summary"]);
    expect(Object.keys(published.summary).sort()).toEqual(["agents", "channels", "cron", "skillCount", "status", "tokensDaily", "toolCount"]);
    expect(published.shutdown).toEqual({ restartExpectedMs: 5000 });
    expect(buildPublicSnapshot({ ...snapshot, shutdown: { reason: "x" } }).shutdown).toEqual({});
    expect(buildPublicSnapshot({ ...snapshot, shutdown: null }).shutdown).toBeNull();
  });

  it("leaks nothing an operator did not choose to publish", () => {
    const fleet = buildFleet();
    const secrets = [
      "private", "example.com", "2026.12.21", "harbor", "10.9.8", "/srv", "sprawl-bot", "IMAP", "totalCost", "cost",
      ...fleet["models.list"].models.map((m: { name: string }) => m.name),
      ...fleet["cron.list"].jobs.map((j: { name: string }) => j.name),
      ...fleet["skills.status"].skills.map((s: { name: string }) => s.name),
      ...fleet["sessions.list"].sessions.map((s: { displayName: string }) => s.displayName),
      ...fleet["node.list"].nodes.map((node: { displayName: string }) => node.displayName),
    ];
    for (const secret of secrets) expect(text, secret).not.toContain(secret);
  });

  it("gives operators the whole snapshot with the same summary", () => {
    const operator = buildPrivateSnapshot(snapshot);
    expect(operator.models).toHaveLength(4);
    expect(operator.summary).toEqual(published.summary);
  });
});

describe("fleet summary", () => {
  it("aggregates agents, channels, jobs and a week of tokens", () => {
    const summary = buildFleetSummary(sampleSnapshot());
    expect(summary.status).toBe("degraded");
    expect(summary.agents.map((a) => [a.id, a.busy, a.sessions])).toEqual([["main", true, 2], ["ops", true, 2], ["scout", false, 2], ["scribe", false, 1]]);
    expect(summary.channels.filter((c) => c.up)).toHaveLength(2);
    expect(summary.cron).toMatchObject({ total: 5, healthy: 4, failing: 1 });
    expect(summary.tokensDaily).toHaveLength(7);
    expect([summary.toolCount, summary.skillCount]).toEqual([12, 9]);
  });

  it("separates ok, degraded, down and unknown", () => {
    const healthy = { health: { ok: true, channels: [], pluginErrors: [], crashes: 0 }, cronJobs: [] };
    const status = (overrides: Parameters<typeof sampleSnapshot>[0]) => buildFleetSummary(sampleSnapshot({ ...healthy, ...overrides })).status;
    expect(status({})).toBe("ok");
    expect(status({ stale: true })).toBe("degraded");
    expect(status({ connectionState: "reconnecting" })).toBe("down");
    expect(status({ lastSuccessfulSnapshotAt: null })).toBe("unknown");
    expect(status({ lastSuccessfulSnapshotAt: null, connectionError: { code: "X", hint: "" } })).toBe("down");
  });
});
