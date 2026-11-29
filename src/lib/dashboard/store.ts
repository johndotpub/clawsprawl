import type {
  AgentSummary,
  AuditTimelineEntry,
  ChannelsStatusResponse,
  ConfigResponse,
  ConfigSchemaEntry,
  ConnectionState,
  CronJobSummary,
  CronRunEntry,
  CronSchedulerStatus,
  EventFrame,
  FileStatusEntry,
  GatewayStatus,
  HealthResponse,
  MemoryStatusResponse,
  ModelInfo,
  NodeFleetEntry,
  PresenceEntry,
  ProgressCard,
  SessionDetailEntry,
  SessionSummary,
  SkillsStatusResponse,
  SkillProposalEntry,
  StabilityEntry,
  TaskLedgerEntry,
  ToolsCatalogResponse,
  UsageCostResponse,
  UsageStatusResponse,
  UsageTimeseriesEntry,
} from "../gateway/types";
import type { ScopeHint } from "../gateway/server-service";

/** Complete state snapshot for the dashboard UI. */
export interface DashboardState {
  connectionState: ConnectionState;
  lastUpdatedAt: string | null;
  lastSuccessfulSnapshotAt: string | null;
  stale: boolean;
  reconnectCount: number;
  errorCount: number;
  status: GatewayStatus | null;
  health: HealthResponse | null;
  presence: PresenceEntry[];
  agents: AgentSummary[];
  sessions: SessionSummary[];
  cronJobs: CronJobSummary[];
  cronRuns: CronRunEntry[];
  models: ModelInfo[];
  events: EventFrame[];
  /** Token usage totals and daily breakdown from `usage.cost`. */
  usageCost: UsageCostResponse | null;
  /** Provider quota/remaining summary from `usage.status`. */
  usageStatus: UsageStatusResponse | null;
  /** Tool catalog (groups + tools) from `tools.catalog`. */
  toolsCatalog: ToolsCatalogResponse | null;
  /** Installed skills inventory from `skills.status`. */
  skillsStatus: SkillsStatusResponse | null;
  /** Rich channel status with accounts from `channels.status`. */
  channelsStatus: ChannelsStatusResponse | null;
  /** Cron scheduler status (enabled, job count, next wake) from `cron.status`. */
  cronScheduler: CronSchedulerStatus | null;
  /** Memory/dreaming subsystem health from `doctor.memory.status`. */
  memoryStatus: MemoryStatusResponse | null;
  /** Running gateway configuration from `config.get` RPC. */
  configData: ConfigResponse | null;
  /** Modified files list from `agents.files.list` RPC. */
  fileStatus: FileStatusEntry[] | null;
  /** Session detail entries derived from `sessions.list` RPC data. */
  sessionDetails: SessionDetailEntry[] | null;
  /** Update-available notification from `update.available` event or hello-ok snapshot. */
  updateAvailable: {
    currentVersion: string;
    latestVersion: string;
    channel: string;
  } | null;
  /** Shutdown notification from `shutdown` event. */
  shutdown: { reason: string; restartExpectedMs?: number } | null;
  /** Client-capability registry the gateway advertised (empty on older gateways). */
  gatewayCapabilities: string[];
  /** Per-method "requires scope X" hints from structured FORBIDDEN/MISSING_SCOPE errors. */
  scopeHints: ScopeHint[];
  /** Per-session agent progress cards from `progressCard.get`, keyed by sessionKey (private view only). */
  progressCards: Record<string, ProgressCard>;
  /** Session keys with an active agent run — `activeRunIds` snapshot/delta events. */
  activeRunIds: string[];
  /** Task ledger rows from `tasks.list` (private view). */
  taskLedger: TaskLedgerEntry[] | null;
  /** Usage timeseries buckets from `sessions.usage.timeseries` (private view). */
  usageTimeseries: UsageTimeseriesEntry[] | null;
  /** Node fleet rows from `node.list` (private view). */
  nodeFleet: NodeFleetEntry[] | null;
  /** Gateway stability feed from `diagnostics.stability` (private view). */
  stability: StabilityEntry[] | null;
  /** Audit timeline rows from `audit.activity.list` (private view). */
  auditTimeline: AuditTimelineEntry[] | null;
  /** Config schema map from `config.schema` (private view). */
  configSchema: Record<string, ConfigSchemaEntry> | null;
  /** Skill proposal queue from `skills.proposals.list` (private view). */
  skillProposals: SkillProposalEntry[] | null;
}

