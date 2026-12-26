/**
 * Server-side gateway service singleton.
 *
 * Holds one WebSocket connection to the OpenClaw gateway, caches normalized
 * RPC results, and fans gateway events out to browser SSE streams. The
 * gateway token stays in this process: browsers only talk to our API routes.
 *
 * @module server-service
 */
import * as normalize from "../dashboard/adapters";
import { describeEvent, type FeedEvent } from "../dashboard/events";
import { startAlerts } from "../server/alerts";
import { emptySnapshot, type DashboardSnapshot, type ScopeHint } from "../dashboard/snapshot";
import { GatewayClient } from "./client";
import { CLIENT_VERSION, MIN_PROTOCOL_VERSION } from "./protocol";
import type { EventFrame, HelloOk } from "./types";

interface ReadRpc {
  method: string;
  field: keyof DashboardSnapshot;
  normalize: (raw: unknown) => unknown;
  params?: Record<string, unknown>;
  /** Served by the gateway but missing from `features.methods`. */
  unlisted?: boolean;
}

/**
 * Every read RPC the dashboard polls. Adding a data source is one row here
 * plus its field in snapshot.ts.
 *
 * Fast reads describe what is happening now and re-run on gateway events.
 * Slow reads are inventories, or calls the gateway takes seconds to answer
 * (`doctor.memory.status` was measured at 3.5 to 4.4 s); they run on the
 * interval only, so they can never hold up live panels.
 */
export const FAST_READS: ReadRpc[] = [
  { method: "status", field: "status", normalize: normalize.normalizeStatus },
  { method: "health", field: "health", normalize: normalize.normalizeHealth },
  { method: "channels.status", field: "channels", normalize: normalize.normalizeChannels },
  { method: "agents.list", field: "agents", normalize: normalize.normalizeAgents },
  // The gateway returns 100 rows unless asked for more.
  { method: "sessions.list", field: "sessions", normalize: normalize.normalizeSessions, params: { limit: 500 } },
  { method: "cron.list", field: "cronJobs", normalize: normalize.normalizeCronJobs, params: { includeDisabled: true, limit: 200 } },
  { method: "cron.runs", field: "jobRuns", normalize: normalize.normalizeJobRuns, params: { scope: "all", view: "summary", limit: 200 } },
  { method: "cron.status", field: "scheduler", normalize: normalize.normalizeScheduler },
  { method: "system.info", field: "system", normalize: normalize.normalizeSystem },
  { method: "diagnostics.lanes", field: "lanes", normalize: normalize.normalizeLanes },
  { method: "system-presence", field: "presence", normalize: normalize.normalizePresence },
  { method: "node.list", field: "nodes", normalize: normalize.normalizeNodes },
  { method: "audit.activity.list", field: "audit", normalize: normalize.normalizeAudit },
];

export const SLOW_READS: ReadRpc[] = [
  { method: "systems.history", field: "systemHistory", normalize: normalize.normalizeSystemHistory, params: { windowMs: 6 * 60 * 60 * 1000 } },
  { method: "usage.cost", field: "usage", normalize: normalize.normalizeUsage, params: { agentScope: "all" } },
  { method: "sessions.usage", field: "breakdown", normalize: normalize.normalizeBreakdown, params: { range: "30d", agentScope: "all", sort: "cost", sortDirection: "desc", limit: 10 }, unlisted: true },
  { method: "usage.status", field: "quotas", normalize: normalize.normalizeQuotas },
  { method: "models.list", field: "models", normalize: normalize.normalizeModels },
  { method: "models.authStatus", field: "modelAuth", normalize: normalize.normalizeModelAuth },
  { method: "mcp.authStatus", field: "mcpAuth", normalize: normalize.normalizeMcpAuth },
  { method: "tools.catalog", field: "tools", normalize: normalize.normalizeTools },
  { method: "skills.status", field: "skills", normalize: normalize.normalizeSkills },
  { method: "doctor.memory.status", field: "memory", normalize: normalize.normalizeMemory },
  { method: "backup.status", field: "backups", normalize: normalize.normalizeBackups },
];

/** Keepalives and streaming output: no reason to re-read state. */
const NO_REFRESH = /^(tick$|heartbeat$|chat$|agent$|model-run-output$|terminal\.|session\.(typing|narration|reaction)$|talk\.|ui\.command$|plugins\.install\.progress$)/;

