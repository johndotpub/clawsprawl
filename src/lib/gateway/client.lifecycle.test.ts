/**
 * Socket-lifecycle regressions: reconnect chaining, stale socket events,
 * primary-retry swap, loopback guard timing, and disconnect during connect.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatewayClient } from "./client";

const HELLO = {
  type: "hello-ok",
  protocol: 4,
  server: { version: "test", connId: "c1" },
  features: { methods: ["status"], events: [] },
};

class MockWS {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWS[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onerror: ((e?: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  constructor(public url: string) {
    MockWS.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  /** Real sockets emit `close` asynchronously; tests fire it via fireClose. */
  close(): void {
    this.readyState = 3;
  }
  fireClose(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  fail(): void {
    this.onerror?.();
    this.fireClose();
  }
  msg(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  handshake(): void {
    this.readyState = 1;
    this.onopen?.();
    this.msg({ type: "event", event: "connect.challenge", payload: { nonce: "n", ts: 1 } });
    const req = this.sent.map((s) => JSON.parse(s)).find((r) => r.method === "connect");
    this.msg({ type: "res", id: req.id, ok: true, payload: HELLO });
  }
  /** Answer the connect request with a gateway error (e.g. UNAVAILABLE). */
  rejectHandshake(error: Record<string, unknown>): void {
    this.readyState = 1;
    this.onopen?.();
    this.msg({ type: "event", event: "connect.challenge", payload: { nonce: "n", ts: 1 } });
    const req = this.sent.map((s) => JSON.parse(s)).find((r) => r.method === "connect");
    this.msg({ type: "res", id: req.id, ok: false, error });
  }
  sentMethods(): string[] {
    return this.sent.map((s) => JSON.parse(s).method);
  }
}

const sockets = () => MockWS.instances;
const originalWebSocket = globalThis.WebSocket;

beforeEach(() => {
  vi.useFakeTimers();
  MockWS.instances = [];
  (globalThis as { WebSocket: unknown }).WebSocket = MockWS;
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  (globalThis as { WebSocket: unknown }).WebSocket = originalWebSocket;
  vi.restoreAllMocks();
});

const PRIMARY = "ws://localhost:18789/ws";
const FALLBACK = "ws://127.0.0.1:18789/ws";

/** Connect with the primary failing, so the client settles on the fallback. */
async function connectOnFallback(client: GatewayClient): Promise<MockWS> {
  const connected = client.connect();
  sockets()[0]!.onerror?.();
  await vi.advanceTimersByTimeAsync(0);
  sockets()[1]!.handshake();
  await connected;
  return sockets()[1]!;
}

describe("GatewayClient socket lifecycle", () => {
  it("keeps the reconnect backoff chain alive after a failed attempt", async () => {
    const client = new GatewayClient({ url: PRIMARY, reconnect: true, connectTimeoutMs: 50, minReconnectDelayMs: 100, maxReconnectDelayMs: 200 });
    const connected = client.connect();
    sockets()[0]!.handshake();
    await connected;

    sockets()[0]!.fireClose();
    await vi.advanceTimersByTimeAsync(110);
    expect(sockets()).toHaveLength(2);
    sockets()[1]!.fail();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(sockets().length).toBeGreaterThan(2);
  });

  it("ignores a late close from a timed-out primary once the fallback is live", async () => {
    const client = new GatewayClient({ url: PRIMARY, fallbackUrl: FALLBACK, reconnect: false, connectTimeoutMs: 5_000 });
    const fallback = await connectOnFallback(client);
    sockets()[0]!.fireClose();

    void client.call("status").catch(() => undefined);
    expect(client.connectionState).toBe("connected");
    expect(fallback.sentMethods()).toContain("status");
  });

  it("swaps to the primary on retry without leaking the fallback or duplicating events", async () => {
    const client = new GatewayClient({ url: PRIMARY, fallbackUrl: FALLBACK, reconnect: true, connectTimeoutMs: 5_000 });
    const fallback = await connectOnFallback(client);
    const events: string[] = [];
    client.onEvent((e) => events.push(e.event));

    await vi.advanceTimersByTimeAsync(60_000);
    const primary = sockets()[2]!;
    primary.handshake();
    await vi.advanceTimersByTimeAsync(0);

    expect(fallback.readyState).toBe(MockWS.CLOSED);
    fallback.msg({ type: "event", event: "tick" });
    primary.msg({ type: "event", event: "tick" });
    expect(events).toEqual(["tick"]);

    // On the primary now: the retry interval must not keep dialing.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sockets()).toHaveLength(3);
  });

  it("stays usable on the fallback when a primary retry fails", async () => {
    const client = new GatewayClient({ url: PRIMARY, fallbackUrl: FALLBACK, reconnect: true, connectTimeoutMs: 5_000 });
    const fallback = await connectOnFallback(client);
    await vi.advanceTimersByTimeAsync(60_000);
    sockets()[2]!.fail();
    await vi.advanceTimersByTimeAsync(0);

    expect(client.connectionState).toBe("connected");
    void client.call("status").catch(() => undefined);
    expect(fallback.sentMethods()).toContain("status");
  });

  it("rejects non-loopback URLs before dialing, including the fallback", async () => {
    const remote = new GatewayClient({ url: "ws://192.0.2.5:18789/ws", reconnect: false });
    await expect(remote.connect()).rejects.toThrow(/must be loopback/);
    expect(sockets()).toHaveLength(0);

    const remoteFallback = new GatewayClient({ url: PRIMARY, fallbackUrl: "ws://evil.example/ws", token: "SECRET", reconnect: false });
    const connected = remoteFallback.connect();
    sockets()[0]!.onerror?.();
    await expect(connected).rejects.toThrow(/must be loopback/);
    expect(sockets()).toHaveLength(1);
  });

  it("cancels an in-flight connect on disconnect()", async () => {
    const client = new GatewayClient({ url: PRIMARY, fallbackUrl: FALLBACK, reconnect: true, connectTimeoutMs: 100 });
    const connected = client.connect().catch((e: Error) => e);
    client.disconnect();
    sockets()[0]!.handshake();

    expect(await connected).toBeInstanceOf(Error);
    expect(client.connectionState).toBe("disconnected");
    expect(sockets()[0]!.readyState).toBe(MockWS.CLOSED);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sockets()).toHaveLength(1);
  });

  it("honors retryAfterMs from a retryable UNAVAILABLE as the backoff floor", async () => {
    const client = new GatewayClient({ url: PRIMARY, reconnect: true, connectTimeoutMs: 5_000, minReconnectDelayMs: 100, maxReconnectDelayMs: 30_000 });
    const connected = client.connect();
    sockets()[0]!.handshake();
    await connected;

    sockets()[0]!.fireClose();
    await vi.advanceTimersByTimeAsync(110);
    sockets()[1]!.rejectHandshake({ code: "UNAVAILABLE", message: "startup-sidecars", retryable: true, retryAfterMs: 5_000 });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(sockets()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(sockets()).toHaveLength(3);
  });

  it("ignores a late hello-ok from a primary attempt that already failed", async () => {
    const client = new GatewayClient({ url: PRIMARY, fallbackUrl: FALLBACK, reconnect: false, connectTimeoutMs: 5_000 });
    const connected = client.connect();
    const primary = sockets()[0]!;
    primary.readyState = 1;
    primary.onopen?.();
    primary.msg({ type: "event", event: "connect.challenge", payload: { nonce: "n", ts: 1 } });
    primary.onerror?.(); // attempt fails while its connect request is still pending
    await vi.advanceTimersByTimeAsync(0);
    const fallback = sockets()[1]!;
    fallback.handshake();
    await connected;

    // The failed primary's connect response arrives late.
    const req = primary.sent.map((s) => JSON.parse(s)).find((r) => r.method === "connect");
    primary.msg({ type: "res", id: req.id, ok: true, payload: HELLO });

    expect(fallback.readyState).not.toBe(MockWS.CLOSED);
    void client.call("status").catch(() => undefined);
    expect(fallback.sentMethods()).toContain("status");
  });
});