/** Snapshot payload shape returned by dashboard snapshot API routes. */
export interface DashboardSnapshotPayload {
  connectionState?: ConnectionState;
  lastSuccessfulSnapshotAt?: string | null;
  stale?: boolean;
  reconnectCount?: number;
  errorCount?: number;
  status?: GatewayStatus | null;
  health?: HealthResponse | null;
  presence?: PresenceEntry[];
  agents?: AgentSummary[];
  sessions?: SessionSummary[];
  cronJobs?: CronJobSummary[];
  cronRuns?: CronRunEntry[];
  models?: ModelInfo[];
  usageCost?: UsageCostResponse | null;
  usageStatus?: UsageStatusResponse | null;
  toolsCatalog?: ToolsCatalogResponse | null;
  skillsStatus?: SkillsStatusResponse | null;
  channelsStatus?: ChannelsStatusResponse | null;
  cronScheduler?: CronSchedulerStatus | null;
  memoryStatus?: MemoryStatusResponse | null;
  configData?: ConfigResponse | null;
  fileStatus?: FileStatusEntry[] | null;
  sessionDetails?: SessionDetailEntry[] | null;
  updateAvailable?: {
    currentVersion: string;
    latestVersion: string;
    channel: string;
  } | null;
  shutdown?: { reason: string; restartExpectedMs?: number } | null;
  /** Client-capability registry the gateway advertised (empty on older gateways). */
  gatewayCapabilities?: string[];
  /** Per-method "requires scope X" hints from structured FORBIDDEN/MISSING_SCOPE errors. */
  scopeHints?: ScopeHint[];
  /** Per-session agent progress cards from `progressCard.get`, keyed by sessionKey (private view only). */
  progressCards?: Record<string, ProgressCard>;
  /** Session keys with an active agent run — `activeRunIds` snapshot/delta events. */
  activeRunIds?: string[];
  /** Task ledger rows from `tasks.list` (private view). */
  taskLedger?: TaskLedgerEntry[] | null;
  /** Usage timeseries buckets from `sessions.usage.timeseries` (private view). */
  usageTimeseries?: UsageTimeseriesEntry[] | null;
  /** Node fleet rows from `node.list` (private view). */
  nodeFleet?: NodeFleetEntry[] | null;
  /** Gateway stability feed from `diagnostics.stability` (private view). */
  stability?: StabilityEntry[] | null;
  /** Audit timeline rows from `audit.activity.list` (private view). */
  auditTimeline?: AuditTimelineEntry[] | null;
  /** Config schema map from `config.schema` (private view). */
  configSchema?: Record<string, ConfigSchemaEntry> | null;
  /** Skill proposal queue from `skills.proposals.list` (private view). */
  skillProposals?: SkillProposalEntry[] | null;
}

type StateListener = (state: DashboardState) => void;

const DEFAULT_STATE: DashboardState = {
  connectionState: "idle",
  lastUpdatedAt: null,
  lastSuccessfulSnapshotAt: null,
  stale: false,
  reconnectCount: 0,
  errorCount: 0,
  status: null,
  health: null,
  presence: [],
  agents: [],
  sessions: [],
  cronJobs: [],
  cronRuns: [],
  models: [],
  events: [],
  usageCost: null,
  usageStatus: null,
  toolsCatalog: null,
  skillsStatus: null,
  channelsStatus: null,
  cronScheduler: null,
  memoryStatus: null,
  configData: null,
  fileStatus: null,
  sessionDetails: null,
  updateAvailable: null,
  shutdown: null,
  gatewayCapabilities: [],
  scopeHints: [],
  progressCards: {},
  activeRunIds: [],
  taskLedger: null,
  usageTimeseries: null,
  nodeFleet: null,
  stability: null,
  auditTimeline: null,
  configSchema: null,
  skillProposals: null,
};

/** Maximum events retained in the ring buffer (default 200). */
const DEFAULT_MAX_EVENTS = 200;

