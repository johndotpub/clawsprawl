/**
 * Server-side gateway service singleton.
 *
 * Maintains a persistent WebSocket connection to the OpenClaw gateway, caches the
 * latest RPC results, and exposes methods for Astro API routes to retrieve
 * pre-normalized dashboard data. The WS carries RPC responses + broadcast events
 * (tick, health, presence, agent, session.message, etc.). The gateway token is
 * read from the server-side `OPENCLAW_GATEWAY_TOKEN` env var — it is NEVER exposed
 * to the browser.
 *
 * Note: prior versions maintained a dual-stream (WS + SSE) architecture via
 * `GET /event` on the gateway HTTP API. That SSE endpoint never existed in the
 * canonical gateway surface — the event bus is WebSocket-only. The SSE client
 * was retired in v0.43.0; all event ingestion now flows through `onEvent`.
 *
 * @module server-service
 */

import { GatewayClient } from "./client";
import {
  normalizeAgents,
  normalizeAuditTimeline,
  normalizeChannelsStatus,
  normalizeConfigData,
  normalizeConfigSchema,
  normalizeCronJobs,
  normalizeCronRuns,
  normalizeCronScheduler,
  normalizeFileStatus,
  normalizeHealth,
  normalizeMemoryStatus,
  normalizeModels,
  normalizeNodeFleet,
  normalizePresence,
  normalizeProgressCard,
  normalizeSessionDetails,
  normalizeSessions,
  normalizeSkillProposals,
  normalizeSkillsStatus,
  normalizeStability,
  normalizeStatus,
  normalizeToolsCatalog,
  normalizeUsageCost,
  normalizeUsageStatus,
  normalizeUsageTimeseries,
  countSessionsByAgent,
} from "../dashboard/adapters";
import type { EventFrame, ConnectionState, HelloOk } from "./types";
import type {
  AuditTimelineEntry,
  ConfigSchemaEntry,
  FileStatusEntry,
  ConfigResponse,
  NodeFleetEntry,
  ProgressCard,
  SessionDetailEntry,
  SkillProposalEntry,
  StabilityEntry,
  UsageTimeseriesEntry,
} from "./types";
import { CLIENT_VERSION, MIN_PROTOCOL_VERSION } from "./protocol";
import {
  DASHBOARD_CAPABILITIES,
  hasCapability,
  hasMethod,
} from "./capabilities";

/** Gateway capability that gates agent-scoped progress cards (OpenClaw 2026.9). */
const PROGRESS_CARD_CAPABILITY = "progress-card-agent-scope-v1";
/** RPC method that publishes per-session progress cards. */
const PROGRESS_CARD_METHOD = "progressCard.get";
/** Maximum session keys fetched per progress-card refresh cycle. */
const PROGRESS_CARD_FETCH_LIMIT = 20;

/** Parse comma-separated gateway scopes from env into a trimmed array. */
/**
 * Read methods the gateway serves but never lists in `features.methods`, so
 * the advertised-surface gate would skip them forever. Called anyway; a
 * gateway lacking one answers UNKNOWN_METHOD, which resolves to null.
 */
const UNADVERTISED_READ_METHODS = new Set(["sessions.usage.timeseries"]);

/**
 * Run activity of one session row: `true` running, `false` idle, `undefined`
 * unknown. `hasActiveRun` is authoritative; a present `activeRunIds` array
 * is the exact set (empty proves idle); `null`/omitted means unavailable.
 */
function isSessionRunning(row: Record<string, unknown>): boolean | undefined {
  if (typeof row.hasActiveRun === "boolean") return row.hasActiveRun;
  if (Array.isArray(row.activeRunIds)) return row.activeRunIds.length > 0;
  return undefined;
}

function parseGatewayScopes(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  const scopes = value
    .split(",")
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0);
  return scopes.length > 0 ? scopes : undefined;
}

/**
 * Parse the negotiated max protocol version from env.
 *
 * OpenClaw `main` tracks protocol v5 (unreleased); the dashboard ships v4 by
 * default. When a v5 release ships, set `OPENCLAW_GATEWAY_MAX_PROTOCOL=5` to
 * negotiate v5 without a code change. Returns the integer for values >=
 * `MIN_PROTOCOL_VERSION`; returns `undefined` for non-numeric/empty/out-of-
 * range input, in which case the caller falls back to the compiled
 * `PROTOCOL_VERSION` via `options.maxProtocol ?? PROTOCOL_VERSION`.
 */
export function parseMaxProtocol(
  value: string | undefined,
): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < MIN_PROTOCOL_VERSION) return undefined;
  return parsed;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Server-side service configuration constants. */
