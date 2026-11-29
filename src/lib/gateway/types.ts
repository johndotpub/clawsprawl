// ---------------------------------------------------------------------------
// OpenClaw native WebSocket protocol types (protocol version 4)
// ---------------------------------------------------------------------------

// --- Connection states ---

/**
 * WebSocket connection lifecycle states.
 * The 7-state machine governs valid transitions (see state-machine.ts).
 */
export type ConnectionState =
  | "idle"
  | "connecting"
  | "handshaking"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

// --- Wire frame types ---

/** Client → gateway request frame. */
export interface RequestFrame {
  type: "req";
  id: string;
  method: string;
  params?: unknown;
}

/** Gateway → client response frame. */
export interface ResponseFrame {
  type: "res";
  id: string;
  ok: boolean;
  payload?: unknown;
  error?: ErrorShape;
}

/** Gateway → client (or broadcast) event frame. */
export interface EventFrame {
  type: "event";
  event: string;
  payload?: unknown;
  seq?: number;
  stateVersion?: StateVersion;
  _sseId?: string;
  /** Client-local receive time (epoch ms), stamped by the dashboard store. */
  receivedAt?: number;
}

/** Union of all wire frames. */
export type GatewayFrame = RequestFrame | ResponseFrame | EventFrame;

// --- Error shape ---

/** Structured error returned by the gateway in failed responses. */
export interface ErrorShape {
  code: string;
  message: string;
  details?: unknown;
  retryable?: boolean;
  retryAfterMs?: number;
}

// --- State version (optimistic concurrency) ---

/** Optimistic concurrency version counters for presence and health. */
export interface StateVersion {
  presence: number;
  health: number;
}

// --- Handshake: ConnectParams (client → gateway, first message) ---

/** Client identity info sent in the `connect` handshake. */
export interface ConnectClientInfo {
  id: string;
  version: string;
  platform: string;
  mode: string;
  displayName?: string;
  deviceFamily?: string;
  modelIdentifier?: string;
  instanceId?: string;
}

/** Authentication credentials sent in the `connect` handshake. */
export interface ConnectAuth {
  token?: string;
  password?: string;
  bootstrapToken?: string;
  deviceToken?: string;
}

/** Device identity for the connect handshake (v4 nonce signing). */
export interface ConnectDevice {
  id: string;
  publicKey: string;
  nonce?: string;
  signature?: string;
  signedAt?: number;
  deviceFamily?: string;
  modelIdentifier?: string;
}

/** Full connect request parameters (protocol version, client info, auth, scopes). */
export interface ConnectParams {
  minProtocol: number;
  maxProtocol: number;
  client: ConnectClientInfo;
  auth?: ConnectAuth;
  role?: string;
  scopes?: string[];
  caps?: string[];
  device?: ConnectDevice;
  locale?: string;
  userAgent?: string;
}

// --- Handshake: HelloOk (gateway → client, successful connect response) ---

/** Server identity in the HelloOk handshake response. */
export interface HelloOkServer {
  version: string;
  connId: string;
}

/** Advertised methods and events in the HelloOk handshake response. */
export interface HelloOkFeatures {
  methods: string[];
  events: string[];
  /** Client-capability registry entries the gateway honors (optional on older gateways). */
  capabilities?: string[];
}

/** Connection policy limits from the HelloOk handshake response. */
export interface HelloOkPolicy {
  maxPayload: number;
  maxBufferedBytes: number;
  tickIntervalMs: number;
}

/** Default session configuration from the gateway snapshot. */
export interface SessionDefaults {
  defaultAgentId: string;
  mainKey: string;
  mainSessionKey: string;
  scope?: string;
}

/** A connected client entry from the gateway presence snapshot. */
export interface PresenceEntry {
  ts: number;
  host?: string;
  ip?: string;
  version?: string;
  platform?: string;
  deviceFamily?: string;
  modelIdentifier?: string;
  mode?: string;
  lastInputSeconds?: number;
  reason?: string;
  tags?: string[];
  text?: string;
  deviceId?: string;
  roles?: string[];
  scopes?: string[];
  instanceId?: string;
}

/** Initial state snapshot included in the HelloOk handshake response. */
export interface Snapshot {
  presence: PresenceEntry[];
  health: HealthResponse | null;
  stateVersion: StateVersion;
  uptimeMs: number;
  configPath?: string;
  stateDir?: string;
  sessionDefaults?: SessionDefaults;
  authMode?: "none" | "token" | "password" | "trusted-proxy";
  updateAvailable?: {
    currentVersion: string;
    latestVersion: string;
    channel: string;
  };
}