/** Maximum daily entries retained in `usageCost.daily`. Exported for tests. */
export const MAX_DAILY_COST_ENTRIES = 365;

/** Default event-ring capacity. Exported for tests. */
export { DEFAULT_MAX_EVENTS };

/**
 * Reactive state store for the ClawSprawl dashboard.
 *
 * Holds the complete {@link DashboardState} snapshot and notifies subscribers
 * on every update. All panel data flows through setter methods that merge a
 * partial patch and bump `lastUpdatedAt`.
 */
export class DashboardStore {
  private state: DashboardState = { ...DEFAULT_STATE };
  private listeners = new Set<StateListener>();
  private maxEvents: number;
  private lastNotifiedAt = 0;
  private eventBuffer: EventFrame[] = [];
  private eventHead = 0;
  private eventCount = 0;

  /** Minimum interval between `lastUpdatedAt` timestamp bumps (ms). */
  private static readonly UPDATE_DEBOUNCE_MS = 1_000;

  constructor(maxEvents = DEFAULT_MAX_EVENTS) {
    this.maxEvents = maxEvents;
  }

  /** Subscribe to state changes. Returns an unsubscribe function. */
  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  /** Return the current immutable state snapshot. */
  getSnapshot(): DashboardState {
    return { ...this.state, events: this.getOrderedEvents() };
  }

  /** Update the WebSocket connection state, incrementing counters as needed. */
  setConnectionState(connectionState: ConnectionState): void {
    if (connectionState === "reconnecting") {
      this.update({
        connectionState,
        reconnectCount: this.state.reconnectCount + 1,
      });
      return;
    }
    if (connectionState === "error" || connectionState === "disconnected") {
      this.update({ connectionState, errorCount: this.state.errorCount + 1 });
      return;
    }
    this.update({ connectionState });
  }

  /** Record a successful data snapshot, clearing the stale flag. */
  markSnapshotSuccess(timestamp = new Date().toISOString()): void {
    this.update({ lastSuccessfulSnapshotAt: timestamp, stale: false });
  }

  /** Toggle the stale flag (skips update if already at the target value). */
  setStale(stale: boolean): void {
    if (this.state.stale === stale) {
      return;
    }
    this.update({ stale });
  }

  /** Update gateway status from `status` RPC. */
  setStatus(status: GatewayStatus): void {
    this.update({ status });
  }

  /** Update agent list from `agents.list` RPC. */
  setAgents(agents: AgentSummary[]): void {
    this.update({ agents });
  }

  /** Update session list from `sessions.list` RPC. */
  setSessions(sessions: SessionSummary[]): void {
    this.update({ sessions });
  }

  /** Update cron job list from `cron.list` RPC. */
  setCronJobs(cronJobs: CronJobSummary[]): void {
    this.update({ cronJobs });
  }

  /** Update cron run history from `cron.runs` RPC. */
  setCronRuns(cronRuns: CronRunEntry[]): void {
    this.update({ cronRuns });
  }

  /** Update model list from `models.list` RPC. */
  setModels(models: ModelInfo[]): void {
    this.update({ models });
  }

  /** Update health response from `health` RPC. */
  setHealth(health: HealthResponse): void {
    this.update({ health });
  }

  /** Update presence entries from gateway snapshot or `system-presence`. */
  setPresence(presence: PresenceEntry[]): void {
    this.update({ presence });
  }

  /** Update token usage data from `usage.cost`. */
  setUsageCost(usageCost: UsageCostResponse): void {
    if (usageCost.daily && usageCost.daily.length > MAX_DAILY_COST_ENTRIES) {
      usageCost = {
        ...usageCost,
        daily: usageCost.daily.slice(-MAX_DAILY_COST_ENTRIES),
      };
    }
    this.update({ usageCost });
  }

  /** Update provider quota summary from `usage.status`. */
  setUsageStatus(usageStatus: UsageStatusResponse): void {
    this.update({ usageStatus });
  }

  /** Update tool catalog from `tools.catalog`. */
  setToolsCatalog(toolsCatalog: ToolsCatalogResponse): void {
    this.update({ toolsCatalog });
  }

