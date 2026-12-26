import { FAST_READS, SLOW_READS } from "../../src/lib/gateway/server-service";
import { emptySnapshot, type DashboardSnapshot } from "../../src/lib/dashboard/snapshot";
import { buildPrivateSnapshot } from "../../src/lib/dashboard/public-private";
import { initialState, type DashboardState } from "../../src/lib/dashboard/store";
import { buildFleet } from "./fleet.mjs";

/** The sample fleet, normalized exactly as the server would. */
export function sampleSnapshot(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  const fleet = buildFleet();
  const rows = [...FAST_READS, ...SLOW_READS].map(({ method, field, normalize }) => [field, normalize(fleet[method])]);
  const now = new Date().toISOString();
  return {
    ...emptySnapshot(),
    connectionState: "connected",
    lastUpdatedAt: now,
    lastSuccessfulSnapshotAt: now,
    stale: false,
    availableMethods: Object.keys(fleet),
    ...Object.fromEntries(rows),
    ...overrides,
  };
}

/** Browser state after loading {@link sampleSnapshot}. */
export function sampleState(overrides: Partial<DashboardState> = {}): DashboardState {
  return { ...initialState(), ...buildPrivateSnapshot(sampleSnapshot(overrides)), ...overrides };
}