export const SERVICE_CONFIG = {
  /** Reconciliation interval for every read. Events drive the fast ones in between. */
  REFRESH_INTERVAL_MS: 60_000,
  /** Events arriving within this window share one refresh. */
  EVENT_DEBOUNCE_MS: 1_000,
  /** Retry delay after a failed first connect without `retryAfterMs`. */
  INIT_RETRY_DELAY_MS: 5_000,
  /** Least time between refreshes while events keep coming. */
  EVENT_REFRESH_GAP_MS: 5_000,
  /** Longest a request waits for the first connect. */
  FIRST_REQUEST_WAIT_MS: 1_500,
  /** Events kept for replay when an operator opens the page. */
  MAX_EVENTS: 200,
  DEFAULT_GATEWAY_URL: "ws://localhost:18789/ws",
  FALLBACK_GATEWAY_URL: "ws://127.0.0.1:18789/ws",
  /** Sent as the WebSocket `Origin`; nothing is fetched from it. */
  DEFAULT_GATEWAY_HTTP_URL: "http://127.0.0.1:18789",
} as const;

function parseList(value: string | undefined): string[] | undefined {
  const items = (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  return items.length > 0 ? items : undefined;
}

/**
 * `OPENCLAW_GATEWAY_MAX_PROTOCOL`: opt in to a newer wire protocol without a
 * code change. Anything below the minimum, or not a number, is ignored.
 */
export function parseMaxProtocol(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isSafeInteger(parsed) && parsed >= MIN_PROTOCOL_VERSION ? parsed : undefined;
}

/** PEM keys fit on one env line as `\n` escapes; turn them back into newlines. */
function readPem(value: string | undefined): string | undefined {
  return value?.replaceAll("\\n", "\n");
}

/** What the operator should do about a failed connect. Shown in the operator view. */
export function describeConnectError(err: unknown): { code: string; hint: string } {
  const error = (err ?? {}) as { code?: unknown; message?: unknown; details?: { code?: unknown; requestId?: unknown } };
  const code = [error.details?.code, error.code].find((c): c is string => typeof c === "string") ?? "CONNECT_FAILED";
  const requestId = typeof error.details?.requestId === "string" ? error.details.requestId : "<requestId>";
  const hints: Record<string, string> = {
    DEVICE_IDENTITY_REQUIRED: "The gateway needs a paired device. Run `npm run setup:device`, set the printed variables, then restart.",
    PAIRING_REQUIRED: `Approve this dashboard on the gateway host: \`openclaw devices approve ${requestId}\`.`,
    OPERATOR_ACCESS_DENIED: "This device has no operator role. Ask a gateway admin to grant operator.read.",
    PROTOCOL_MISMATCH: "Unset CLAWSPRAWL_CLIENT_ID and CLAWSPRAWL_CLIENT_MODE. If they are unset, this gateway needs a different ClawSprawl version.",
    GATEWAY_UNAVAILABLE: "Nothing answered at OPENCLAW_GATEWAY_WS_URL. Is the gateway running?",
  };
  const message = typeof error.message === "string" ? error.message : "The gateway refused the connection.";
  return { code, hint: hints[code] ?? message };
}

export type ServerEventListener = (event: FeedEvent) => void;
export type SnapshotUpdatedListener = () => void;

/** Call every listener; one that throws must not stop the others. */
function emit<T extends unknown[]>(listeners: Set<(...args: T) => void>, ...args: T): void {
  for (const listener of listeners) {
    try {
      listener(...args);
    } catch (err) {
      console.warn("[clawsprawl:server] listener failed:", err);
    }
  }
}

export class GatewayServerService {
  private readonly client: GatewayClient;
  private readonly cache = emptySnapshot();
  private readonly eventListeners = new Set<ServerEventListener>();
  private readonly snapshotListeners = new Set<SnapshotUpdatedListener>();
  /** Methods refused for lack of a scope, by method. Cleared when a call succeeds. */
  private readonly scopeHints = new Map<string, ScopeHint>();
  /** Methods whose last call failed, so a standing failure is logged once. */
  private readonly failing = new Set<string>();
  /** Tiers with a refresh running, and whether another was requested meanwhile. */
  private readonly inFlight = new Map<ReadRpc[], { again: boolean }>();
  private events: FeedEvent[] = [];
  /** Starts at the clock, so numbers keep rising across a server restart. */
  private eventSeq = Date.now();
  private refreshTimer?: ReturnType<typeof setInterval>;
  private lastEventRefreshAt = 0;
  private debounceTimer?: ReturnType<typeof setTimeout>;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private initialized = false;
  /** The first connect attempt, shared by every caller. */
  private started?: Promise<void>;

  constructor() {
    const env = process.env;
    this.client = new GatewayClient({
      url: env.OPENCLAW_GATEWAY_WS_URL ?? SERVICE_CONFIG.DEFAULT_GATEWAY_URL,
      // Only for the built-in default (`localhost` may resolve to IPv6). Never
      // for a configured gateway: that would send its token somewhere else.
      fallbackUrl: env.OPENCLAW_GATEWAY_WS_URL ? undefined : SERVICE_CONFIG.FALLBACK_GATEWAY_URL,
      token: env.OPENCLAW_GATEWAY_TOKEN || undefined,
      // Do NOT use `openclaw-control-ui`: the gateway then requires our build
      // id to match its own bundled UI and rejects us with PROTOCOL_MISMATCH.
      clientId: env.CLAWSPRAWL_CLIENT_ID ?? "gateway-client",
      clientMode: env.CLAWSPRAWL_CLIENT_MODE ?? "backend",
      clientVersion: CLIENT_VERSION,
      clientDisplayName: "ClawSprawl Dashboard (SSR)",
      role: "operator",
      scopes: parseList(env.OPENCLAW_GATEWAY_SCOPES),
      reconnect: true,
      onReconnectError: (err) => this.reportConnectError(err),
      origin: env.OPENCLAW_GATEWAY_HTTP_URL ?? SERVICE_CONFIG.DEFAULT_GATEWAY_HTTP_URL,
      deviceId: env.CLAWSPRAWL_DEVICE_ID,
      devicePublicKey: readPem(env.CLAWSPRAWL_DEVICE_PUBLIC_KEY),
      devicePrivateKey: readPem(env.CLAWSPRAWL_DEVICE_PRIVATE_KEY),
      deviceToken: env.CLAWSPRAWL_DEVICE_TOKEN,
      // Advertise only what the dashboard implements.
      caps: ["agent-kind", "tool-events", "session-scoped-events", "usage-refreshing"],
      maxProtocol: parseMaxProtocol(env.OPENCLAW_GATEWAY_MAX_PROTOCOL),
    });

    this.client.onStateChange((state) => {
      this.cache.connectionState = state;
      if (state === "reconnecting") this.cache.reconnectCount += 1;
      if (state === "error") this.cache.errorCount += 1;
      if (state !== "connected") {
        if (this.cache.lastSuccessfulSnapshotAt) this.cache.stale = true;
        // Tell open pages at once: during an outage no refresh will.
        if (this.initialized) emit(this.snapshotListeners);
        return;
      }
      this.cache.reconnectCount = 0;
      // Without this the gateway sends no `sessions.changed` or session messages.
      void this.client.call("sessions.subscribe", {}).catch(() => {});
      // The first connect is owned by connect(); later ones may reach a
      // restarted or upgraded gateway, so re-read everything now.
      if (this.initialized && this.client.helloOk) {
        this.applyHelloOk(this.client.helloOk);
        this.refreshAll();
      }
    });

    this.client.onEvent((event) => {
      this.applyEvent(event);
      this.eventSeq += 1;
      const stamped = { event: event.event, detail: describeEvent(event.payload), seq: this.eventSeq, receivedAt: Date.now() };
      this.events = [...this.events, stamped].slice(-SERVICE_CONFIG.MAX_EVENTS);
      emit(this.eventListeners, stamped);
      if (!NO_REFRESH.test(event.event)) this.scheduleRefresh();
    });
  }

  /** Start once. Resolves after the first attempt; retries run in the background. */
  initialize(): Promise<void> {
    return (this.started ??= this.connect());
  }

  /** A copy of the cached snapshot. */
  getSnapshot(): DashboardSnapshot {
    return structuredClone(this.cache);
  }

  /** Buffered events, oldest first. */
  recentEvents(): readonly FeedEvent[] {
    return this.events;
  }

  /** Subscribe to gateway events. Returns an unsubscribe function. */
  onEvent(listener: ServerEventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** Subscribe to snapshot changes. Returns an unsubscribe function. */
  onSnapshotUpdated(listener: SnapshotUpdatedListener): () => void {
    this.snapshotListeners.add(listener);
    // The first page to open catches up on what events changed meanwhile.
    if (this.initialized && this.snapshotListeners.size === 1) this.scheduleRefresh();
    return () => this.snapshotListeners.delete(listener);
  }

  /** Tear down the connection, timers and listeners. */
  destroy(): void {
    clearInterval(this.refreshTimer);
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    this.initialized = false;
    this.client.disconnect();
    this.snapshotListeners.clear();
    this.eventListeners.clear();
  }

  // --- Connection ---------------------------------------------------------

  private async connect(): Promise<void> {
    try {
      this.applyHelloOk(await this.client.connect());
      this.initialized = true;
      clearInterval(this.refreshTimer);
      this.refreshTimer = setInterval(() => this.refreshAll(), SERVICE_CONFIG.REFRESH_INTERVAL_MS);
      // Only the fast tier gates the first paint; inventories fill in after.
      void this.refresh(SLOW_READS);
      await this.refresh(FAST_READS);
    } catch (err) {
      this.cache.connectionState = "error";
      this.reportConnectError(err);
      this.scheduleRetry(err);
    }
  }

  /** Show operators why connecting failed. Logged once per cause, not per retry. */
  private reportConnectError(err: unknown): void {
    const { code, hint } = describeConnectError(err);
    if (hint !== this.cache.connectionError?.hint) console.warn(`[clawsprawl:server] gateway connect failed: ${code}. ${hint}`);
    this.cache.connectionError = { code, hint };
    emit(this.snapshotListeners);
  }

  /**
   * The client only reconnects after a first success, so the service owns
   * retries until then. Soon if waiting may be all it takes (a restart, or
   * an admin approving the device), otherwise at the refresh interval.
   */
  private scheduleRetry(err: unknown): void {
    const { retryable, retryAfterMs } = (err ?? {}) as { retryable?: unknown; retryAfterMs?: unknown };
    const soon = retryable === true || this.cache.connectionError?.code === "PAIRING_REQUIRED";
    const fallback = soon ? SERVICE_CONFIG.INIT_RETRY_DELAY_MS : SERVICE_CONFIG.REFRESH_INTERVAL_MS;
    const delay = typeof retryAfterMs === "number" && retryAfterMs > 0 ? retryAfterMs : fallback;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), delay);
    this.retryTimer.unref?.();
  }

  /**
   * The handshake describes the gateway we are connected to NOW, so absent
   * values clear the cache: a reconnect never keeps the previous gateway's
   * health or update notice.
   */
  private applyHelloOk(hello: HelloOk): void {
    const { cache } = this;
    cache.connectionError = null;
    cache.serverVersion = hello.server?.version ?? null;
    cache.availableMethods = Array.isArray(hello.features?.methods) ? hello.features.methods : [];
    cache.health = hello.snapshot?.health ? normalize.normalizeHealth(hello.snapshot.health) : null;
    cache.updateAvailable = hello.snapshot?.updateAvailable ?? null;
    cache.shutdown = null;
    this.scopeHints.clear();
  }

  // --- Events -------------------------------------------------------------

  /** Events that change the snapshot directly, ahead of the next refresh. */
  private applyEvent({ event, payload }: EventFrame): void {
    const data = (typeof payload === "object" && payload !== null ? payload : {}) as Record<string, unknown>;
    switch (event) {
      case "update.available":
        // `{ updateAvailable: {...} | null }`; null means we are up to date.
        this.cache.updateAvailable = (data.updateAvailable ?? null) as DashboardSnapshot["updateAvailable"];
        break;
      case "shutdown":
        this.cache.shutdown = {
          reason: typeof data.reason === "string" ? data.reason : "shutdown",
          ...(typeof data.restartExpectedMs === "number" ? { restartExpectedMs: data.restartExpectedMs } : {}),
        };
        emit(this.snapshotListeners);
        break;
      case "health":
      case "tick":
        // Still talking to us, so any announced shutdown is over.
        if (!this.cache.shutdown) break;
        this.cache.shutdown = null;
        emit(this.snapshotListeners);
        break;
      case "sessions.changed":
        this.applySessionActivity(data);
        break;
    }
  }

  /** Flip one session's running flag from the row a `sessions.changed` event carries. */
  private applySessionActivity(data: Record<string, unknown>): void {
    const row = (data.session ?? {}) as Record<string, unknown>;
    const key = row.key ?? data.sessionKey;
    const running = normalize.readRunning(row);
    const session = this.cache.sessions.find((candidate) => candidate.key === key);
    if (session && running !== undefined) session.running = running;
  }

  // --- Refresh ------------------------------------------------------------

  private scheduleRefresh(): void {
    // With no page open, the interval keeps the snapshot fresh enough.
    if (this.snapshotListeners.size === 0) return;
    this.debounceTimer ??= setTimeout(() => {
      this.debounceTimer = undefined;
      this.lastEventRefreshAt = Date.now();
      void this.refresh(FAST_READS);
    }, Math.max(SERVICE_CONFIG.EVENT_DEBOUNCE_MS, this.lastEventRefreshAt + SERVICE_CONFIG.EVENT_REFRESH_GAP_MS - Date.now()));
  }

  private refreshAll(): void {
    void this.refresh(FAST_READS);
    void this.refresh(SLOW_READS);
  }

  /** Re-read one tier. Overlapping requests collapse into one follow-up run. */
  private async refresh(tier: ReadRpc[]): Promise<void> {
    const running = this.inFlight.get(tier);
    if (running) {
      running.again = true;
      return;
    }
    if (this.client.connectionState !== "connected") return;
    const run = { again: false };
    this.inFlight.set(tier, run);
    try {
      const outcomes = await Promise.all(tier.map((rpc) => this.read(rpc)));
      // Only the live panels decide freshness, not the slow inventories. A
      // connected gateway that answers nothing must read as stale.
      if (tier === FAST_READS) {
        this.cache.lastUpdatedAt = new Date().toISOString();
        // The connection may have dropped while these reads were running.
        this.cache.stale = this.client.connectionState !== "connected" || !outcomes.some(Boolean);
        if (!this.cache.stale) this.cache.lastSuccessfulSnapshotAt = this.cache.lastUpdatedAt;
      }
      this.cache.scopeHints = [...this.scopeHints.values()];
      emit(this.snapshotListeners);
    } finally {
      this.inFlight.delete(tier);
    }
    if (run.again) await this.refresh(tier);
  }

  /** Run one read into the cache. Resolves `false` when it produced no data. */
  private async read({ method, field, normalize: toRows, params, unlisted }: ReadRpc): Promise<boolean> {
    const clear = () => Object.assign(this.cache, { [field]: emptySnapshot()[field] });
    if (!unlisted && !this.cache.availableMethods.includes(method)) {
      // Also after a reconnect: never keep rows from a gateway that had it.
      clear();
      return false;
    }
    try {
      const value = toRows(await this.client.call(method, params));
      // `undefined` means "not ready yet": keep what we have.
      if (value !== undefined) Object.assign(this.cache, { [field]: field === "sessions" ? this.keepKnownActivity(value as DashboardSnapshot["sessions"]) : value });
      this.scopeHints.delete(method);
      this.failing.delete(method);
      return true;
    } catch (err) {
      const { code, missingScopes } = err as { code?: string; missingScopes?: string[] };
      if (code === "FORBIDDEN") clear();
      if (code === "FORBIDDEN" && missingScopes?.length) this.scopeHints.set(method, { method, missingScopes: [...missingScopes] });
      if (!this.failing.has(method)) console.warn(`[clawsprawl:server] ${method} failed:`, err instanceof Error ? err.message : err);
      this.failing.add(method);
      return false;
    }
  }

  /** A row that omits its run activity keeps the last known value. */
  private keepKnownActivity(sessions: DashboardSnapshot["sessions"]): DashboardSnapshot["sessions"] {
    const known = new Map(this.cache.sessions.map((session) => [session.key, session.running]));
    return sessions.map((session) => {
      const running = session.running ?? known.get(session.key);
      return running === undefined ? session : { ...session, running };
    });
  }
}

let instance: GatewayServerService | null = null;

/**
 * The process-wide service, started on first use. The first request waits a
 * moment for data; no request waits for a gateway that does not answer.
 */
export async function initializeService(): Promise<GatewayServerService> {
  if (!instance) {
    instance = new GatewayServerService();
    startAlerts(instance);
  }
  await Promise.race([instance.initialize(), new Promise((resolve) => setTimeout(resolve, SERVICE_CONFIG.FIRST_REQUEST_WAIT_MS))]);
  return instance;
}