  /** Update skills inventory from `skills.status`. */
  setSkillsStatus(skillsStatus: SkillsStatusResponse): void {
    this.update({ skillsStatus });
  }

  /** Update channels status from `channels.status`. */
  setChannelsStatus(channelsStatus: ChannelsStatusResponse): void {
    this.update({ channelsStatus });
  }

  /** Update cron scheduler status from `cron.status`. */
  setCronScheduler(cronScheduler: CronSchedulerStatus): void {
    this.update({ cronScheduler });
  }

  /** Update memory/dreaming health from `doctor.memory.status`. */
  setMemoryStatus(memoryStatus: MemoryStatusResponse): void {
    this.update({ memoryStatus });
  }

  /** Update running configuration from `config.get`. */
  setConfigData(configData: ConfigResponse): void {
    this.update({ configData });
  }

  /** Update modified files list from `agents.files.list`. */
  setFileStatus(fileStatus: FileStatusEntry[]): void {
    this.update({ fileStatus });
  }

  /** Update session detail entries derived from `sessions.list`. */
  setSessionDetails(sessionDetails: SessionDetailEntry[]): void {
    this.update({ sessionDetails });
  }

  /** Set update-available notification from `update.available` event. */
  setUpdateAvailable(
    updateAvailable: {
      currentVersion: string;
      latestVersion: string;
      channel: string;
    } | null,
  ): void {
    this.update({ updateAvailable });
  }

  /** Set shutdown notification from `shutdown` event. */
  setShutdown(
    shutdown: { reason: string; restartExpectedMs?: number } | null,
  ): void {
    this.update({ shutdown });
  }

  /** Push a single event to the front of the ring buffer. */
  pushEvent(event: EventFrame): void {
    this.insertEvent(event);
    this.update({ events: this.getOrderedEvents() });
  }

  /** Ring-buffer insert shared by pushEvent/pushEvents; stamps receive time. */
  private insertEvent(event: EventFrame): void {
    const stamped = { ...event, receivedAt: event.receivedAt ?? Date.now() };
    if (this.eventCount < this.maxEvents) {
      this.eventBuffer.push(stamped);
      this.eventCount += 1;
    } else {
      this.eventBuffer[this.eventHead] = stamped;
      this.eventHead = (this.eventHead + 1) % this.maxEvents;
    }
  }

  /** Push multiple events to the front of the ring buffer (no-op for empty array). */
  pushEvents(events: EventFrame[]): void {
    if (events.length === 0) {
      return;
    }
    for (let i = events.length - 1; i >= 0; i--) {
      this.insertEvent(events[i]);
    }
    this.update({ events: this.getOrderedEvents() });
  }

  private getOrderedEvents(): EventFrame[] {
    if (this.eventCount === 0) return [];
    if (this.eventCount < this.maxEvents) {
      return [...this.eventBuffer].reverse();
    }
    const result: EventFrame[] = new Array(this.maxEvents);
    for (let i = 0; i < this.maxEvents; i++) {
      result[i] =
        this.eventBuffer[
          (this.eventHead + this.maxEvents - 1 - i + this.maxEvents) %
            this.maxEvents
        ];
    }
    return result;
  }

