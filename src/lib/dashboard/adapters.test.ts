import { describe, expect, it } from "vitest";
import { buildFleet } from "../../../tests/support/fleet.mjs";
import * as n from "./adapters";

const NOW = Date.UTC(2026, 11, 25, 12);
const fleet = buildFleet(NOW);

describe("normalizers", () => {
  it("survive missing, null and mistyped payloads", () => {
    for (const [name, normalize] of Object.entries(n)) {
      if (!name.startsWith("normalize")) continue;
      for (const junk of [undefined, null, [], {}, "text", 7, [null, 1, "x", {}]]) {
        expect(() => (normalize as (raw: unknown) => unknown)(junk), `${name}(${JSON.stringify(junk)})`).not.toThrow();
      }
    }
  });

  it("reads agent identity and model from either shape", () => {
    expect(n.normalizeAgents(fleet["agents.list"])[0]).toEqual({ id: "main", name: "Molt", emoji: "🦞", model: "anthropic/claude-opus-5-6", degraded: false });
    expect(n.normalizeAgents([{ id: "a", identity: { name: "Ann" }, model: "m1" }, { name: "no id" }])).toEqual([{ id: "a", name: "Ann", model: "m1", degraded: false }]);
  });

  it("tells running, idle and unknown sessions apart", () => {
    const [active, ids, idle, unknown] = n.normalizeSessions([
      { key: "agent:a:1", hasActiveRun: true },
      { key: "agent:a:2", activeRunIds: ["r"] },
      { key: "agent:a:3", activeRunIds: [] },
      { key: "agent:a:4", activeRunIds: null },
    ]);
    expect([active.running, ids.running, idle.running]).toEqual([true, true, false]);
    expect(unknown).not.toHaveProperty("running");
    expect(unknown.agentId).toBe("a");
  });

  it("describes every schedule kind", () => {
    const schedules = n.normalizeCronJobs(fleet["cron.list"]).map((job) => job.schedule);
    expect(schedules).toEqual(["every 30m", "0 8 * * * (Europe/London)", "15 3 * * * (UTC)", "every 6h", "once 2026-12-30 12:00Z", "0 0 * * 0"]);
  });

  it("reads job health from the job state", () => {
    const [, digest, backup] = n.normalizeCronJobs(fleet["cron.list"]);
    expect(digest).toMatchObject({ lastStatus: "error", consecutiveErrors: 3, lastDurationMs: 5100 });
    expect(backup).toMatchObject({ running: true, agentId: "ops" });
  });

  it("reports configured channels only, and down when the probe fails", () => {
    const { channels } = n.normalizeHealth(fleet.health);
    expect(channels.map((c) => [c.id, c.up])).toEqual([["discord", true], ["telegram", true], ["email", false]]);
  });

  it.each([
    [{ running: true }, true],
    [{ running: true, connected: true, healthState: "healthy" }, true],
    [{ running: true, connected: false }, false],
    [{ running: true, connected: false, healthState: "reconnect-grace" }, true],
    [{ running: true, connected: true, healthState: "stuck" }, false],
    [{ running: false }, false],
  ])("reads a channel %j as up: %s", (channel, up) => {
    expect(n.normalizeHealth({ ok: true, channels: { x: channel } }).channels[0]?.up).toBe(up);
  });

  it("does not report a channel or account that was switched off", () => {
    expect(n.normalizeHealth({ ok: true, channels: { x: { enabled: false, running: false } } }).channels).toEqual([]);
    expect(n.normalizeChannels({ channelAccounts: { x: [{ accountId: "a", enabled: false }] } }).accounts.x).toEqual([]);
  });

  it("reads a channel account as up unless it says otherwise", () => {
    const { accounts } = n.normalizeChannels(fleet["channels.status"]);
    expect(accounts.telegram[0]).toMatchObject({ up: true });
    expect(accounts.email[0]).toMatchObject({ up: false, reconnectAttempts: 4 });
  });

  it("names degraded secrets by their owner", () => {
    expect(n.normalizeStatus({ degradedSecretOwners: [{ ownerKind: "plugin", ownerId: "vault" }] }).degradedSecrets).toEqual(["vault"]);
  });

  it("does not call an unchecked embedding provider failed", () => {
    const embedding = (value: unknown) => n.normalizeMemory({ embedding: value });
    expect(embedding({ ok: true })).toMatchObject({ embedding: "ok" });
    expect(embedding({ ok: false, checked: false, error: "not checked; run doctor" })).toMatchObject({ embedding: "unchecked" });
    expect(embedding({ ok: false, checked: false, error: "x" })).not.toHaveProperty("error");
    expect(embedding({ ok: false, checked: true, error: "401" })).toMatchObject({ embedding: "failed", error: "401" });
  });

  it("reads quota windows as percentages", () => {
    expect(n.normalizeQuotas({ refreshing: true, providers: [] })).toBeUndefined();
    expect(n.normalizeQuotas(fleet["usage.status"])?.[0]).toMatchObject({ provider: "Anthropic", plan: "Max", windows: [{ label: "5h", usedPercent: 46 }, { label: "Week", usedPercent: 83 }] });
  });

  it("reads audit events and hides opaque sender references", () => {
    const rows = n.normalizeAudit(fleet["audit.activity.list"]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ at: NOW - 60_000, action: "tool.action.finished", actor: "main", status: "succeeded", target: "exec" });
    expect(rows[2].actor).toBe("channel sender");
  });

  it("collapses connections to one row per device, most recent first", () => {
    const rows = n.normalizePresence(fleet["system-presence"]);
    expect(rows.map((row) => row.host)).toEqual(["harbor", "workstation", "phone"]);
    expect(rows[1].lastActivityAt).toBe(NOW - 60_000);
    expect(n.normalizePresence([{ host: "a" }, { host: "b" }])).toHaveLength(2);
  });

  it("flags nodes that need an update or approval", () => {
    const [atlas, comet] = n.normalizeNodes(fleet["node.list"]);
    expect(atlas).toMatchObject({ name: "atlas", updateRequired: false, load: 7.2 });
    expect(comet.updateRequired).toBe(true);
    expect(n.normalizeNodes([{ nodeId: "x", approvalState: "pending-reapproval" }])[0].pendingApproval).toBe(true);
  });

  it("names degraded things whether they are strings or objects", () => {
    expect(n.normalizeStatus({ failedPlugins: ["a", { pluginId: "b" }, { name: "c" }, {}, 3] }).failedPlugins).toEqual(["a", "b", "c"]);
  });

  it("drops secrets, paths, commands and addresses", () => {
    const everything = JSON.stringify(
      Object.entries({
        "agents.list": n.normalizeAgents, "sessions.list": n.normalizeSessions, "cron.status": n.normalizeScheduler, "channels.status": n.normalizeChannels, status: n.normalizeStatus,
        "system-presence": n.normalizePresence, "usage.status": n.normalizeQuotas, "models.authStatus": n.normalizeModelAuth, "skills.status": n.normalizeSkills, "cron.runs": n.normalizeJobRuns, "backup.status": n.normalizeBackups, "systems.history": n.normalizeSystemHistory,
      }).map(([method, normalize]) => normalize(fleet[method])),
    );
    for (const secret of ["private-", "/srv/openclaw", "10.9.8.", "@example.com"]) expect(everything).not.toContain(secret);
  });

  it("ranks usage by model, agent and tool", () => {
    const out = n.normalizeBreakdown(fleet["sessions.usage"]);
    expect([out.models[0].name, out.agents[1].name, out.tools[0]]).toEqual(["claude-opus-5-6", "scout", { name: "exec", calls: 2140 }]);
  });

  it("reads job runs oldest first, and tells undelivered from failed", () => {
    const entry = (at: number, status: string, completionStatus?: string) => ({ jobId: "j", runAtMs: at, status, completionStatus });
    const runs = n.normalizeJobRuns({ entries: [entry(4, "skipped"), entry(3, "ok", "failed"), entry(2, "error", "failed"), entry(1, "ok", "succeeded"), { status: "ok" }] });
    expect(runs.j.map((run) => run.outcome)).toEqual(["ok", "failed", "undelivered", "skipped"]);
    expect(n.normalizeJobRuns({ entries: Array.from({ length: 50 }, (_, i) => entry(i, "ok")) }).j).toHaveLength(20);
  });

  it("thins history but keeps the newest sample", () => {
    const { gateway, nodes } = n.normalizeSystemHistory({ gateway: Array.from({ length: 360 }, (_, i) => ({ atMs: i, loadAverage: [i, 0, 0] })), nodes: [{ nodeId: "a", samples: [{ atMs: 1 }] }] });
    expect(gateway).toHaveLength(72);
    expect(gateway.at(-1)).toMatchObject({ at: 359, load: 359 });
    expect(nodes.a).toHaveLength(1);
  });

  it("keeps the last good backup when the latest failed, and lists schedules that never ran", () => {
    const rows = n.normalizeBackups({
      targets: [{ kind: "git", target: "/a/b/work", latest: { status: "failed", createdAt: 9, error: "disk full" }, latestOk: { status: "ok", createdAt: 5, bytes: 10 } }],
      schedules: [{ target: "/a/b/work", enabled: true, everyMs: 60, nextRunAtMs: 100 }, { target: "C:\\x\\db", mode: "offsite", enabled: true, everyMs: 60 }, { target: "off", enabled: false, everyMs: 60 }],
    });
    expect(rows).toEqual([
      { name: "work", kind: "git", lastOkAt: 5, bytes: 10, failed: true, error: "disk full", pushFailed: false, everyMs: 60, nextRunAt: 100 },
      { name: "db", kind: "offsite", failed: false, pushFailed: false, everyMs: 60 },
    ]);
  });

  it("names two backups apart when their folders share a name", () => {
    const target = (path: string) => ({ kind: "git", target: path, latest: { status: "ok" } });
    expect(n.normalizeBackups({ targets: [target("/mnt/a/backups"), target("/srv/b/backups"), target("/srv/c/other")] }).map((row) => row.name)).toEqual(["a/backups", "b/backups", "other"]);
  });

  it("trusts coreReady over the always-true ok", () => {
    expect(n.normalizeHealth({ ok: true, coreReady: false }).ok).toBe(false);
  });

  it("computes used share defensively", () => {
    expect(n.usedPercent(100, 25)).toBe(75);
    expect(n.usedPercent(0, 0)).toBeUndefined();
    expect(n.usedPercent(100, undefined)).toBeUndefined();
    expect(n.usedPercent(100, 150)).toBe(0);
  });
});