export const SERVICE_CONFIG = {
  /** Interval between automatic RPC data refreshes (ms). Polls are reconciliation only; events drive real-time updates. */
  REFRESH_INTERVAL_MS: 120_000,
  /** Debounce window for event-driven cache invalidation (ms). */
  EVENT_INVALIDATION_DEBOUNCE_MS: 500,
  /** Retry delay after a retryable initial-connect failure without `retryAfterMs`. */
  INIT_RETRY_DELAY_MS: 5_000,
  /** Maximum events retained in the server-side ring buffer. */
  MAX_EVENTS: 500,
  /** Default gateway WebSocket URL. */
  DEFAULT_GATEWAY_URL: "ws://localhost:18789/ws",
  /** Fallback gateway WebSocket URL. */
  FALLBACK_GATEWAY_URL: "ws://127.0.0.1:18789/ws",
  /** Default gateway HTTP base URL (used for SSE and REST endpoints). */
  DEFAULT_GATEWAY_HTTP_URL: "http://127.0.0.1:18789",
} as const;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Cached panel data served to browser via API routes. @internal */
export interface DashboardSnapshot {
  connectionState: ConnectionState;
  lastUpdatedAt: string | null;
  lastSuccessfulSnapshotAt: string | null;
  stale: boolean;
  reconnectCount: number;
  errorCount: number;
  agents: ReturnType<typeof normalizeAgents>;
  sessions: ReturnType<typeof normalizeSessions>;
  cronJobs: ReturnType<typeof normalizeCronJobs>;
  cronRuns: ReturnType<typeof normalizeCronRuns>;
  models: ReturnType<typeof normalizeModels>;
  health: ReturnType<typeof normalizeHealth> | null;
  status: ReturnType<typeof normalizeStatus> | null;
  presence: ReturnType<typeof normalizePresence>;
  usageCost: ReturnType<typeof normalizeUsageCost> | null;
  usageStatus: ReturnType<typeof normalizeUsageStatus> | null;
  toolsCatalog: ReturnType<typeof normalizeToolsCatalog> | null;
  skillsStatus: ReturnType<typeof normalizeSkillsStatus> | null;
  channelsStatus: ReturnType<typeof normalizeChannelsStatus> | null;
  cronScheduler: ReturnType<typeof normalizeCronScheduler> | null;
  memoryStatus: ReturnType<typeof normalizeMemoryStatus> | null;
  configData: ConfigResponse | null;
  fileStatus: FileStatusEntry[] | null;
  sessionDetails: SessionDetailEntry[] | null;
  sessionsByAgent: ReturnType<typeof countSessionsByAgent>;
  serverVersion: string | null;
  availableMethods: string[];
  availableEvents: string[];
  updateAvailable: {
    currentVersion: string;
    latestVersion: string;
    channel: string;
  } | null;
  shutdown: { reason: string; restartExpectedMs?: number } | null;
  /** Client-capability registry the gateway advertised (empty pre-2026.8 gateways). */
  gatewayCapabilities: string[];
  /** Per-method "requires scope X" hints from structured FORBIDDEN/MISSING_SCOPE errors. */
  scopeHints: ScopeHint[];
  /** Per-session agent progress cards from `progressCard.get`, keyed by sessionKey (agent-scoped, gateway ≥ 2026.9). */
  progressCards: Record<string, ProgressCard>;
  /** Session keys with an active agent run — `activeRunIds` snapshot/delta events (omission = no change, null = none). */
  activeRunIds: string[];
  /** Usage/cost timeseries buckets from `sessions.usage.timeseries` (read-only panel). */
  usageTimeseries: UsageTimeseriesEntry[] | null;
  /** Node fleet rows from `node.list` (read-only panel). */
  nodeFleet: NodeFleetEntry[] | null;
  /** Gateway stability event feed from `diagnostics.stability` (read-only panel). */
  stability: StabilityEntry[] | null;
  /** Audit timeline rows from `audit.activity.list` (read-only panel). */
  auditTimeline: AuditTimelineEntry[] | null;
  /** Config schema map from `config.schema` (read-only private panel). */
  configSchema: Record<string, ConfigSchemaEntry> | null;
  /** Skill proposal queue from `skills.proposals.list` (read-only private panel). */
  skillProposals: SkillProposalEntry[] | null;
}

/** A panel-visible hint that an RPC failed only for lack of operator scopes. */
export interface ScopeHint {
  method: string;
  missingScopes: string[];
}

/** Listener for server-side events forwarded to browser SSE clients. @internal */
export type ServerEventListener = (event: EventFrame) => void;

/** Listener notified when the dashboard snapshot is refreshed. @internal */
export type SnapshotUpdatedListener = () => void;

// ---------------------------------------------------------------------------
// Service class
// ---------------------------------------------------------------------------

/**
 * Server-side gateway integration service.
 *
 * This class is instantiated once per Astro server process and maintains the
 * persistent WebSocket connection to the OpenClaw gateway. Browser clients
 * never connect to the gateway directly — they consume data from Astro API
 * routes which read from this service's cache.
 */
export class GatewayServerService {
  private client: GatewayClient;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private invalidationTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending retry after a retryable initial-connect failure. */
  private initRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshInFlight = false;
  /** A refresh was requested while one was in flight; run once more after. */
  private refreshPending = false;
  private reconnectCount = 0;
  private errorCount = 0;
  private eventBuffer: EventFrame[] = [];
  private eventSeq = 0;
  private eventListeners = new Set<ServerEventListener>();
  private snapshotListeners = new Set<SnapshotUpdatedListener>();
  private initialized = false;
  private initializeInFlight: Promise<void> | null = null;
  /** Per-method scope hints captured during the current refresh cycle. */
  private scopeHints: ScopeHint[] = [];

