import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AttentionItem } from "../dashboard/attention";
import { emptySnapshot, type DashboardSnapshot } from "../dashboard/snapshot";
import { AlertTracker, buildAlert, startAlerts } from "./alerts";

const item = (subject: string, text = `${subject} failed`): AttentionItem => ({ tone: "error", area: "Job", key: `error/Job/${subject}`, text });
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
});

describe("buildAlert", () => {
  it("fits Discord, and cannot ping anyone", () => {
    const alert = buildAlert({ raised: Array.from({ length: 100 }, (_, i) => ({ ...item(`@everyone ${i}`), detail: "x\n".repeat(500) })), resolved: [item("b")] });
    expect(alert.content.length).toBeLessThanOrEqual(2000);
    expect(alert.allowed_mentions).toEqual({ parse: [] });
  });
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
    snapshot = { ...emptySnapshot(), cronJobs: [{ ...JOB, lastStatus: "error" }], scheduler: { enabled: false } };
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
    await vi.advanceTimersByTimeAsync(300_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("posts errors when they start and end, and leaves warnings out", async () => {
    start();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(send).toHaveBeenCalledTimes(1);
    expect(body(0).content).toBe("🔴 **Job:** nightly failed");
    snapshot = emptySnapshot();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(body(1)).toMatchObject({ content: "✅ Resolved **Job:** nightly failed", raised: [] });
  });

  it("includes warnings when asked", async () => {
    vi.stubEnv("CLAWSPRAWL_ALERT_LEVEL", "warn");
    start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(body(0).raised).toHaveLength(2);
  });

  it("retries a failed delivery, without logging the address", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    send.mockRejectedValueOnce(new Error(`cannot reach ${URL_}`)).mockResolvedValueOnce(new Response(null, { status: 500 }));
    start();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(send).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-path");
  });
});
