import { describe, expect, it, vi } from "vitest";
import { DashboardStore, type DashboardSnapshotPayload } from "./store";

describe("DashboardStore", () => {
  it("notifies on subscribe and update until unsubscribed", () => {
    const store = new DashboardStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.setConnectionState("connected");
    off();
    store.setConnectionState("error");
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().connectionState).toBe("error");
  });

  it("merges snapshots: absent keeps, null clears, unknown and events are ignored", () => {
    const store = new DashboardStore();
    store.applySnapshot({ agents: [{ id: "a", degraded: false }], serverVersion: "1" });
    store.applySnapshot({ models: [], agents: undefined, bogus: 1, events: ["x"] } as unknown as DashboardSnapshotPayload);
    expect(store.getSnapshot()).toMatchObject({ agents: [{ id: "a", degraded: false }], serverVersion: "1", events: [] });
    expect(store.getSnapshot()).not.toHaveProperty("bogus");
    store.applySnapshot({ agents: null } as unknown as DashboardSnapshotPayload);
    expect(store.getSnapshot().agents).toEqual([]);
  });

  it("keeps the newest events first, up to the limit", () => {
    const store = new DashboardStore(2);
    for (const event of ["a", "b", "c"]) store.pushEvent({ event, detail: "", seq: 1, receivedAt: 1 });
    expect(store.getSnapshot().events.map((e) => e.event)).toEqual(["c", "b"]);
    expect(store.getSnapshot().events[0].receivedAt).toBeTypeOf("number");
    store.pushEvent({ event: "d", detail: "", seq: 2, receivedAt: 5 });
    expect(store.getSnapshot().events[0].receivedAt).toBe(5);
  });

  it("only updates staleness when it changes", () => {
    const store = new DashboardStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setStale(false);
    store.setStale(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