  /** Cached dashboard data. */
  private cache: DashboardSnapshot = {
    connectionState: "idle",
    lastUpdatedAt: null,
    lastSuccessfulSnapshotAt: null,
    stale: true,
    reconnectCount: 0,
    errorCount: 0,
    agents: [],
    sessions: [],
    cronJobs: [],
    cronRuns: [],
    models: [],
    health: null,
    status: null,
    presence: [],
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
    sessionsByAgent: new Map(),
    serverVersion: null,
    availableMethods: [],
    availableEvents: [],
    updateAvailable: null,
    shutdown: null,
    gatewayCapabilities: [],
    scopeHints: [],
    progressCards: {},
    activeRunIds: [],
    usageTimeseries: null,
    nodeFleet: null,
    stability: null,
    auditTimeline: null,
    configSchema: null,
    skillProposals: null,
  };

  constructor() {
    const gatewayUrl =
      process.env.OPENCLAW_GATEWAY_WS_URL ?? SERVICE_CONFIG.DEFAULT_GATEWAY_URL;
    const gatewayToken = process.env.OPENCLAW_GATEWAY_TOKEN ?? "";
    const gatewayScopes = parseGatewayScopes(
      process.env.OPENCLAW_GATEWAY_SCOPES,
    );

    this.client = new GatewayClient({
      url: gatewayUrl,
      fallbackUrl: SERVICE_CONFIG.FALLBACK_GATEWAY_URL,
      token: gatewayToken || undefined,
      // Must be one of the gateway's canonical client ids (`gateway-client`,
      // `webchat`, `cli`, ...). Do NOT default to `openclaw-control-ui`: that
      // identity makes the gateway apply its Control UI build-mismatch guard
      // (resolveControlUiBuildMismatch), which rejects any client whose
      // buildId differs from the running gateway build. ClawSprawl is an
      // external SSR integration and has no gateway buildId, so that guard can
      // never pass — every connection fails with PROTOCOL_MISMATCH /
      // "Control UI updated; reload this page". Confirmed against gateway
      // 2026.10.7. `gateway-client` + mode `backend` is the correct identity.
      clientId: process.env.CLAWSPRAWL_CLIENT_ID ?? "gateway-client",
      clientMode: process.env.CLAWSPRAWL_CLIENT_MODE ?? "backend",
      clientVersion: CLIENT_VERSION,
      clientDisplayName: "ClawSprawl Dashboard (SSR)",
      role: "operator",
      scopes: gatewayScopes,
      reconnect: true,
      origin:
        process.env.OPENCLAW_GATEWAY_HTTP_URL ??
        SERVICE_CONFIG.DEFAULT_GATEWAY_HTTP_URL,
      deviceId: process.env.CLAWSPRAWL_DEVICE_ID,
      devicePublicKey: process.env.CLAWSPRAWL_DEVICE_PUBLIC_KEY,
      devicePrivateKey: process.env.CLAWSPRAWL_DEVICE_PRIVATE_KEY,
      deviceToken: process.env.CLAWSPRAWL_DEVICE_TOKEN,
      // Advertise only capabilities the dashboard implements. `agent-kind` opts
      // into the typed `agents.list` roster (system vs agent rows); tool-events /
      // session-scoped-events / usage-refreshing describe how events and usage
      // panels are consumed (see src/lib/gateway/capabilities.ts).
      caps: [...DASHBOARD_CAPABILITIES],
      // Forward-compat: allow negotiating a newer wire protocol via env when a
      // future OpenClaw release bumps protocol v5, without a code change.
      maxProtocol: parseMaxProtocol(process.env.OPENCLAW_GATEWAY_MAX_PROTOCOL),
    });

    this.client.onStateChange((state) => {
      this.cache.connectionState = state;
      if (
        state === "reconnecting" ||
        state === "disconnected" ||
        state === "error"
      ) {
        this.cache.stale = true;
      }
      if (state === "reconnecting") {
        this.reconnectCount += 1;
        this.cache.reconnectCount = this.reconnectCount;
      }
      if (state === "error") {
        this.errorCount += 1;
        this.cache.errorCount = this.errorCount;
      }
      if (state === "connected") {
        this.reconnectCount = 0;
        this.cache.reconnectCount = 0;
        this.scheduleRefresh();
        // On a reconnect (not the first connect, which initializeInternal
        // owns), re-read hello-ok and refresh now rather than waiting for the
        // next poll or event.
        if (this.initialized && this.client.helloOk) {
          this.applyHelloOk(this.client.helloOk);
          void this.refreshData();
        }
      }
    });

    this.client.onEvent((event) => {
      this.handleGatewayEvent(event);
      this.pushEvent(event);
      this.scheduleInvalidation();
    });
  }

  // --- Public API ---

