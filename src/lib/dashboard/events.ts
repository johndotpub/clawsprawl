/** Activity feed: how gateway events are grouped, filtered and described. */
import type { EventFrame } from "../gateway/types";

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

const MAX_FIELDS = 5;
const MAX_VALUE_LENGTH = 60;

/** The payload's own scalar fields as `key value` pairs, or "" when it has none. */
export function describeEvent(event: EventFrame): string {
  const payload = typeof event.payload === "object" && event.payload !== null ? event.payload : {};
  return Object.entries(payload)
    .filter(([key, value]) => key !== "ts" && value !== "" && ["string", "number", "boolean"].includes(typeof value))
    .slice(0, MAX_FIELDS)
    .map(([key, value]) => {
      const text = String(value).replace(/\s+/g, " ");
      return `${key} ${text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text}`;
    })
    .join(" · ");
}
