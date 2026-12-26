/** Browser-side state: the latest server snapshot plus the live event feed. */
import type { ConnectionState, EventFrame } from "../gateway/types";
import { emptySnapshot, type DashboardSnapshot } from "./snapshot";
import type { FleetSummary } from "./summary";

export interface DashboardState extends DashboardSnapshot {
  /** Aggregate fleet view (both views; the only gateway data public gets). */
  summary: FleetSummary | null;
  /** Newest first. Operator view only. */
  events: EventFrame[];
}

/** Public and private snapshots are both partial views of the state. */
export type DashboardSnapshotPayload = Partial<Omit<DashboardState, "events">>;

type StateListener = (state: DashboardState) => void;

/** Initial state: `stale` is false so the page opens as "waiting", not "stale". */
export function initialState(): DashboardState {
  return { ...emptySnapshot(), stale: false, summary: null, events: [] };
}

export class DashboardStore {
  private state = initialState();
  private listeners = new Set<StateListener>();

  constructor(private readonly maxEvents = 200) {}

  /** Subscribe to state changes. Returns an unsubscribe function. */
  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): DashboardState {
    return this.state;
  }

  /** Apply a server snapshot. Absent fields keep their value; `null` lists clear. */
  applySnapshot(payload: DashboardSnapshotPayload): void {
    const defaults = initialState() as unknown as Record<string, unknown>;
    const patch = Object.fromEntries(
      Object.entries(payload)
        .filter(([key, value]) => key in defaults && key !== "events" && value !== undefined)
        .map(([key, value]) => [key, value ?? defaults[key]]),
    );
    this.update(patch);
  }

  setConnectionState(connectionState: ConnectionState): void {
    this.update({ connectionState });
  }

  setStale(stale: boolean): void {
    if (this.state.stale !== stale) this.update({ stale });
  }

  /** Add an event to the front of the feed, stamped with its receive time. */
  pushEvent(event: EventFrame): void {
    const stamped = { ...event, receivedAt: event.receivedAt ?? Date.now() };
    this.update({ events: [stamped, ...this.state.events].slice(0, this.maxEvents) });
  }

  private update(patch: Partial<DashboardState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }
}