  /**
   * Initialize the service: connect to the gateway and start polling.
   * Safe to call multiple times — only the first call has effect.
   *
   * @returns A promise that resolves once the gateway connection and initial data refresh complete.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    if (this.initializeInFlight) {
      await this.initializeInFlight;
      return;
    }

    this.initializeInFlight = this.initializeInternal();
    try {
      await this.initializeInFlight;
    } finally {
      this.initializeInFlight = null;
    }
  }

  /**
   * Cache the handshake-derived fields (version, features, capabilities,
   * snapshot presence/health/update). Runs on first connect and again on
   * every reconnect, since a restarted gateway may be a different build.
   */
  private applyHelloOk(helloOk: HelloOk): void {
    if (helloOk.server) {
      this.cache.serverVersion = helloOk.server.version;
      this.cache.status = normalizeStatus({
        ok: true,
        version: helloOk.server.version,
        runtimeVersion: helloOk.server.version,
        uptimeMs: helloOk.snapshot?.uptimeMs,
      });
    }

    // The handshake snapshot describes the gateway we are connected to NOW:
    // absent values clear the cache, so a reconnect to a different or
    // upgraded gateway never keeps the previous one's health or update banner.
    const snapshot = helloOk.snapshot;
    if (snapshot) {
      this.cache.presence = snapshot.presence ? normalizePresence(snapshot.presence) : [];
      this.cache.health = snapshot.health ? normalizeHealth(snapshot.health) : null;
      this.cache.updateAvailable = snapshot.updateAvailable ?? null;
    }

    this.cache.availableMethods = helloOk.features?.methods ?? [];
    this.cache.availableEvents = helloOk.features?.events ?? [];
    this.cache.gatewayCapabilities = helloOk.features?.capabilities ?? [];
  }

  /**
   * Run one initialization attempt.
   *
   * Sets `initialized=true` only after the gateway handshake and first refresh
   * complete successfully. If initialization fails, the service remains
   * re-initializable on the next request.
   */
  private async initializeInternal(): Promise<void> {
    try {
      const helloOk = await this.client.connect();

      this.applyHelloOk(helloOk);
      await this.refreshData();

      this.initialized = true;
    } catch (err) {
      // Surface an actionable hint when the gateway requires device pairing
      // (OpenClaw 2026.7.2-beta.6+ enforces device identity for the control-ui
      // operator client and grants no operator scopes to the reserved loopback
      // `backend` path). Without a paired device the dashboard connects but every
      // data RPC returns MISSING_SCOPE, so the dashboard renders empty.
      const msg = err instanceof Error ? err.message : String(err);
      if (
        /CONTROL_UI_DEVICE_IDENTITY_REQUIRED|device identity/i.test(msg) ||
        (process.env.CLAWSPRAWL_DEVICE_PUBLIC_KEY === undefined &&
          /MISSING_SCOPE.*operator\.read/i.test(msg))
      ) {
        console.warn(
          "[clawsprawl:server] gateway requires a paired operator device for operator.read. " +
            "Generate a device identity with `npm run setup:device` and set " +
            "CLAWSPRAWL_DEVICE_PUBLIC_KEY / CLAWSPRAWL_DEVICE_PRIVATE_KEY (and approve the " +
            "pending pairing on the gateway with `openclaw devices approve <id>`).",
        );
      }
      // OpenClaw >= 2026.9.7: the device is paired but holds no operator role.
      // Not a credential problem, so retrying is fine once an admin grants it.
      if ((err as { code?: unknown })?.code === "OPERATOR_ACCESS_DENIED" || /OPERATOR_ACCESS_DENIED/.test(msg)) {
        console.warn(
          "[clawsprawl:server] gateway denied operator access for this device. " +
            "Ask a gateway admin to grant it an operator role (operator.read is enough).",
        );
      }
      console.warn("[clawsprawl:server] gateway bootstrap failed:", err);
      this.cache.connectionState = "error";
      this.initialized = false;
      this.scheduleInitRetry(err);
    }
  }

  /**
   * A retryable failure on the FIRST connect (e.g. UNAVAILABLE
   * `startup-sidecars` while the gateway boots) gets one scheduled retry,
   * honoring `retryAfterMs`. Without it the service waited for the next HTTP
   * request to try again, so an unwatched dashboard never recovered. The
   * client's own reconnect loop only starts after a first successful connect.
   */
  private scheduleInitRetry(err: unknown): void {
    const { retryable, retryAfterMs } = (err ?? {}) as { retryable?: unknown; retryAfterMs?: unknown };
    if (retryable !== true || this.initRetryTimer) return;
    const delay = typeof retryAfterMs === "number" && retryAfterMs > 0 ? retryAfterMs : SERVICE_CONFIG.INIT_RETRY_DELAY_MS;
    this.initRetryTimer = setTimeout(() => {
      this.initRetryTimer = null;
      void this.initialize();
    }, delay);
    this.initRetryTimer.unref?.();
  }

  /**
   * Get the current cached dashboard snapshot.
   *
   * @returns A shallow copy of the current {@link DashboardSnapshot}.
   */
  getSnapshot(): DashboardSnapshot {
    return structuredClone(this.cache);
  }

  /**
   * Get buffered events since a given sequence number.
   *
   * @param sinceSeq - Sequence number after which to return events.
   * @returns An object containing the matching events and the latest sequence number.
   */
  getEventsSince(sinceSeq: number): {
    events: (EventFrame & { seq: number })[];
    latestSeq: number;
  } {
    const events = this.eventBuffer
      .filter((e) => ((e as EventFrame & { seq: number }).seq ?? 0) > sinceSeq)
      .map((e) => e as EventFrame & { seq: number });
    return { events, latestSeq: this.eventSeq };
  }

