import { formatTokenCount } from '../adapters';

/** Rows are divided by the list (`.data-list`), not boxed individually. */
const ROW = 'data-row';
const FLEX = 'flex flex-wrap items-center gap-2';
const FLEX_STACK = 'flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center';

/** Maximum sessions rendered before showing an overflow row. */
export const SESSION_DISPLAY_LIMIT = 50;

/** Escape untrusted values for safe HTML injection. */
export function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function span(cls: string, text: string): string {
  return `<span class="${cls}">${escapeHtml(text)}</span>`;
}

export function label(text: string): string { return span('font-medium text-terminal-text', text); }
export function tag(text: string): string { return span('text-terminal-cyan', text); }
export function muted(text: string): string { return span('text-terminal-muted', text); }

/**
 * Shape glyph per tone so status never relies on color alone (Ember and Mono
 * collapse ok/warn/accent into similar hues).
 */
const STATUS_GLYPH = { ok: "●", warn: "▲", error: "■", muted: "○" } as const;

/** Render a semantic status pill: glyph + word, colored by tone. */
export function badge(status: keyof typeof STATUS_GLYPH, text: string): string {
  // Text is often a raw gateway string (task/session/audit status), so escape
  // it like every other chip helper. No role="status": a live region per pill
  // floods screen readers on every refresh (one announcer lives in the header).
  return `<span class="status-badge status-${status}"><span aria-hidden="true">${STATUS_GLYPH[status]}</span>${escapeHtml(text)}</span>`;
}

/** Wrap row children in the canonical dashboard row container. */
export function row(children: string[], layout: 'flex' | 'stack' = 'flex'): string {
  const cls = layout === 'stack' ? FLEX_STACK : FLEX;
  return `<li class="${ROW}"><div class="${cls}">${children.join('')}</div></li>`;
}

/** Render a row with a secondary detail line beneath the chip row. */
export function rowWithDetail(children: string[], detail: string): string {
  return `<li class="${ROW}"><div class="${FLEX}">${children.join('')}</div>${detail}</li>`;
}

const EMPTY_ROW_OPEN = '<li class="empty-row">';

/** Render a muted empty-state row for panels with no data. */
export function emptyRow(message: string): string {
  return `${EMPTY_ROW_OPEN}${escapeHtml(message)}</li>`;
}

/** Whether a renderer returned only its empty state. */
export function isEmptyRow(html: string): boolean {
  return html.startsWith(EMPTY_ROW_OPEN);
}

/**
 * Inline SVG sparkline (no chart library). Scales values to a 100x24 box and
 * strokes with `currentColor`, so it follows the active theme token.
 */