/** Auth tokens and scopes issued by the gateway in HelloOk.
 *
 * On shared-secret/operator connects (the clawsprawl case — `auth.token` only, no
 * `device` block), the gateway returns `{ role, scopes }` and omits `deviceToken`.
 * `deviceToken` is only present after a paired-device connect. `deviceTokens[]`
 * may be present during bootstrap handoff.
 */
export interface HelloOkAuth {
  role: string;
  scopes: string[];
  deviceToken?: string;
  deviceTokens?: string[];
  issuedAtMs?: number;
}

/** Successful handshake response from the gateway (protocol, server, features, snapshot). */
export interface HelloOk {
  type: "hello-ok";
  protocol: number;
  server: HelloOkServer;
  features: HelloOkFeatures;
  snapshot: Snapshot;
  policy: HelloOkPolicy;
  auth?: HelloOkAuth;
  canvasHostUrl?: string;
}

// --- Data summaries (normalized from gateway responses) ---

/** Task execution statistics from the `status` response. */
export interface TaskStats {
  total: number;
  active: number;
  terminal: number;
  failures: number;
  byStatus: Record<string, number>;
  byRuntime: Record<string, number>;
}

/** Task audit counters (warnings, errors, by-code breakdown) from `status`. */
export interface TaskAudit {
  total: number;
  warnings: number;
  errors: number;
  byCode: Record<string, number>;
}

/** Per-agent session count from the `status` response. */
export interface StatusSessionsByAgent {
  agentId: string;
  count: number;
  path?: string;
}

/** Full gateway status response (tasks, audit, sessions, heartbeat, channels). */
export interface GatewayStatus {
  ok?: boolean;
  version?: string;
  uptimeMs?: number;
  runtimeVersion?: string;
  tasks?: TaskStats;
  taskAudit?: TaskAudit;
  channelSummary?: string[];
  sessions?: {
    count: number;
    byAgent?: StatusSessionsByAgent[];
    defaults?: Record<string, unknown>;
    [key: string]: unknown;
  };
  heartbeat?: {
    defaultAgentId?: string;
    agents?: Array<{
      agentId: string;
      enabled: boolean;
      every: string;
      everyMs: number | null;
    }>;
  };
  [key: string]: unknown;
}

/** Agent model configuration — primary model with optional fallbacks. */
export interface AgentModel {
  primary: string;
  fallbacks?: string[];
}

/** Normalized agent summary from `agents.list`. */
export interface AgentSummary {
  id: string;
  name?: string;
  model?: AgentModel | string;
  workspace?: string;
  [key: string]: unknown;
}

/** Wire shape of the `agents.list` response envelope. */
export interface AgentsListResponse {
  defaultId: string;
  mainKey: string;
  scope: string;
  agents: AgentSummary[];
}

/** Normalized session summary from `sessions.list`. */
export interface SessionSummary {
  key: string;
  kind?: string;
  displayName?: string;
  channel?: string;
  chatType?: string;
  updatedAt?: number;
  sessionId?: string;
  agentId?: string;
  [key: string]: unknown;
}

/** Wire shape of the `sessions.list` response envelope. */
export interface SessionsListResponse {
  ts: number;
  path: string;
  count: number;
  defaults: {
    modelProvider: string;
    model: string;
    contextTokens: number;
  };
  sessions: SessionSummary[];
}

/** Cron schedule object — kind (cron/interval), expression, and timezone. */
export interface CronSchedule {
  kind: string;
  expr: string;
  tz?: string;
}

/** Normalized cron job summary from `cron.list`. */
export interface CronJobSummary {
  id: string;
  name: string;
  enabled?: boolean;
  schedule?: CronSchedule;
  sessionTarget?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
  [key: string]: unknown;
}

/** Wire shape of the `cron.list` response envelope. */
export interface CronJobsListResponse {
  jobs: CronJobSummary[];
}

/** Individual cron execution entry from `cron.runs`. */
export interface CronRunEntry {
  ts: number;
  jobId: string;
  /** Human-readable job name (may differ from `jobId`). */
  name?: string;
  /** Alternative job name field used by some gateway versions. */
  jobName?: string;
  action?: string;
  status?: string;
  summary?: string;
  runAt?: number;
  error?: string | Record<string, unknown>;
  [key: string]: unknown;
}

