/** Activity feed: how gateway events are grouped, filtered and described. */
/**
 * Feed filter groups, first match wins. Prefixes rather than exact names, so
 * new events in a known family land in the right group.
 * Checked against `hello-ok.features.events` of OpenClaw 2026.12.21.
 */
const GROUPS = [
  { id: "approvals", label: "Approvals", match: /approval|^question\.|^task\.suggestion/ },
  { id: "tools", label: "Tools", match: /^session\.tool$|^terminal\.|^ui\.command/ },
  { id: "messages", label: "Messages", match: /^chat($|\.)|^session\.(message|narration|reaction|typing|suggestion)|^mentions\.|^talk\./ },
  { id: "sessions", label: "Sessions", match: /^sessions?\.|^progressCard\.|^board\.|^socket\.drain$/ },
  { id: "agents", label: "Agents", match: /^agent($|\.)|^model-run-output$/ },
  { id: "jobs", label: "Jobs", match: /^cron($|\.)/ },
  { id: "nodes", label: "Nodes & devices", match: /^node\.|^device\./ },
  { id: "config", label: "Config", match: /^(plugins|skills|models|voicewake|users|projects|worktrees|config|portal|controlUi)\./ },
  { id: "gateway", label: "Gateway", match: /^(shutdown|gateway\.|update\.)/ },
  { id: "keepalive", label: "Keepalive", match: /^(tick|heartbeat|health|presence|connect\.challenge)$/ },
  { id: "other", label: "Other", match: /./ },
] as const;

export type EventGroup = (typeof GROUPS)[number]["id"];

/** Filter chips. Keepalive traffic is noise, so it starts switched off. */
export const EVENT_GROUPS = GROUPS.map(({ id, label }) => ({ id, label, on: id !== "keepalive" }));

export function eventGroup(name: string): EventGroup {
  return GROUPS.find((group) => group.match.test(name))?.id ?? "other";
}

/** One feed row: what the browser gets instead of the gateway's raw payload. */
export interface FeedEvent {
  event: string;
  detail: string;
  seq: number;
  receivedAt: number;
}

/**
 * Payload fields worth a glance: identifiers, states and measurements. An
 * allowlist, because payloads also carry message text, prompts and paths.
 */
const SHOWN = /^(action|agent|channel|exitCode|key|kind|model|name|phase|provider|reason|state|status|tool|type|version)$|(Id|Key|Ms|Count|Name|Percent|Tokens|Version)$/;
const MAX_FIELDS = 5;
const MAX_VALUE_LENGTH = 60;

/** The payload's allowlisted scalar fields as `key value` pairs, or "". */
export function describeEvent(payload: unknown): string {
  return Object.entries(typeof payload === "object" && payload !== null ? payload : {})
    .filter(([key, value]) => SHOWN.test(key) && value !== "" && ["string", "number", "boolean"].includes(typeof value))
    .slice(0, MAX_FIELDS)
    .map(([key, value]) => {
      const text = String(value).replace(/\s+/g, " ");
      return `${key} ${text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text}`;
    })
    .join(" · ");
}