export function sparkline(values: number[], ariaLabel: string): string {
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  const points = values
    .map((value, i) => `${(i * step).toFixed(1)},${(22 - (value / max) * 20).toFixed(1)}`)
    .join(" ");
  return `<svg class="sparkline" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(ariaLabel)}"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

/**
 * Display time for an event: the gateway's `payload.ts`, else the client
 * receive time. Never the frame `seq`, which is a counter, not epoch ms
 * (it rendered as 1970).
 */
export function extractTimestamp(payload: Record<string, unknown>, receivedAt?: number): string {
  const tsValue = typeof payload.ts === 'number' ? payload.ts : receivedAt;
  return typeof tsValue === 'number' ? new Date(tsValue).toLocaleTimeString() : 'now';
}

/** Truncate long strings with an ellipsis suffix. */
export function truncate(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) + '…' : value;
}

/**
 * Format epoch-ms as a compact relative string: `5m ago` for the past,
 * `in 5m` for the future (next cron wake, quota reset). Sub-second future
 * skew (server clock slightly ahead) reads `just now`.
 */
export function formatAge(epochMs: number): string {
  const deltaMs = Date.now() - epochMs;
  if (deltaMs < 0 && deltaMs > -1000) return 'just now';
  const seconds = Math.floor(Math.abs(deltaMs) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const span =
    seconds < 60 ? `${seconds}s` : minutes < 60 ? `${minutes}m` : hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
  return deltaMs >= 0 ? `${span} ago` : `in ${span}`;
}

/** Format context-window token counts for model rows. */
export function formatContextWindow(tokens: number | undefined): string {
  if (tokens === undefined || tokens === 0) return 'n/a';
  return formatTokenCount(tokens, true);
}

/** Format agent model value from either string or `{ primary }` object. */
export function formatAgentModel(model: unknown): string {
  if (typeof model === 'string') return model;
  if (typeof model === 'object' && model !== null) {
    const m = model as Record<string, unknown>;
    if (typeof m.primary === 'string') return m.primary;
  }
  return 'n/a';
}

/** Render loading skeleton rows for panel placeholders. */
export function renderSkeletonRows(count = 3): string {
  return Array.from({ length: count })
    .map(() => '<li class="skeleton-row" aria-label="Loading"></li>')
    .join('');
}

/**
 * Bucket gateway event names into semantic filter categories for the Activity Feed.
 *
 * Covers all 31 event types in the OpenClaw gateway `GATEWAY_EVENTS` registry plus
 * the dynamic `update.available` and the targeted broadcasts `chat.send_timing` /
 * `chat.side_result`. Uses a lookup table for DRY maintainability — add new event
 * families by extending the table, not the if-else chain.
 *
 * @see docs/heredoc-api-sourcecode.md for the complete event-types table.
 */
const EVENT_BUCKET_TABLE: ReadonlyArray<readonly [RegExp, string]> = [
  // Unrestricted / transport
  [/^connect\.challenge$/, 'handshake'],
  [/^tick$/, 'heartbeat'],
  [/^heartbeat$/, 'heartbeat'],
  [/^health$/, 'health'],
  [/^presence$/, 'presence'],
  [/^node\.presence$/, 'presence'],
  [/^node\.presence\.alive$/, 'presence'],
  [/^node\.presence\.activity$/, 'presence'],
  [/^shutdown$/, 'shutdown'],
  [/^gateway\.suspension$/, 'shutdown'],
  [/^update\.available$/, 'update'],
  [/^payload\.large$/, 'payload'],
  // operator.read — config / catalog invalidations
  [/^config\.changed$/, 'config'],
  [/^skills\.changed$/, 'config'],
  // OpenClaw 2026.9.5 to 2026.11.10 invalidations
  [/^models\.snapshot$/, 'config'],
  [/^plugins\.changed$/, 'config'],
  [/^agent\.identity\.changed$/, 'config'],
  // operator.read
  [/^cron$/, 'cron'],
  [/^cron\.inventory\.changed$/, 'cron'],
  [/^sessions\.changed$/, 'session'],
  [/^session\.message$/, 'message'],
  [/^session\.operation$/, 'session'],
  [/^session\.tool$/, 'tool'],
  [/^session\.approval$/, 'permission'],
  [/^session\.observer$/, 'session'],
  [/^sessions\.processes\.changed$/, 'session'],
  // Session reset/replace/delete notice (not a gateway shutdown).
  [/^socket\.drain$/, 'session'],
  [/^progressCard\.changed$/, 'session'],
  [/^board\./, 'session'],
  [/^agent$/, 'agent'],
  [/^chat$/, 'message'],
  [/^chat\.send_timing$/, 'latency'],
  [/^chat\.side_result$/, 'message'],
  [/^talk\.event$/, 'voice'],
  [/^voicewake\.changed$/, 'config'],
  [/^voicewake\.routing\.changed$/, 'config'],
  // operator.approvals
  [/^exec\.approval\./, 'permission'],
  [/^plugin\.approval\./, 'permission'],
  // operator.pairing
  [/^node\.pair\./, 'pairing'],
  [/^device\.pair\./, 'pairing'],
  // other broadcasts
  [/^node\.invoke\.request$/, 'node'],
  [/^talk\.mode$/, 'voice'],
  // connection-scoped operator terminal stream (operator.admin)
  [/^terminal\./, 'node'],
  // Fallback prefix matches (must be after specific entries)
  [/^session\./, 'session'],
  // File events (gateway-emitted, not in GATEWAY_EVENTS but historically handled)
  [/^file\./, 'file'],
  // Message flow events (gateway-emitted)
  [/^message\./, 'message'],
];

/** All valid event bucket names — used to derive the default filter set in bootstrap. */
export const EVENT_BUCKETS = [
  'cron', 'heartbeat', 'health', 'presence', 'session', 'tool', 'message',
  'permission', 'file', 'config', 'voice', 'agent', 'shutdown', 'update',
  'payload', 'pairing', 'node', 'latency', 'handshake', 'other',
] as const;

export type EventBucket = typeof EVENT_BUCKETS[number];

/** Bucket gateway event names for Activity Feed filter chips. */
export function eventBucket(name: string): string {
  for (const [pattern, bucket] of EVENT_BUCKET_TABLE) {
    if (pattern.test(name)) return bucket;
  }
  return 'other';
}

/** Render optional channel error detail line. */
export function channelErrorDetail(lastError: string | null | undefined): string {
  return lastError
    ? `<p class="mt-1 text-terminal-error">${escapeHtml(lastError)}</p>`
    : '';
}