  /**
   * Subscribe to real-time events for SSE forwarding. Returns unsubscribe function.
   *
   * @param listener - Callback invoked for each buffered {@link EventFrame}.
   * @returns An unsubscribe function that removes the listener.
   */
  onEvent(listener: ServerEventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  /**
   * Subscribe to snapshot-updated notifications. Fires after each successful
   * {@link refreshData} cycle so SSE clients can push a `snapshot-updated`
   * event to the browser.
   *
   * @param listener - Callback invoked when a fresh snapshot is available.
   * @returns An unsubscribe function that removes the listener.
   */
  onSnapshotUpdated(listener: SnapshotUpdatedListener): () => void {
    this.snapshotListeners.add(listener);
    return () => {
      this.snapshotListeners.delete(listener);
    };
  }

  /** Current gateway connection state. */
  get connectionState(): ConnectionState {
    return this.cache.connectionState;
  }

  // --- Internal ---

  /** Handle special gateway events that drive dedicated UI surfaces (banners, state). */
  private handleGatewayEvent(event: EventFrame): void {
    if (event.event === "update.available") {
      const payload = event.payload as Record<string, unknown> | undefined;
      if (
        payload &&
        typeof payload.latestVersion === "string" &&
        typeof payload.currentVersion === "string"
      ) {
        this.cache.updateAvailable = {
          currentVersion: payload.currentVersion,
          latestVersion: payload.latestVersion,
          channel:
            typeof payload.channel === "string" ? payload.channel : "stable",
        };
      }
    } else if (event.event === "shutdown") {
      const payload = event.payload as Record<string, unknown> | undefined;
      this.cache.shutdown = {
        reason:
          typeof payload?.reason === "string" ? payload.reason : "shutdown",
        ...(typeof payload?.restartExpectedMs === "number"
          ? { restartExpectedMs: payload.restartExpectedMs }
          : {}),
      };
    } else if (event.event === "health" || event.event === "tick") {
      // Clear shutdown banner when gateway is alive again
      if (this.cache.shutdown) {
        this.cache.shutdown = null;
      }
    } else if (event.event === "progressCard.changed") {
      // Card payload shape varies across gateway builds (unverified) — do NOT
      // patch the cache from the event payload. Invalidation-only: schedule a
      // debounced re-fetch so the next refresh pulls the authoritative card
      // via `progressCard.get`.
      this.scheduleInvalidation();
    } else if (event.event === "sessions.changed") {
      this.applyActiveRunIdsDelta(event.payload);
    }
  }

  /**
   * Track which sessions are running from a `sessions.changed` event.
   * `cache.activeRunIds` holds SESSION KEYS with an active run.
   *
   * - OpenClaw ≥ 2026.9.5: keyed events carry the row in `payload.session`.
   *   Its `hasActiveRun` (authoritative), or failing that a present
   *   `activeRunIds` array (empty = idle), sets that one key. `null` or an
   *   omitted field means "unknown / unchanged": keep the cached state.
   * - Rowless or keyless events are invalidations; the debounced refresh that
   *   every event schedules re-derives activity from `sessions.list`.
   * - Legacy (≤ 2026.9.4): a top-level `activeRunIds` array of session keys
   *   replaces the set; top-level `null` clears it.
   */
  private applyActiveRunIdsDelta(payload: unknown): void {
    if (typeof payload !== "object" || payload === null) return;
    const record = payload as Record<string, unknown>;

    if (typeof record.session === "object" && record.session !== null) {
      const row = record.session as Record<string, unknown>;
      const key = typeof row.key === "string" ? row.key : record.sessionKey;
      const running = isSessionRunning(row);
      if (typeof key !== "string" || running === undefined) return;
      const others = this.cache.activeRunIds.filter((k) => k !== key);
      this.cache.activeRunIds = running ? [...others, key] : others;
      return;
    }

    if (!("activeRunIds" in record)) return;
    const value = record.activeRunIds;
    if (value === null) {
      this.cache.activeRunIds = [];
    } else if (Array.isArray(value)) {
      this.cache.activeRunIds = value.filter(
        (id): id is string => typeof id === "string",
      );
    }
  }

  /** Push an event into the ring buffer and notify SSE listeners. */
  private pushEvent(event: EventFrame): void {
    this.eventSeq += 1;
    const stamped = { ...event, seq: this.eventSeq };
    this.eventBuffer.push(stamped);
    if (this.eventBuffer.length > SERVICE_CONFIG.MAX_EVENTS) {
      this.eventBuffer = this.eventBuffer.slice(-SERVICE_CONFIG.MAX_EVENTS);
    }
    for (const listener of this.eventListeners) {
      try {
        listener(stamped);
      } catch {
        /* swallow listener errors */
      }
    }
  }

  /** Schedule a debounced cache invalidation (re-fetch) after receiving events. */
  private scheduleInvalidation(): void {
    if (this.invalidationTimer) return;
    this.invalidationTimer = setTimeout(() => {
      this.invalidationTimer = null;
      void this.refreshData();
    }, SERVICE_CONFIG.EVENT_INVALIDATION_DEBOUNCE_MS);
  }

  /** Schedule periodic polling as a reconciliation fallback. */
  private scheduleRefresh(): void {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    this.refreshTimer = setInterval(() => {
      void this.refreshData();
    }, SERVICE_CONFIG.REFRESH_INTERVAL_MS);
  }

  /**
   * Safely apply a normalizer to raw RPC data, logging and swallowing errors.
   * Each normalizer runs independently so one failure cannot block others.
   *
   * @param label - Human-readable label for error logging (e.g. "status").
   * @param raw - Raw RPC response data (null if the RPC call failed).
   * @param normalizer - Normalizer function to apply to the raw data.
   * @returns The normalized result, or `undefined` if `raw` is null or the normalizer throws.
   */
  private safeNormalize<T>(
    label: string,
    raw: unknown,
    normalizer: (data: unknown) => T,
  ): T | undefined {
    if (!raw) return undefined;
    try {
      return normalizer(raw);
    } catch (err) {
      console.warn(`[clawsprawl:server] normalizer "${label}" failed:`, err);
      return undefined;
    }
  }

  /**
   * Is an RPC method advertised by the connected gateway?
   *
   * Reads `hello-ok.features.methods` from the last successful handshake.
   * When disconnected (no handshake yet) every method is treated as
   * unavailable so calls resolve null immediately instead of erroring.
   */
  private canCall(method: string): boolean {
    if (this.client.connectionState !== "connected") return false;
    return (
      UNADVERTISED_READ_METHODS.has(method) ||
      (this.client.availableMethods?.includes(method) ?? false)
    );
  }

  /**
   * Call an RPC only when the gateway advertises it; otherwise resolve null
   * (identical to a failed call, so normalizers/panels treat it as absent).
   * Gate on the advertised surface so panels degrade gracefully against
   * gateways that lack a method instead of logging a per-refresh error.
   *
   * Structured FORBIDDEN/MISSING_SCOPE rejections (gateway ≥ 2026.9.3) are
   * captured as per-method scope hints so panels can render "requires scope
   * X" instead of an unexplained blank.
   *
   * @param method - RPC method name to invoke.
   * @param params - Optional RPC params (e.g. `{ sessionKey }` for per-key
   *   fetches like `progressCard.get`). Passed through verbatim.
   * @returns The raw response payload, or null when unavailable/failed.
   */
  private callIfAvailable(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<unknown> {
    if (!this.canCall(method)) return Promise.resolve(null);
    return this.client
      .call(method, params)
      .catch((err: Error & { code?: string; missingScopes?: string[] }) => {
        if (
          err.code === "FORBIDDEN" &&
          Array.isArray(err.missingScopes) &&
          err.missingScopes.length > 0
        ) {
          this.scopeHints = this.scopeHints.filter(
            (hint) => hint.method !== method,
          );
          this.scopeHints.push({
            method,
            missingScopes: [...err.missingScopes],
          });
        }
        return null;
      });
  }

  /** Notify all snapshot listeners that a fresh snapshot is available. */
  private notifySnapshotUpdated(): void {
    for (const listener of this.snapshotListeners) {
      try {
        listener();
      } catch {
        /* swallow listener errors */
      }
    }
  }

  /**
   * Pick the top-N session keys for per-key fetches (e.g. progress cards).
   *
   * Ordered by most recent session-detail activity (`lastActivityAt`) when
   * session details are available; falls back to the first N `sessions.list`
   * keys (gateway order) otherwise.
   */
  private topSessionKeys(limit: number): string[] {
    const details = this.cache.sessionDetails ?? [];
    if (details.length > 0) {
      return [...details]
        .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))
        .slice(0, limit)
        .map((d) => d.key);
    }
    return this.cache.sessions.slice(0, limit).map((session) => session.key);
  }

