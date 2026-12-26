import { describe, expect, it, vi } from "vitest";
import { sse, type SseSend } from "./responses";

describe("sse", () => {
  it("drops a client that stops reading, instead of buffering forever", async () => {
    let send: SseSend = () => {};
    const unsubscribe = vi.fn();
    const response = sse((push) => {
      send = push;
      return unsubscribe;
    });
    const chunk = "x".repeat(64 * 1024);
    for (let i = 0; i < 14; i += 1) send("event", chunk);
    expect(unsubscribe).not.toHaveBeenCalled();
    for (let i = 0; i < 1_000; i += 1) send("event", chunk);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect((await response.text()).length).toBeLessThan(1.2 * 1024 * 1024);
  });

  it("keeps a client that reads", async () => {
    let send: SseSend = () => {};
    const unsubscribe = vi.fn();
    const reader = sse((push) => {
      send = push;
      return unsubscribe;
    }).body!.getReader();
    for (let i = 0; i < 100; i += 1) {
      send("event", "x".repeat(64 * 1024));
      await reader.read();
    }
    expect(unsubscribe).not.toHaveBeenCalled();
    await reader.cancel();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
