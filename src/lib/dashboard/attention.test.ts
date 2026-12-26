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
    [{ lanes: [{ lane: "cron", active: 0, queued: 1, draining: false, blockedBy: "main" }] }, "warn Queue: cron is blocked by main"],
    [{ updateAvailable: { currentVersion: "1", latestVersion: "2", channel: "stable" } }, "warn Update: OpenClaw 2 is available"],
    [{ reconnectCount: 2 }, "warn Connection: Reconnecting to the gateway (attempt 2)"],
  ])("reports %j", (overrides, expected) => {
    expect(quiet(overrides)).toEqual([expected]);
  });

  it("ignores disabled jobs", () => {
    expect(quiet({ cronJobs: [{ ...JOB, enabled: false, lastStatus: "error" }] })).toEqual([]);
  });
});
