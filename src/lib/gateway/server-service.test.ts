import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startMockGateway, type MockGateway } from "../../../tests/support/mock-gateway.mjs";
import { describeConnectError, FAST_READS, GatewayServerService, initializeService, parseMaxProtocol, SERVICE_CONFIG } from "./server-service";

let gateway: MockGateway | undefined;
let service: GatewayServerService | undefined;

async function connect(overrides: Record<string, unknown> = {}): Promise<GatewayServerService> {
  gateway = await startMockGateway({ overrides });
  vi.stubEnv("OPENCLAW_GATEWAY_WS_URL", gateway.url);
  vi.stubEnv("OPENCLAW_GATEWAY_TOKEN", "test");
  service = new GatewayServerService();
  await service.initialize();
  return service;
}

const eventually = (check: () => void, timeout = 6_000) => vi.waitFor(check, { timeout, interval: 25 });

const setRefreshGap = (ms: number) => Object.assign(SERVICE_CONFIG, { EVENT_REFRESH_GAP_MS: ms });

beforeEach(() => {
  // The spacing has its own test; the others need not wait for it.
  setRefreshGap(0);
});

afterEach(async () => {
  service?.destroy();
  await gateway?.close();
  service = gateway = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GatewayServerService against a live socket", () => {
  it("loads both tiers into the snapshot", async () => {
    const s = await connect();
    expect(s.getSnapshot()).toMatchObject({ connectionState: "connected", stale: false, serverVersion: "2026.12.21" });
    expect(s.getSnapshot().sessions).toHaveLength(7);
    await eventually(() => expect(s.getSnapshot().models).toHaveLength(4));
    expect(s.getSnapshot().scopeHints).toEqual([]);
  });

  it("asks the gateway for everything the panels need", async () => {
    const s = await connect();
    await eventually(() => expect(s.getSnapshot().usage).not.toBeNull());
    const params = (method: string) => gateway!.calls.find((call) => call.method === method)?.params;
    expect(params("connect")).toMatchObject({ client: { id: "gateway-client", mode: "backend" }, scopes: ["operator.read"], caps: expect.arrayContaining(["session-scoped-events"]) });
    expect(params("usage.cost")).toMatchObject({ agentScope: "all" });
    expect(params("sessions.usage")).toMatchObject({ agentScope: "all" });
    expect(params("sessions.list")).toMatchObject({ limit: 500 });
    expect(params("cron.runs")).toMatchObject({ scope: "all", limit: 200 });
    expect(params("systems.history")).toEqual({ windowMs: 21_600_000 });
    expect(params("cron.list")).toMatchObject({ includeDisabled: true });
  });

  it("does not let a slow inventory hold up the first snapshot", async () => {
    const s = await connect({ "doctor.memory.status": { hang: true } });
    expect(s.getSnapshot().agents).toHaveLength(4);
  });

  it("buffers, numbers and forwards events, and isolates listener failures", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const startedAt = Date.now();
    const s = await connect();
    const seen: string[] = [];
    s.onEvent(() => { throw new Error("boom"); });
    const off = s.onEvent((event) => seen.push(event.event));
    gateway!.emit({ event: "cron", payload: {} });
    await eventually(() => expect(seen).toContain("cron"));
    off();
    const buffered = s.recentEvents();
    expect(buffered.at(-1)?.event).toBe("cron");
    // Browsers drop numbers they have seen, so a restarted server must not start low.
    const numbers = buffered.map((event) => event.seq!);
    expect(numbers[0]).toBeGreaterThan(startedAt);
    expect(numbers).toEqual(numbers.map((_, index) => numbers[0]! + index));
  });

  it("stays stale when only the slow inventories answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const refuse = { refuse: { code: "UNAVAILABLE", message: "busy" } };
    const s = await connect(Object.fromEntries(FAST_READS.map(({ method }) => [method, refuse])));
    await eventually(() => expect(s.getSnapshot().models).toHaveLength(4));
    expect(s.getSnapshot()).toMatchObject({ connectionState: "connected", stale: true, lastSuccessfulSnapshotAt: null });
  });

  it("applies restart, update and activity events immediately", async () => {
    const s = await connect();
    gateway!.emit({ event: "shutdown", payload: { reason: "update", restartExpectedMs: 9000 } });
    await eventually(() => expect(s.getSnapshot().shutdown).toEqual({ reason: "update", restartExpectedMs: 9000 }));
    // Let the refresh those events caused pass, so only the tick can notify.
    await new Promise((resolve) => setTimeout(resolve, SERVICE_CONFIG.EVENT_DEBOUNCE_MS + 400));
    const updated = vi.fn();
    s.onSnapshotUpdated(updated);
    gateway!.emit({ event: "tick" });
    await eventually(() => expect(s.getSnapshot().shutdown).toBeNull());
    expect(updated).toHaveBeenCalledTimes(1);
    gateway!.emit({ event: "update.available", payload: { updateAvailable: { currentVersion: "1", latestVersion: "2", channel: "stable" } } });
    await eventually(() => expect(s.getSnapshot().updateAvailable?.latestVersion).toBe("2"));
    gateway!.emit({ event: "update.available", payload: { updateAvailable: null } });
    await eventually(() => expect(s.getSnapshot().updateAvailable).toBeNull());
    gateway!.emit({ event: "sessions.changed", payload: { session: { key: "agent:main:main", hasActiveRun: true } } });
    await eventually(() => expect(s.getSnapshot().sessions.find((row) => row.key === "agent:main:main")?.running).toBe(true));
  });

  it("refreshes on events, but not on streaming chatter", async () => {
    const s = await connect();
    const updated = vi.fn();
    s.onSnapshotUpdated(updated);
    // The handshake's sample events and the slow tier settle first.
    const settle = () => new Promise((resolve) => setTimeout(resolve, SERVICE_CONFIG.EVENT_DEBOUNCE_MS + 400));
    await settle();
    updated.mockClear();
    gateway!.emit({ event: "chat", payload: { deltaText: "h" } });
    gateway!.emit({ event: "tick" });
    await settle();
    expect(updated).not.toHaveBeenCalled();
    gateway!.emit({ event: "cron", payload: {} });
    gateway!.emit({ event: "cron", payload: {} });
    await eventually(() => expect(updated).toHaveBeenCalledTimes(1));
    // The gateway sends this only when its health changed, e.g. a channel went down.
    gateway!.emit({ event: "health", payload: {} });
    await eventually(() => expect(updated).toHaveBeenCalledTimes(2));
  }, 10_000);

  it("spaces refreshes out while events keep coming, and skips them with no page open", async () => {
    setRefreshGap(3_000);
    const s = await connect();
    const reads = () => gateway!.calls.filter((call) => call.method === "agents.list").length;
    const stream = setInterval(() => gateway!.emit({ event: "cron", payload: {} }), 50);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      expect(reads()).toBe(1);
      const off = s.onSnapshotUpdated(() => {});
      await eventually(() => expect(reads()).toBe(2));
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      expect(reads()).toBe(2);
      await eventually(() => expect(reads()).toBe(3));
      off();
    } finally {
      clearInterval(stream);
    }
  }, 15_000);

  it("explains a refused scope and survives a failing method", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await connect({
      "node.list": { refuse: { code: "FORBIDDEN", message: "missing scope", details: { code: "MISSING_SCOPE", missingScopes: ["operator.read"], requiredScopes: ["operator.read"] } } },
      "cron.list": { refuse: { code: "INVALID_REQUEST", message: "nope" } },
    });
    expect(s.getSnapshot().scopeHints).toEqual([{ method: "node.list", missingScopes: ["operator.read"] }]);
    expect(s.getSnapshot()).toMatchObject({ cronJobs: [], nodes: [], stale: false });
    expect(warn.mock.calls.flat().join(" ")).toContain("cron.list failed");
  });

  it("goes stale when the gateway drops, then recovers by itself", async () => {
    const s = await connect();
    const updated = vi.fn();
    s.onSnapshotUpdated(updated);
    gateway!.drop();
    await eventually(() => expect(s.getSnapshot().stale).toBe(true));
    expect(updated).toHaveBeenCalled();
    await eventually(() => expect(s.getSnapshot()).toMatchObject({ connectionState: "connected", stale: false, reconnectCount: 0 }));
  }, 10_000);

  it("stays stale when the gateway drops halfway through a refresh", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    void connect({ "cron.list": { hang: true } }); // keeps the refresh open
    await eventually(() => expect(service?.getSnapshot().agents).toHaveLength(4));
    gateway!.drop();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(service!.getSnapshot()).toMatchObject({ stale: true, lastSuccessfulSnapshotAt: null });
  });

  it("drops rows it is no longer allowed to read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const overrides: Record<string, unknown> = {};
    const s = await connect(overrides);
    s.onSnapshotUpdated(() => {});
    expect(s.getSnapshot().nodes).not.toEqual([]);
    overrides["node.list"] = { refuse: { code: "FORBIDDEN", message: "missing scope", details: { code: "MISSING_SCOPE", requiredScopes: ["operator.read"] } } };
    gateway!.emit({ event: "cron", payload: {} });
    await eventually(() => expect(s.getSnapshot().scopeHints).toHaveLength(1));
    expect(s.getSnapshot().nodes).toEqual([]);
  });

  it("says why it cannot reconnect, and recovers once that is fixed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const overrides: Record<string, unknown> = {};
    const s = await connect(overrides);
    overrides.connect = { code: "NOT_PAIRED", message: "pairing required", details: { code: "PAIRING_REQUIRED", requestId: "req-2" } };
    gateway!.drop();
    await eventually(() => expect(s.getSnapshot().connectionError?.hint).toContain("openclaw devices approve req-2"));
    overrides.connect = undefined;
    await eventually(() => expect(s.getSnapshot()).toMatchObject({ connectionState: "connected", connectionError: null, stale: false }));
    expect(warn.mock.calls.filter(([line]) => String(line).includes("connect failed"))).toHaveLength(1);
  }, 15_000);

  it("drops rows the gateway can no longer serve after a reconnect", async () => {
    const overrides: Record<string, unknown> = {};
    const s = await connect(overrides);
    expect(s.getSnapshot().nodes).not.toEqual([]);
    overrides["node.list"] = undefined; // reconnects as a gateway without this method
    gateway!.drop();
    await eventually(() => expect(s.getSnapshot()).toMatchObject({ stale: false, nodes: [] }));
    expect(s.getSnapshot().agents).toHaveLength(4);
  }, 10_000);

  it("reports how to approve an unpaired device, and shares one attempt", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await connect({ connect: { code: "NOT_PAIRED", message: "pairing required", details: { code: "PAIRING_REQUIRED", requestId: "req-1" } } });
    expect(s.getSnapshot()).toMatchObject({ connectionState: "error", lastSuccessfulSnapshotAt: null });
    expect(s.getSnapshot().connectionError?.hint).toContain("openclaw devices approve req-1");
  });

  it("does not dial the gateway again for every request", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = await connect({ connect: { code: "NOT_PAIRED", message: "pairing required", details: { code: "PAIRING_REQUIRED" } } });
    await Promise.all(Array.from({ length: 50 }, () => s.initialize()));
    expect(gateway!.calls.filter((call) => call.method === "connect")).toHaveLength(1);
  });

  it("answers requests while the gateway hangs", async () => {
    gateway = await startMockGateway({ overrides: { connect: { hang: true } } });
    vi.stubEnv("OPENCLAW_GATEWAY_WS_URL", gateway.url);
    const startedAt = Date.now();
    service = await initializeService();
    expect(Date.now() - startedAt).toBeLessThan(SERVICE_CONFIG.FIRST_REQUEST_WAIT_MS + 500);
    expect(service.getSnapshot().lastSuccessfulSnapshotAt).toBeNull();
  });

  it("survives a hello with a malformed method list", async () => {
    gateway = undefined;
    const s = await connect({ methods: "nope" });
    expect(s.getSnapshot()).toMatchObject({ connectionState: "connected", availableMethods: [] });
  });

  it("hands out copies", async () => {
    const s = await connect();
    s.getSnapshot().agents.length = 0;
    expect(s.getSnapshot().agents).toHaveLength(4);
  });
});

describe("configuration helpers", () => {
  it("accepts only usable protocol versions", () => {
    expect(["5", "4", "3", "x", "", undefined].map(parseMaxProtocol)).toEqual([5, 4, undefined, undefined, undefined, undefined]);
  });

  it("falls back to the gateway's own message", () => {
    expect(describeConnectError(new Error("weird"))).toEqual({ code: "CONNECT_FAILED", hint: "weird" });
    expect(describeConnectError(null)).toEqual({ code: "CONNECT_FAILED", hint: "The gateway refused the connection." });
    expect(describeConnectError({ code: "GATEWAY_UNAVAILABLE", message: "ECONNREFUSED" }).hint).toContain("OPENCLAW_GATEWAY_WS_URL");
  });
});