  /** Fetch all dashboard data via RPC calls. */
  private async refreshData(): Promise<void> {
    if (this.client.connectionState !== "connected") return;
    if (this.refreshInFlight) {
      // Events that land mid-refresh may postdate the RPCs already answered.
      this.refreshPending = true;
      return;
    }

    this.refreshInFlight = true;

    try {
      // Parallel RPC fetches — all data comes from the gateway WebSocket.
      // callIfAvailable gates on the gateway-advertised method surface so a
      // gateway lacking a method yields null (absent panel data) instead of
      // an error log every refresh.
      const [
        status,
        agents,
        sessions,
        cronJobs,
        cronRuns,
        models,
        health,
        presence,
        usageCost,
        usageStatus,
        toolsCatalog,
        skillsStatus,
        channelsStatus,
        cronScheduler,
        memoryStatus,
        configData,
        fileStatus,
      ] = await Promise.all([
        this.callIfAvailable("status"),
        this.callIfAvailable("agents.list"),
        this.callIfAvailable("sessions.list"),
        this.callIfAvailable("cron.list"),
        this.callIfAvailable("cron.runs"),
        this.callIfAvailable("models.list"),
        this.callIfAvailable("health"),
        this.callIfAvailable("system-presence"),
        this.callIfAvailable("usage.cost"),
        this.callIfAvailable("usage.status"),
        this.callIfAvailable("tools.catalog"),
        this.callIfAvailable("skills.status"),
        this.callIfAvailable("channels.status"),
        this.callIfAvailable("cron.status"),
        this.callIfAvailable("doctor.memory.status"),
        this.callIfAvailable("config.get"),
        this.callIfAvailable("agents.files.list"),
      ]);

      // Each normalizer is wrapped individually so one failure cannot block
      // others from caching their results. This is critical for resilience
      // against unexpected gateway response shapes.
      const nStatus = this.safeNormalize("status", status, (d) =>
        normalizeStatus(d as Record<string, unknown>),
      );
      const nAgents = this.safeNormalize("agents", agents, normalizeAgents);
      const nSessions = this.safeNormalize(
        "sessions",
        sessions,
        normalizeSessions,
      );
      const nCronJobs = this.safeNormalize(
        "cronJobs",
        cronJobs,
        normalizeCronJobs,
      );
      const nCronRuns = this.safeNormalize(
        "cronRuns",
        cronRuns,
        normalizeCronRuns,
      );
      const nModels = this.safeNormalize("models", models, normalizeModels);
      const nHealth = this.safeNormalize("health", health, (d) =>
        normalizeHealth(d as Record<string, unknown>),
      );
      const nPresence = this.safeNormalize(
        "presence",
        presence,
        normalizePresence,
      );
      const nUsageCost = this.safeNormalize(
        "usageCost",
        usageCost,
        normalizeUsageCost,
      );
      const nUsageStatus = this.safeNormalize(
        "usageStatus",
        usageStatus,
        normalizeUsageStatus,
      );
      const nToolsCatalog = this.safeNormalize(
        "toolsCatalog",
        toolsCatalog,
        normalizeToolsCatalog,
      );
      const nSkillsStatus = this.safeNormalize(
        "skillsStatus",
        skillsStatus,
        normalizeSkillsStatus,
      );
      const nChannelsStatus = this.safeNormalize(
        "channelsStatus",
        channelsStatus,
        normalizeChannelsStatus,
      );
      const nCronScheduler = this.safeNormalize(
        "cronScheduler",
        cronScheduler,
        normalizeCronScheduler,
      );
      const nMemoryStatus = this.safeNormalize(
        "memoryStatus",
        memoryStatus,
        normalizeMemoryStatus,
      );
      const nConfigData = this.safeNormalize(
        "configData",
        configData,
        normalizeConfigData,
      );
      const nFileStatus = this.safeNormalize(
        "fileStatus",
        fileStatus,
        normalizeFileStatus,
      );

      // Session details derived from sessions.list — no separate RPC needed
      const nSessionDetails = this.safeNormalize(
        "sessionDetails",
        sessions,
        normalizeSessionDetails,
      );

      if (nStatus !== undefined) this.cache.status = nStatus;
      if (nAgents !== undefined) this.cache.agents = nAgents;
      if (nSessions !== undefined) {
        this.cache.sessions = nSessions;
        this.cache.sessionsByAgent = countSessionsByAgent(nSessions);
        // Snapshot rows are authoritative for run activity (`hasActiveRun`);
        // a row whose activity is unknown keeps its previous state rather
        // than reading as idle. Keys no longer listed drop out.
        const wasRunning = new Set(this.cache.activeRunIds);
        this.cache.activeRunIds = nSessions
          .filter((row) => isSessionRunning(row) ?? wasRunning.has(row.key))
          .map((row) => row.key);
      }
      if (nSessionDetails !== undefined)
        this.cache.sessionDetails = nSessionDetails;
      if (nCronJobs !== undefined) this.cache.cronJobs = nCronJobs;
      if (nCronRuns !== undefined) this.cache.cronRuns = nCronRuns;
      if (nModels !== undefined) this.cache.models = nModels;
      if (nHealth !== undefined) this.cache.health = nHealth;
      if (nPresence !== undefined) this.cache.presence = nPresence;
      if (nUsageCost !== undefined) this.cache.usageCost = nUsageCost;
      if (nUsageStatus !== undefined) this.cache.usageStatus = nUsageStatus;
      if (nToolsCatalog !== undefined) this.cache.toolsCatalog = nToolsCatalog;
      if (nSkillsStatus !== undefined) this.cache.skillsStatus = nSkillsStatus;
      if (nChannelsStatus !== undefined)
        this.cache.channelsStatus = nChannelsStatus;
      if (nCronScheduler !== undefined)
        this.cache.cronScheduler = nCronScheduler;
      if (nMemoryStatus !== undefined) this.cache.memoryStatus = nMemoryStatus;
      if (nConfigData !== undefined) this.cache.configData = nConfigData;
      if (nFileStatus !== undefined) this.cache.fileStatus = nFileStatus;

      const now = new Date().toISOString();
      this.cache.lastUpdatedAt = now;
      this.cache.lastSuccessfulSnapshotAt = now;
      this.cache.stale = false;
      // --- Progress cards (agent-scoped, gateway ≥ 2026.9) ---
      // Gate on BOTH the advertised capability and the RPC method, then fetch
      // cards for the top N most-recently-active session keys in parallel.
      // Absent capability/method (or per-key failure) leaves the previous
      // cached cards untouched — panels degrade to stale-then-absent.
      const capabilities = this.client.helloOk?.features?.capabilities;
      if (
        hasCapability(capabilities, PROGRESS_CARD_CAPABILITY) &&
        hasMethod(this.client.helloOk, PROGRESS_CARD_METHOD)
      ) {
        const sessionKeys = this.topSessionKeys(PROGRESS_CARD_FETCH_LIMIT);
        const fetched = await Promise.all(
          sessionKeys.map(async (sessionKey) => {
            const raw = await this.callIfAvailable(PROGRESS_CARD_METHOD, {
              sessionKey,
            });
            return this.safeNormalize("progressCard", raw, (d) =>
              normalizeProgressCard(d, sessionKey),
            );
          }),
        );
        const cards: Record<string, ProgressCard> = {};
        for (const card of fetched) {
          if (card) cards[card.sessionKey] = card;
        }
        this.cache.progressCards = cards;
      }

      // --- Phase 3 read-only panels (gateway ≥ 2026.9) ---
      // Gated individually by callIfAvailable on the advertised method
      // surface; absent methods yield null → panels render empty state.
      const [
        usageTimeseries,
        nodeFleet,
        stability,
        auditTimeline,
        configSchema,
        skillProposals,
      ] = await Promise.all([
        this.callIfAvailable("sessions.usage.timeseries"),
        this.callIfAvailable("node.list"),
        this.callIfAvailable("diagnostics.stability"),
        this.callIfAvailable("audit.activity.list"),
        this.callIfAvailable("config.schema"),
        this.callIfAvailable("skills.proposals.list"),
      ]);

      const nUsageTimeseries = this.safeNormalize(
        "usageTimeseries",
        usageTimeseries,
        normalizeUsageTimeseries,
      );
      const nNodeFleet = this.safeNormalize(
        "nodeFleet",
        nodeFleet,
        normalizeNodeFleet,
      );
      const nStability = this.safeNormalize(
        "stability",
        stability,
        normalizeStability,
      );
      const nAuditTimeline = this.safeNormalize(
        "auditTimeline",
        auditTimeline,
        normalizeAuditTimeline,
      );
      const nConfigSchema = this.safeNormalize(
        "configSchema",
        configSchema,
        normalizeConfigSchema,
      );
      const nSkillProposals = this.safeNormalize(
        "skillProposals",
        skillProposals,
        normalizeSkillProposals,
      );

      if (nUsageTimeseries !== undefined)
        this.cache.usageTimeseries = nUsageTimeseries;
      if (nNodeFleet !== undefined) this.cache.nodeFleet = nNodeFleet;
      if (nStability !== undefined) this.cache.stability = nStability;
      if (nAuditTimeline !== undefined)
        this.cache.auditTimeline = nAuditTimeline;
      if (nConfigSchema !== undefined) this.cache.configSchema = nConfigSchema;
      if (nSkillProposals !== undefined)
        this.cache.skillProposals = nSkillProposals;

      // Publish hints captured during THIS refresh (after the last RPC, so the
      // admin-scope phase-3 calls count), then reset for the next: a hint that
      // stops appearing means the scope issue was resolved.
      this.cache.scopeHints = [...this.scopeHints];
      this.scopeHints = [];

      this.notifySnapshotUpdated();
    } catch (err) {
      console.warn("[clawsprawl:server] data refresh failed:", err);
      this.cache.stale = true;
    } finally {
      this.refreshInFlight = false;
      if (this.refreshPending) {
        this.refreshPending = false;
        void this.refreshData();
      }
    }
  }

