import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttentionItem } from "../dashboard/attention";
import { emptySnapshot, type DashboardSnapshot } from "../dashboard/snapshot";
import { SERVICE_CONFIG } from "../gateway/server-service";
import { AlertTracker, buildAlert, CHECK_INTERVAL_MS, isReadable, startAlerts } from "./alerts";

const item = (subject: string, text = `${subject} failed`): AttentionItem => ({ tone: "error", area: "Job", key: `Job/${subject}`, text });
const JOB = { id: "j", name: "nightly", enabled: true, schedule: "every 1h", running: false, consecutiveErrors: 1, autoDisabled: false };

describe("AlertTracker", () => {
  it("raises and resolves once two checks agree, and only once", () => {
    const tracker = new AlertTracker();
    const step = (...items: AttentionItem[]) => {
      const change = tracker.check(items);
      tracker.delivered(change);
      return [change.raised.length, change.resolved.length];
    };
    expect(step(item("a"))).toEqual([0, 0]);
    expect(step(item("a", "a failed 2 times"))).toEqual([1, 0]);
    expect(step(item("a", "a failed 3 times"))).toEqual([0, 0]);
    expect(step()).toEqual([0, 0]);
    expect(step(item("a"))).toEqual([0, 0]);
    expect(step()).toEqual([0, 0]);
    expect(step()).toEqual([0, 1]);
    expect(step()).toEqual([0, 0]);
  });

  it("raises a warning again when it becomes an error, and stays quiet when it eases", () => {
    const tracker = new AlertTracker();
    const step = (tone: AttentionItem["tone"]) => {
      const change = tracker.check([{ ...item("disk"), tone }]);
      tracker.delivered(change);
      return [change.raised.map((raised) => raised.tone), change.resolved.length];
    };
    expect(["warn", "warn", "error", "error", "warn", "warn", "error", "error"].map((tone) => step(tone as "warn"))).toEqual([
      [[], 0], [["warn"], 0], [[], 0], [["error"], 0], [[], 0], [[], 0], [[], 0], [["error"], 0],
    ]);
  });

  it("does not take a lost read for a recovery", () => {
    const connected = { ...emptySnapshot(), connectionState: "connected" as const, stale: false, availableMethods: ["cron.list"] };
    expect(isReadable(connected, item("a"))).toBe(true);
    expect(isReadable({ ...connected, scopeHints: [{ method: "cron.list", missingScopes: [] }] }, item("a"))).toBe(false);
    expect(isReadable({ ...connected, availableMethods: [] }, item("a"))).toBe(false);
    expect(isReadable({ ...connected, connectionState: "reconnecting" }, item("a"))).toBe(false);
    expect(isReadable({ ...connected, connectionState: "reconnecting" }, { ...item("a"), area: "Connection" })).toBe(true);
  });
});

describe("buildAlert", () => {
  it("fits Discord, and cannot ping anyone", () => {
    const alert = buildAlert({ raised: Array.from({ length: 100 }, (_, i) => ({ ...item(`@everyone ${i}`), detail: "x\n".repeat(500) })), resolved: [item("b")] });
    expect(alert.content.length).toBeLessThanOrEqual(2000);
    const shown = alert.content.match(/🔴/g)!.length;
    expect(alert.content).toMatch(new RegExp(`…and ${101 - shown} more, see the dashboard$`));
    expect(alert.allowed_mentions).toEqual({ parse: [] });
  });
});

describe("timing", () => {
  it("checks less often than the service refreshes", () => expect(CHECK_INTERVAL_MS).toBeGreaterThan(SERVICE_CONFIG.REFRESH_INTERVAL_MS + 10_000));
});

describe("startAlerts", () => {
  const URL_ = "https://hooks.example.com/secret-path";
  let snapshot: DashboardSnapshot;
  let stop = () => {};
  const send = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", send.mockReset().mockResolvedValue(new Response(null, { status: 204 })));
    vi.stubEnv("CLAWSPRAWL_ALERT_WEBHOOK_URL", URL_);
    snapshot = { ...emptySnapshot(), connectionState: "connected", stale: false, availableMethods: ["cron.list"], cronJobs: [{ ...JOB, lastStatus: "error" }], scheduler: { enabled: false } };
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const start = () => { stop = startAlerts({ getSnapshot: () => snapshot }); };
  const body = (call: number) => JSON.parse(send.mock.calls[call][1].body);

  it("does nothing without a webhook", async () => {
    vi.stubEnv("CLAWSPRAWL_ALERT_WEBHOOK_URL", "");
    start();
    await vi.advanceTimersByTimeAsync(5 * CHECK_INTERVAL_MS);
    expect(send).not.toHaveBeenCalled();
  });

  it("posts errors when they start and end, and leaves warnings out", async () => {
    start();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3 * CHECK_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expect(body(0).content).toBe("🔴 **Job:** nightly failed");
    snapshot = { ...snapshot, cronJobs: [], scheduler: null };
    await vi.advanceTimersByTimeAsync(3 * CHECK_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
    expect(body(1)).toMatchObject({ content: "✅ Resolved **Job:** nightly failed", raised: [] });
  });

  it("includes warnings when asked", async () => {
    vi.stubEnv("CLAWSPRAWL_ALERT_LEVEL", "warn");
    start();
    await vi.advanceTimersByTimeAsync(2 * CHECK_INTERVAL_MS);
    expect(body(0).raised).toHaveLength(2);
  });

  it("retries a failed delivery, without logging the address", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error(`cannot reach ${URL_}`)).mockResolvedValueOnce(new Response(null, { status: 500 }));
    start();
    await vi.advanceTimersByTimeAsync(4 * CHECK_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-path");
  });
});
