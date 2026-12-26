/**
 * The dashboard snapshot: one shape shared by the server cache, the private
 * API payload and the browser store.
 *
 * Rows are allowlists. Normalizers (adapters.ts) copy only the fields listed
 * here, so tokens, file paths and prompts in raw gateway payloads never reach
 * the browser, even in the operator view.
 */
import type { ConnectionState } from "../gateway/types";

export interface AgentRow {
  id: string;
  name?: string;
  emoji?: string;
  model?: string;
  degraded: boolean;
}

export interface SessionRow {
  key: string;
  agentId: string;
  title: string;
  kind?: string;
  channel?: string;
  model?: string;
  status?: string;
  updatedAt?: number;
  totalTokens?: number;
  contextTokens?: number;
  /** Run activity. `undefined` means the gateway did not say. */
  running?: boolean;
}

export interface CronJobRow {
  id: string;
  name: string;
  enabled: boolean;
  /** Human-readable schedule: `every 1h`, `0 3 * * * (UTC)`, `once 2026-12-28 02:04Z`. */
  schedule: string;
  agentId?: string;
  running: boolean;
  nextRunAt?: number;
  lastRunAt?: number;
  lastStatus?: string;
  lastDurationMs?: number;
  lastError?: string;
  consecutiveErrors: number;
  /** The gateway switched the job off after repeated failures. */
  autoDisabled: boolean;
  /** The run worked but its result could not be delivered. */
  deliveryError?: string;
}

export interface SchedulerInfo {
  enabled: boolean;
  nextWakeAt?: number;
}

export interface ModelRow {
  id: string;
  name: string;
  provider?: string;
  contextWindow?: number;
  reasoning?: boolean;
  available: boolean;
}

export interface ChannelAccountRow {
  id: string;
  /** `undefined` when the channel does not report a connection state. */
  connected?: boolean;
  bot?: string;
  lastInboundAt?: number;
  lastOutboundAt?: number;
  reconnectAttempts: number;
  error?: string;
}

export interface HealthInfo {
  ok: boolean;
  durationMs?: number;
  /** Configured channels from `health`, in gateway order. */
  channels: Array<{ id: string; label: string; up: boolean; bot?: string; probeMs?: number; error?: string }>;
  pluginErrors: string[];
  crashes: number;
}

export interface ChannelsInfo {
  accounts: Record<string, ChannelAccountRow[]>;
  issues: Array<{ channel: string; message: string; fix?: string }>;
}

/** Event-loop and degradation flags from the `status` RPC. */
export interface StatusInfo {
  version?: string;
  failedPlugins: string[];
  degradedPlugins: string[];
  degradedSecrets: string[];
  modelRuntimeDegraded: boolean;
}

export interface PresenceRow {
  host?: string;
  platform?: string;
  version?: string;
  mode?: string;
  reason?: string;
  deviceId?: string;
  instanceId?: string;
  lastActivityAt: number;
}

export interface UsageDay {
  date: string;
  tokens: number;
  cost: number;
  input: number;
  output: number;
  /** Cache reads plus writes. */
  cached: number;
}

export interface UsageInfo {
  days: UsageDay[];
  cost: number;
}

/** Share of the last 30 days, across all agents. */
export interface UsageShare {
  name: string;
  tokens: number;
  cost: number;
}

export interface UsageBreakdown {
  models: UsageShare[];
  agents: UsageShare[];
  tools: Array<{ name: string; calls: number }>;
}

export interface QuotaRow {
  provider: string;
  plan?: string;
  windows: Array<{ label: string; usedPercent: number; resetAt?: number }>;
  error?: string;
}

/** Model provider credential health: `ok`, `static`, `expiring`, `expired` or `missing`. */
export interface AuthRow {
  provider: string;
  status: string;
  expiresAt?: number;
}

export interface ToolGroupRow {
  label: string;
  source: string;
  tools: string[];
}

export interface SkillRow {
  name: string;
  emoji?: string;
  source: string;
  eligible: boolean;
  disabled: boolean;
  missing: string[];
}