/** Wire shape of the `cron.runs` response envelope. */
export interface CronRunsResponse {
  entries: CronRunEntry[];
}

/** Normalized model info from `models.list`. */
export interface ModelInfo {
  id: string;
  name?: string;
  provider?: string;
  contextWindow?: number;
  reasoning?: boolean;
  input?: string[];
  [key: string]: unknown;
}

/** Wire shape of the `models.list` response envelope. */
export interface ModelsListResponse {
  models: ModelInfo[];
}

/** Normalized health response from the `health` RPC. */
export interface HealthResponse {
  ok: boolean;
  ts: number;
  durationMs?: number;
  channels?: Record<string, unknown>;
  channelOrder?: string[];
  channelLabels?: Record<string, string>;
  heartbeatSeconds?: number;
  defaultAgentId?: string;
  agents?: unknown[];
  [key: string]: unknown;
}

// --- Client options ---

/** Configuration options for {@link GatewayClient}. */
export interface GatewayClientOptions {
  /** WebSocket URL for the gateway (e.g. ws://localhost:18789/ws). */
  url: string;
  /** Fallback WebSocket URL if primary fails. */
  fallbackUrl?: string;
  /** Gateway auth token (OPENCLAW_GATEWAY_TOKEN). */
  token?: string;
  /** Client identifier sent in ConnectParams. Defaults to 'gateway-client'. */
  clientId?: string;
  /** Client mode sent in ConnectParams. Defaults to 'ui'. */
  clientMode?: string;
  /** Client display name. */
  clientDisplayName?: string;
  /** Client version string. */
  clientVersion?: string;
  /** Operator role. Defaults to 'operator'. */
  role?: string;
  /** Requested scopes. Defaults to ['operator.read']. */
  scopes?: string[];
  /** Enable automatic reconnect. Defaults to true. */
  reconnect?: boolean;
  /** Minimum reconnect delay in ms. Defaults to 800. */
  minReconnectDelayMs?: number;
  /** Maximum reconnect delay in ms. Defaults to 30000. */
  maxReconnectDelayMs?: number;
  /** Timeout for connection + handshake in ms. Defaults to 10000. */
  connectTimeoutMs?: number;
  /** Timeout for RPC calls in ms. Defaults to 30000. */
  rpcTimeoutMs?: number;
  /**
   * Origin header for server-side WebSocket connections.
   * Required by gateways that enforce `controlUi.allowedOrigins`.
   * Typically set to the gateway's own HTTP base URL (e.g. `http://127.0.0.1:18789`).
   * Ignored in browser environments where the browser sets Origin automatically.
   */
  origin?: string;
  /** Device ID for v4 device identity (enables non-loopback gateway support). */
  deviceId?: string;
  /** Device Ed25519 public key (PEM format) for v4 nonce signing. */
  devicePublicKey?: string;
  /** Device Ed25519 private key (PEM format) for signing the connect challenge. */
  devicePrivateKey?: string;
  /** Device token for reconnecting a previously-paired device. */
  deviceToken?: string;
  /**
   * Client capabilities advertised in the `connect` handshake (`connect.params.caps`).
   * Advertise only capabilities the dashboard implements — capability-gated agent
   * tools are omitted by the gateway unless the originating client advertises every
   * requirement. The server service advertises `['agent-kind']` by default (typed
   * `agents.list` roster: system vs agent rows); `buildConnectParams` omits `caps`
   * entirely when this is unset. See OpenClaw gateway `connect.params.caps` registry.
   */
  caps?: string[];
  /**
   * Highest protocol version this client will negotiate (`maxProtocol`).
   * Defaults to {@link PROTOCOL_VERSION} (4). OpenClaw `main` tracks protocol v5
   * (unreleased); when a v5 release ships, raise this (and `MIN_PROTOCOL_VERSION`)
   * via the `OPENCLAW_GATEWAY_MAX_PROTOCOL` env to negotiate v5 without a code change.
   */
  maxProtocol?: number;
}

// --- Extended data summaries (from additional gateway RPCs) ---

/** Daily token usage row from `usage.cost`. */
export interface UsageCostDay {
  date: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens: number;
  totalCost: number;
}