  /**
   * Apply a full server snapshot in a single state update.
   *
   * This avoids per-field setter churn in the browser bootstrap path and allows
   * explicit null-clears for optional sections (`configData`, `fileStatus`, etc.).
   */
  applySnapshot(snapshot: DashboardSnapshotPayload): void {
    const patch: Partial<DashboardState> = {};

    if (snapshot.connectionState !== undefined)
      patch.connectionState = snapshot.connectionState;
    if (snapshot.lastSuccessfulSnapshotAt !== undefined)
      patch.lastSuccessfulSnapshotAt = snapshot.lastSuccessfulSnapshotAt;
    if (snapshot.stale !== undefined) patch.stale = snapshot.stale;
    if (snapshot.reconnectCount !== undefined)
      patch.reconnectCount = snapshot.reconnectCount ?? 0;
    if (snapshot.errorCount !== undefined)
      patch.errorCount = snapshot.errorCount ?? 0;
    if (snapshot.status !== undefined) patch.status = snapshot.status;
    if (snapshot.health !== undefined) patch.health = snapshot.health;
    // `undefined` = field absent (keep current). `null` = cleared: arrays fall
    // back to [] because renderers iterate them (public snapshots send null).
    if (snapshot.presence !== undefined) patch.presence = snapshot.presence ?? [];
    if (snapshot.agents !== undefined) patch.agents = snapshot.agents ?? [];
    if (snapshot.sessions !== undefined) patch.sessions = snapshot.sessions ?? [];
    if (snapshot.cronJobs !== undefined) patch.cronJobs = snapshot.cronJobs ?? [];
    if (snapshot.cronRuns !== undefined) patch.cronRuns = snapshot.cronRuns ?? [];
    if (snapshot.models !== undefined) patch.models = snapshot.models ?? [];
    if (snapshot.usageCost !== undefined)
      patch.usageCost =
        snapshot.usageCost &&
        snapshot.usageCost.daily &&
        snapshot.usageCost.daily.length > MAX_DAILY_COST_ENTRIES
          ? {
              ...snapshot.usageCost,
              daily: snapshot.usageCost.daily.slice(-MAX_DAILY_COST_ENTRIES),
            }
          : snapshot.usageCost;
    if (snapshot.usageStatus !== undefined)
      patch.usageStatus = snapshot.usageStatus;
    if (snapshot.toolsCatalog !== undefined)
      patch.toolsCatalog = snapshot.toolsCatalog;
    if (snapshot.skillsStatus !== undefined)
      patch.skillsStatus = snapshot.skillsStatus;
    if (snapshot.channelsStatus !== undefined)
      patch.channelsStatus = snapshot.channelsStatus;
    if (snapshot.cronScheduler !== undefined)
      patch.cronScheduler = snapshot.cronScheduler;
    if (snapshot.memoryStatus !== undefined)
      patch.memoryStatus = snapshot.memoryStatus;
    if (snapshot.configData !== undefined)
      patch.configData = snapshot.configData;
    if (snapshot.fileStatus !== undefined)
      patch.fileStatus = snapshot.fileStatus;
    if (snapshot.sessionDetails !== undefined)
      patch.sessionDetails = snapshot.sessionDetails;
    if (snapshot.updateAvailable !== undefined)
      patch.updateAvailable = snapshot.updateAvailable;
    if (snapshot.shutdown !== undefined) patch.shutdown = snapshot.shutdown;
    if (snapshot.progressCards !== undefined)
      patch.progressCards = snapshot.progressCards;
    if (snapshot.activeRunIds !== undefined)
      patch.activeRunIds = snapshot.activeRunIds;
    if (snapshot.gatewayCapabilities !== undefined)
      patch.gatewayCapabilities = snapshot.gatewayCapabilities;
    if (snapshot.scopeHints !== undefined)
      patch.scopeHints = snapshot.scopeHints;
    if (snapshot.taskLedger !== undefined)
      patch.taskLedger = snapshot.taskLedger;
    if (snapshot.usageTimeseries !== undefined)
      patch.usageTimeseries = snapshot.usageTimeseries;
    if (snapshot.nodeFleet !== undefined) patch.nodeFleet = snapshot.nodeFleet;
    if (snapshot.stability !== undefined) patch.stability = snapshot.stability;
    if (snapshot.auditTimeline !== undefined)
      patch.auditTimeline = snapshot.auditTimeline;
    if (snapshot.configSchema !== undefined)
      patch.configSchema = snapshot.configSchema;
    if (snapshot.skillProposals !== undefined)
      patch.skillProposals = snapshot.skillProposals;

    this.update(patch);
  }

  private update(patch: Partial<DashboardState>): void {
    const now = Date.now();
    const ts =
      now - this.lastNotifiedAt >= DashboardStore.UPDATE_DEBOUNCE_MS
        ? new Date(now).toISOString()
        : (this.state.lastUpdatedAt ?? new Date(now).toISOString());
    if (ts !== this.state.lastUpdatedAt) this.lastNotifiedAt = now;

    this.state = {
      ...this.state,
      ...patch,
      lastUpdatedAt: ts,
    };
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch (err) {
        console.error("[clawsprawl:store] listener error:", err);
      }
    }
  }
}
