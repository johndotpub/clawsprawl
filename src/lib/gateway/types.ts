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
  /** When ClawSprawl received the event (epoch ms). */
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
  /** Build provenance (OpenClaw >= 2026.11.10). */
  commit?: string;
  builtAt?: string;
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

/** Initial state snapshot included in the HelloOk handshake response. */
export interface Snapshot {
  presence?: unknown[];
  health?: unknown;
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
  deviceTokens?: Array<{ deviceToken: string; role: string; scopes: string[]; issuedAtMs: number }>;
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
  /** Replaces the retired `canvasHostUrl` (OpenClaw >= 2026.9.7). */
  pluginSurfaceUrls?: Record<string, string>;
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
  /** Timeout for connection + handshake in ms. Defaults to 30000 (the gateway's own deadline). */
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