/** Response shape for `usage.cost`. */
export interface UsageCostResponse {
  updatedAt: number;
  days: number;
  daily: UsageCostDay[];
  totals: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    totalTokens: number;
    totalCost: number;
  };
}

/** Per-provider quota/remaining summary from `usage.status`. */
export interface UsageStatusProvider {
  provider: string;
  status: string;
  used: number | null;
  limit: number | null;
  remaining: number | null;
  resetAt: number | null;
}

/** Response shape for `usage.status`. */
export interface UsageStatusResponse {
  updatedAt: number;
  providers: UsageStatusProvider[];
}

/** Individual tool entry from `tools.catalog`. */
export interface ToolEntry {
  id: string;
  label: string;
  description: string;
  source: string;
  defaultProfiles?: string[];
}

/** Tool group from `tools.catalog`. */
export interface ToolGroup {
  id: string;
  label: string;
  source: string;
  tools: ToolEntry[];
}

/** Response shape for `tools.catalog`. */
export interface ToolsCatalogResponse {
  agentId: string;
  profiles: Array<{ id: string; label: string }>;
  groups: ToolGroup[];
}

/** Installed skill entry from `skills.status`. */
export interface SkillEntry {
  name: string;
  description: string;
  source: string;
  bundled: boolean;
  emoji?: string;
  homepage?: string;
  always: boolean;
  disabled: boolean;
  eligible: boolean;
  missing?: {
    bins: string[];
    env: string[];
  };
}

/** Response shape for `skills.status`. */
export interface SkillsStatusResponse {
  workspaceDir: string;
  managedSkillsDir: string;
  skills: SkillEntry[];
}

/** Per-channel account detail from `channels.status`. */
export interface ChannelAccountDetail {
  accountId: string;
  enabled: boolean;
  configured: boolean;
  running: boolean;
  connected: boolean;
  lastStartAt: number | null;
  lastStopAt: number | null;
  lastError: string | null;
  lastInboundAt: number | null;
  lastOutboundAt: number | null;
  reconnectAttempts: number;
  bot?: { id: string; username: string };
}

/** Response shape for `channels.status`. */
export interface ChannelsStatusResponse {
  ts: number;
  channelOrder: string[];
  channelLabels: Record<string, string>;
  channels: Record<
    string,
    {
      configured: boolean;
      running: boolean;
      lastStartAt: number | null;
      lastStopAt: number | null;
      lastError: string | null;
    }
  >;
  channelAccounts: Record<string, ChannelAccountDetail[]>;
}

/** Response shape for `cron.status`. */
export interface CronSchedulerStatus {
  enabled: boolean;
  jobs: number;
  nextWakeAtMs: number | null;
  storePath?: string;
}

/** Dreaming phase config from `doctor.memory.status`. */
export interface DreamingPhase {
  enabled: boolean;
  cron: string;
  lookbackDays?: number;
  limit?: number;
  minScore?: number;
  [key: string]: unknown;
}

/** Response shape for `doctor.memory.status`. */
export interface MemoryStatusResponse {
  agentId: string;
  provider: string;
  embedding: { ok: boolean };
  dreaming: {
    enabled: boolean;
    phases: Record<string, DreamingPhase>;
    shortTermCount: number;
    recallSignalCount: number;
    totalSignalCount: number;
    promotedTotal: number;
    promotedToday: number;
    [key: string]: unknown;
  };
}

/** Normalized progress card from `progressCard.get` (agent-scoped, gateway ≥ 2026.9).
 *
 * The gateway publishes one card per session (addressable by `sessionKey`, plus
 * `agentId` under agent-scope) with at most 50 steps and at most one step
 * `in_progress` at a time. Events: `progressCard.changed`.
 *
 * Tolerant by design: only `steps` is guaranteed — everything else is optional
 * so an older/gateway-variant payload still normalizes.
 */
export interface ProgressCard {
  /** Session key the card belongs to (e.g. `agent:ceo:main`). */
  sessionKey: string;
  /** Owning agent id when the gateway advertises agent-scoped cards. */
  agentId?: string;
  /** Human-readable card title. */
  title?: string;
  /** Step list — max 50 entries, at most one `in_progress` at a time. */
  steps: Array<{
    step: string;
    status: "pending" | "in_progress" | "completed";
  }>;
  /** ISO timestamp of the last card update. */
  updatedAt?: string;
}

// --- RPC response types (panels with working RPC data sources) ---