  /** Tear down all connections, timers, and listeners. Call on server shutdown. */
  destroy(): void {
    if (this.initRetryTimer) {
      clearTimeout(this.initRetryTimer);
      this.initRetryTimer = null;
    }
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.invalidationTimer) {
      clearTimeout(this.invalidationTimer);
      this.invalidationTimer = null;
    }
    this.client.disconnect();
    this.snapshotListeners.clear();
    this.eventListeners.clear();
    _instance = null;
    this.initialized = false;
  }
}

// ---------------------------------------------------------------------------
// Singleton instance
// ---------------------------------------------------------------------------

let _instance: GatewayServerService | null = null;

/**
 * Get the global server-side gateway service singleton.
 * Creates the instance on first call. Call {@link initializeService} to
 * start the gateway connection.
 *
 * @returns The singleton {@link GatewayServerService} instance.
 */
export function getServerService(): GatewayServerService {
  if (!_instance) {
    _instance = new GatewayServerService();
  }
  return _instance;
}

/**
 * Initialize the server-side gateway connection.
 * Safe to call multiple times — only the first call connects.
 *
 * @returns A promise that resolves with the initialized {@link GatewayServerService} singleton.
 */
export async function initializeService(): Promise<GatewayServerService> {
  const service = getServerService();
  await service.initialize();
  return service;
}

/** Reset the singleton for tests or forced re-initialization. */
export function resetServerService(): void {
  if (_instance) {
    _instance.destroy();
  }
  _instance = null;
}