export interface MemoryInfo {
  agentId: string;
  provider: string;
  embedding: "ok" | "failed" | "unchecked";
  error?: string;
}

export interface NodeRow {
  id: string;
  name: string;
  platform?: string;
  version?: string;
  connected: boolean;
  lastSeenAt?: number;
  pendingApproval: boolean;
  updateRequired: boolean;
  cpuCount?: number;
  load?: number;
  memoryTotal?: number;
  memoryFree?: number;
}

export interface AuditRow {
  at: number;
  actor: string;
  action: string;
  status: string;
  target?: string;
}

/** Gateway host vitals from `system.info`. */
export interface SystemInfo {
  host: string;
  os: string;
  nodeVersion?: string;
  uptimeMs?: number;
  cpuCount?: number;
  load?: number;
  memoryTotal?: number;
  memoryFree?: number;
  diskTotal?: number;
  diskFree?: number;
  rss?: number;
  loopDegraded: boolean;
  loopReasons: string[];
  loopDelayMs?: number;
}

export interface SystemSample {
  at: number;
  load?: number;
  /** Used memory, 0 to 100. */
  memoryPercent?: number;
}

export interface LaneRow {
  lane: string;
  active: number;
  queued: number;
  max?: number;
  draining: boolean;
  blockedBy?: string;
}

/** MCP server sign-in: `authorized`, `requires-authorization`, `pending-authorization` or `unauthenticated`. */
export interface McpAuthRow {
  server: string;
  state: string;
}

/** An RPC the gateway refused only because this device lacks a scope. */
export interface ScopeHint {
  method: string;
  missingScopes: string[];
}

export interface DashboardSnapshot {
  connectionState: ConnectionState;
  /** Why the gateway refused or dropped us, with the operator's next step. */
  connectionError: { code: string; hint: string } | null;
  lastUpdatedAt: string | null;
  lastSuccessfulSnapshotAt: string | null;
  stale: boolean;
  reconnectCount: number;
  errorCount: number;
  serverVersion: string | null;
  availableMethods: string[];
  updateAvailable: { currentVersion: string; latestVersion: string; channel: string } | null;
  shutdown: { reason?: string; restartExpectedMs?: number } | null;
  scopeHints: ScopeHint[];

  status: StatusInfo | null;
  health: HealthInfo | null;
  channels: ChannelsInfo | null;
  system: SystemInfo | null;
  systemHistory: SystemSample[];
  lanes: LaneRow[];
  agents: AgentRow[];
  sessions: SessionRow[];
  cronJobs: CronJobRow[];
  scheduler: SchedulerInfo | null;
  usage: UsageInfo | null;
  breakdown: UsageBreakdown | null;
  quotas: QuotaRow[];
  modelAuth: AuthRow[];
  mcpAuth: McpAuthRow[];
  models: ModelRow[];
  tools: ToolGroupRow[];
  skills: SkillRow[];
  memory: MemoryInfo | null;
  nodes: NodeRow[];
  presence: PresenceRow[];
  audit: AuditRow[];
}

/** A fresh, empty snapshot. */
export function emptySnapshot(): DashboardSnapshot {
  return {
    connectionState: "idle",
    connectionError: null,
    lastUpdatedAt: null,
    lastSuccessfulSnapshotAt: null,
    stale: true,
    reconnectCount: 0,
    errorCount: 0,
    serverVersion: null,
    availableMethods: [],
    updateAvailable: null,
    shutdown: null,
    scopeHints: [],
    status: null,
    health: null,
    channels: null,
    system: null,
    systemHistory: [],
    lanes: [],
    agents: [],
    sessions: [],
    cronJobs: [],
    scheduler: null,
    usage: null,
    breakdown: null,
    quotas: [],
    modelAuth: [],
    mcpAuth: [],
    models: [],
    tools: [],
    skills: [],
    memory: null,
    nodes: [],
    presence: [],
    audit: [],
  };
}