/** File status entry from `agents.files.list` RPC. */
export interface FileStatusEntry {
  path: string;
  status: string;
  language?: string;
  sizeBytes?: number;
  modifiedAt?: number;
  [key: string]: unknown;
}

/** Gateway configuration snapshot from `config.get` RPC. */
export interface ConfigResponse {
  /** Raw config key-value pairs — structure varies by gateway version. */
  [key: string]: unknown;
}

/** Session detail entry derived from `sessions.list` RPC data. */
export interface SessionDetailEntry {
  /** Session key (e.g. `agent:ceo:main`). */
  key: string;
  /** Agent that owns this session. */
  agentId: string;
  /** Human-readable display name. */
  displayName?: string;
  /** Current session status (running, idle, closed, error). */
  status: string;
  /** Session kind (persistent, ephemeral). */
  kind?: string;
  /** Channel the session is bound to. */
  channel?: string;
  /** Number of messages in the session. */
  messageCount?: number;
  /** Total token usage for this session. */
  tokenCount?: number;
  /** Epoch-ms of last activity. */
  lastActivityAt?: number;
  /** Epoch-ms of session creation. */
  createdAt?: number;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

// --- Phase 3 RPC response types (read-only dashboard panels, OpenClaw 2026.9) ---

// All types below are tolerant/optional-heavy like {@link ProgressCard}: only the
// field the panel renderer cannot function without is guaranteed; everything
// else is optional so gateway-variant payloads still normalize.

/** Task ledger entry from `tasks.list` RPC. */
export interface TaskLedgerEntry {
  /** Task id — falls back to `name`/`title`/index-derived when absent. */
  id: string;
  /** Human-readable task name. */
  name?: string;
  /** Human-readable task title (alternate to `name`). */
  title?: string;
  /** Enum-ish lifecycle status; unrecognized values default to `unknown`. */
  status: string;
  /** Task priority when the gateway sends a string. */
  priority?: string;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** One usage/cost timeseries bucket from `sessions.usage.timeseries` RPC. */
export interface UsageTimeseriesEntry {
  /** Bucket label (timestamp or date string). */
  ts: string;
  /** Token total for the bucket. */
  tokens?: number;
  /** Cost (USD) for the bucket. */
  cost?: number;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** Node fleet entry from `node.list` RPC. */
export interface NodeFleetEntry {
  /** Node id — falls back to `name`/index-derived when absent. */
  nodeId: string;
  /** Human-readable node name. */
  name?: string;
  /** Node platform string. */
  platform?: string;
  /** Node agent version. */
  version?: string;
  /** Whether the node is currently connected. */
  connected?: boolean;
  /** Epoch-ms of last known presence. */
  lastSeenAtMs?: number;
  /** Host stats when the gateway advertises them. */
  hostStats?: {
    cpuCount?: number;
    memoryTotalBytes?: number;
    memoryFreeBytes?: number;
  };
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** Gateway stability/lane event from `diagnostics.stability` RPC. */
export interface StabilityEntry {
  /** Bucket label (timestamp or sequence string). */
  ts: string;
  /** Event kind/type/name. */
  kind: string;
  /** Human-readable summary/message. */
  summary?: string;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** Audit timeline entry from `audit.activity.list` RPC. */
export interface AuditTimelineEntry {
  /** Entry timestamp label. */
  ts: string;
  /** Acting principal (actor or agentId). */
  actor?: string;
  /** Action/kind performed. */
  action: string;
  /** Target or summary of the action. */
  target?: string;
  /** Outcome — rendered as an ok/error badge when present. */
  outcome?: string;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** Config schema entry from `config.schema` RPC (keyed by config key). */
export interface ConfigSchemaEntry {
  /** Schema type of the value. */
  type?: string;
  /** Human-readable description. */
  description?: string;
  /** Default value (shape varies — passed through untouched). */
  default?: unknown;
  /** Config path the key maps to. */
  path?: string;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}

/** Skill proposal entry from `skills.proposals.list` RPC. */
export interface SkillProposalEntry {
  /** Proposal id/name. */
  id: string;
  /** Queue status; unrecognized values default to `unknown`. */
  status: "pending" | "approved" | "rejected" | "unknown";
  /** Proposing author. */
  author?: string;
  /** Security verdict (from `securityVerdicts` or inline `verdict`). */
  verdict?: string;
  /** Extra fields from gateway. */
  [key: string]: unknown;
}
