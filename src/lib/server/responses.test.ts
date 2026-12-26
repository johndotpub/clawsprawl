import { describe, expect, it, vi } from "vitest";
import { MAX_STREAM_BYTES, sse, type SseSend } from "./responses";

describe("sse", () => {
  it("ends a stream after its byte limit, so a stalled client cannot fill memory", async () => {
    let send: SseSend = () => {};
    const unsubscribe = vi.fn();
    const response = sse((push) => {
      send = push;
      return unsubscribe;
    });
    send("event", "hello");
    expect(unsubscribe).not.toHaveBeenCalled();
    for (let i = 0; i < 1_000; i += 1) send("event", "x".repeat(64 * 1024));
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    const body = await response.text();
    expect(body).toMatch(/^retry: \d+\n\nevent: event\ndata: "hello"\n\n/);
    expect(body.length).toBeLessThan(MAX_STREAM_BYTES + 128 * 1024);
  });

  it("cleans up when the client leaves", async () => {
    const unsubscribe = vi.fn();
    await sse(() => unsubscribe).body!.cancel();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
