import { describe, expect, it } from "vitest";
import { sampleSnapshot } from "../../../tests/support/snapshot";
import { buildAttention } from "./attention";
import { emptySnapshot, type DashboardSnapshot } from "./snapshot";

const quiet = (overrides: Partial<DashboardSnapshot>) => buildAttention({ ...emptySnapshot(), ...overrides }, 0).map(({ tone, area, text }) => `${tone} ${area}: ${text}`);

const JOB = { id: "j", name: "nightly", enabled: true, schedule: "every 1h", running: false, consecutiveErrors: 0, autoDisabled: false };
const NODE = { id: "n", name: "edge", connected: true, pendingApproval: false, updateRequired: false };
const SYSTEM = { host: "h", os: "linux", loopDegraded: false, loopReasons: [] };
const HEALTH = { ok: true, channels: [], pluginErrors: [], crashes: 0 };
const STATUS = { failedPlugins: [], degradedPlugins: [], degradedSecrets: [], modelRuntimeDegraded: false };

const BACKUP = { name: "work", kind: "git", failed: false, pushFailed: false };

describe("buildAttention", () => {
  it("is empty for a healthy fleet", () => {
    expect(quiet({ health: HEALTH, status: STATUS, system: SYSTEM, scheduler: { enabled: true }, cronJobs: [{ ...JOB, lastStatus: "ok" }] })).toEqual([]);
  });

  it("ranks errors before warnings on the sample fleet", () => {
    const items = buildAttention(sampleSnapshot());
    expect(items.map((item) => `${item.tone} ${item.area}`)).toEqual(["error Channel", "error Job", "warn Model auth", "warn Quota", "warn Node"]);
    expect(items[1].text).toBe("mail-digest failed 3 times in a row");
  });

  it.each<[Partial<DashboardSnapshot>, string]>([
    [{ connectionError: { code: "PAIRING_REQUIRED", hint: "approve" } }, "error Connection: PAIRING_REQUIRED"],
    [{ scopeHints: [{ method: "node.list", missingScopes: ["operator.read"] }] }, "warn Access: node.list needs operator.read"],
    [{ health: { ...HEALTH, ok: false } }, "error Gateway: Health check is failing"],
    [{ health: { ...HEALTH, crashes: 2 } }, "warn Gateway: Crashed 2 times recently"],
    [{ health: { ...HEALTH, pluginErrors: ["discord"] }, status: { ...STATUS, failedPlugins: ["discord"] } }, "error Plugin: discord failed to load"],
    [{ system: { ...SYSTEM, loopDegraded: true } }, "warn Gateway: Event loop is degraded"],
    [{ status: { ...STATUS, modelRuntimeDegraded: true } }, "warn Gateway: Model runtime is degraded"],
    [{ status: { ...STATUS, degradedPlugins: ["memory"] } }, "warn Plugin: memory is degraded"],
    [{ status: { ...STATUS, degradedSecrets: ["vault"] } }, "warn Secret: vault is degraded"],
    [{ channels: { accounts: {}, issues: [{ channel: "slack", message: "bad token" }] } }, "warn Channel: slack: bad token"],
    [{ cronJobs: [{ ...JOB, lastStatus: "ok", deliveryError: "no route" }] }, "warn Job: nightly ran but was not delivered"],
    [{ cronJobs: [{ ...JOB, enabled: false, autoDisabled: true }] }, "error Job: nightly was switched off after repeated failures"],
    [{ agents: [{ id: "main", degraded: true }] }, "warn Agent: main is degraded"],
    [{ mcpAuth: [{ server: "linear", state: "requires-authorization" }] }, "warn MCP: linear needs sign-in"],
    [{ scheduler: { enabled: false } }, "warn Job: Scheduler is disabled"],
    [{ modelAuth: [{ provider: "OpenAI", status: "expired" }] }, "error Model auth: OpenAI sign-in expired"],
    [{ modelAuth: [{ provider: "OpenAI", status: "missing" }] }, "warn Model auth: OpenAI has no credentials"],
    [{ modelAuth: [{ provider: "OpenAI", status: "expiring", expiresAt: 7_200_000 }] }, "warn Model auth: OpenAI sign-in expires in 2h"],
    [{ quotas: [{ provider: "X", windows: [{ label: "5h", usedPercent: 100 }] }] }, "error Quota: X 5h at 100%"],
    [{ quotas: [{ provider: "X", windows: [], error: "timeout" }] }, "warn Quota: X: timeout"],
    [{ system: { ...SYSTEM, diskTotal: 100, diskFree: 2 } }, "error Host: Disk is 98% full"],
    [{ system: { ...SYSTEM, memoryTotal: 100, memoryFree: 3 } }, "warn Host: Memory is 97% used"],
    [{ memory: { agentId: "a", provider: "p", embedding: "failed" } }, "warn Memory: Embedding provider is failing"],
    [{ nodes: [{ ...NODE, pendingApproval: true, updateRequired: true }] }, "warn Node: edge is waiting for approval"],
    [{ lanes: [{ lane: "cron", active: 0, queued: 1, draining: false, blockedBy: "main" }] }, "warn Queue: cron is full"],
    [{ backups: [{ ...BACKUP, failed: true }] }, "error Backup: work failed"],
    [{ backups: [{ ...BACKUP, pushFailed: true }] }, "warn Backup: work was not copied off the host"],
    [{ backups: [{ ...BACKUP, everyMs: 10, lastOkAt: -21 }] }, "warn Backup: work is overdue"],
    [{ updateAvailable: { currentVersion: "1", latestVersion: "2", channel: "stable" } }, "warn Update: OpenClaw 2 is available"],
    [{ lastSuccessfulSnapshotAt: "1970-01-01T00:00:00Z", connectionState: "reconnecting" }, "error Connection: Contact lost, reconnecting"],
    [{ lastSuccessfulSnapshotAt: "1970-01-01T00:00:00Z", connectionState: "connected" }, "error Connection: No fresh data"],
    [{ cronJobs: [{ ...JOB, lastStatus: "failed" }] }, "error Job: nightly failed"],
    [{ cronJobs: [{ ...JOB, lastStatus: "timeout" }] }, "error Job: nightly failed"],
  ])("reports %j", (overrides, expected) => {
    expect(quiet(overrides)).toEqual([expected]);
  });

  it("says how old the data is when contact is lost", () => {
    const lost = { ...sampleSnapshot(), lastSuccessfulSnapshotAt: "1970-01-01T00:00:00Z", connectionError: { code: "X", hint: "Do this." } };
    expect(buildAttention(lost, 120_000)[0]?.detail).toBe("Do this. Showing data from 2m ago.");
  });

  it("does not call a backup overdue before two intervals, or keep a schedule nobody set", () => {
    expect(quiet({ backups: [{ ...BACKUP, everyMs: 10, lastOkAt: -20 }, { ...BACKUP, lastOkAt: -1e9 }] })).toEqual([]);
  });

  it("tells problems apart by id, not by name or cause", () => {
    const keys = (overrides: Partial<DashboardSnapshot>) => buildAttention({ ...emptySnapshot(), ...overrides }).map((entry) => entry.key);
    expect(new Set(keys({ cronJobs: [{ ...JOB, lastStatus: "error" }, { ...JOB, id: "j2", lastStatus: "error" }] })).size).toBe(2);
    expect(new Set(keys({ channels: { accounts: {}, issues: [{ channel: "x", message: "a" }, { channel: "x", message: "b" }] } })).size).toBe(2);
    expect(keys({ connectionError: { code: "GATEWAY_UNAVAILABLE", hint: "" } })).toEqual(keys({ connectionError: { code: "PAIRING_REQUIRED", hint: "" } }));
    expect(keys({ system: { ...SYSTEM, diskTotal: 100, diskFree: 9 } })).toEqual(keys({ system: { ...SYSTEM, diskTotal: 100, diskFree: 1 } }));
  });

  it("keeps an item's key while its wording changes", () => {
    const keyOf = (consecutiveErrors: number) => buildAttention({ ...emptySnapshot(), cronJobs: [{ ...JOB, lastStatus: "error", consecutiveErrors }] })[0].key;
    expect(keyOf(2)).toBe(keyOf(3));
  });

  it("does not call a busy queue a problem", () => {
    expect(quiet({ lanes: [{ lane: "main", active: 1, queued: 0, max: 1, draining: false, blockedBy: "lane" }] })).toEqual([]);
  });

  it.each([
    [79.9, null], [80, "warn"], [99.9, "warn"], [100, "error"],
  ])("rates a quota at %s%% as %s", (usedPercent, tone) => {
    expect(buildAttention({ ...emptySnapshot(), quotas: [{ provider: "X", windows: [{ label: "5h", usedPercent }] }] })[0]?.tone ?? null).toBe(tone);
  });

  it.each([
    [11, null], [10, "warn"], [4, "warn"], [3, "error"],
  ])("rates %s%% free disk as %s", (diskFree, tone) => {
    expect(buildAttention({ ...emptySnapshot(), system: { ...SYSTEM, diskTotal: 100, diskFree } })[0]?.tone ?? null).toBe(tone);
  });

  it.each([[6, null], [5, "warn"]])("rates %s%% free memory as %s", (memoryFree, tone) => {
    expect(buildAttention({ ...emptySnapshot(), system: { ...SYSTEM, memoryTotal: 100, memoryFree } })[0]?.tone ?? null).toBe(tone);
  });

  it("ignores disabled jobs", () => {
    expect(quiet({ cronJobs: [{ ...JOB, enabled: false, lastStatus: "error" }] })).toEqual([]);
  });
});
