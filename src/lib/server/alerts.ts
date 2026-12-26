/**
 * Outbound alerts: post to a webhook when a problem enters or leaves "Needs
 * attention". `content` makes a Discord webhook URL work as it is; n8n and
 * others can use the structured fields.
 *
 * State lives in memory, so a restart repeats alerts for open problems.
 */
import { buildAttention, type AttentionItem } from "../dashboard/attention";
import type { DashboardSnapshot } from "../dashboard/snapshot";

/** Longer than the service's 60 s refresh, so two checks never judge the same reading. */
export const CHECK_INTERVAL_MS = 75_000;
const TIMEOUT_MS = 10_000;
/** Discord refuses messages over 2000 characters. */
const MAX_CONTENT_LENGTH = 1_900;

export interface AlertChange {
  raised: AttentionItem[];
  resolved: AttentionItem[];
}

/** The read behind each kind of problem. Without it, silence is not recovery. */
const SOURCE: Record<string, string> = {
  Gateway: "health", Channel: "health", Plugin: "status", Secret: "status", Agent: "agents.list", Job: "cron.list", Backup: "backup.status",
  "Model auth": "models.authStatus", MCP: "mcp.authStatus", Quota: "usage.status", Host: "system.info", Memory: "doctor.memory.status",
  Node: "node.list", Queue: "diagnostics.lanes",
};

/** Whether a problem that is gone from the list is really over. */
export function isReadable(snapshot: DashboardSnapshot, { area }: AttentionItem): boolean {
  if (area === "Connection") return true;
  const source = SOURCE[area];
  if (snapshot.connectionState !== "connected" || snapshot.stale) return false;
  return !source || (snapshot.availableMethods.includes(source) && !snapshot.scopeHints.some((hint) => hint.method === source));
}

/**
 * Turns the list of problems into changes worth a message. A change counts
 * once two checks in a row agree, so a blip stays quiet. A warning that
 * becomes an error is raised again.
 */
export class AlertTracker {
  private open = new Map<string, AttentionItem>();
  private previous = new Map<string, AttentionItem>();

  check(items: AttentionItem[], readable: (item: AttentionItem) => boolean = () => true): AlertChange {
    const current = new Map(items.map((item) => [item.key, item]));
    const isNews = (item: AttentionItem) => {
      const before = this.previous.get(item.key);
      const known = this.open.get(item.key);
      return known ? known.tone === "warn" && item.tone === "error" && before?.tone === "error" : before !== undefined;
    };
    const change = {
      raised: [...current.values()].filter(isNews),
      resolved: [...this.open.values()].filter((item) => !this.previous.has(item.key) && !current.has(item.key) && readable(item)),
    };
    // Eased from error to warning: no message, but a new error is news again.
    for (const item of current.values()) if (item.tone === "warn" && this.open.has(item.key)) this.open.set(item.key, item);
    this.previous = current;
    return change;
  }

  /** Call once the change was delivered. Until then every check reports it again. */
  delivered({ raised, resolved }: AlertChange): void {
    for (const item of raised) this.open.set(item.key, item);
    for (const { key } of resolved) this.open.delete(key);
  }
}

export function buildAlert({ raised, resolved }: AlertChange) {
  const line = (icon: string, { area, text, detail }: AttentionItem) => `${icon} **${area}:** ${text.slice(0, 300)}${detail ? `\n> ${detail.replace(/\s+/g, " ").slice(0, 200)}` : ""}`;
  const lines = [...raised.map((item) => line(item.tone === "error" ? "🔴" : "🟠", item)), ...resolved.map((item) => line("✅ Resolved", { ...item, detail: undefined }))];
  let content = "";
  let shown = 0;
  while (shown < lines.length && content.length + lines[shown].length < MAX_CONTENT_LENGTH) content += `${lines[shown++]}\n`;
  if (shown < lines.length) content += `…and ${lines.length - shown} more, see the dashboard`;
  return {
    content: content.trim(),
    // Text from the gateway must not be able to ping a whole Discord server.
    allowed_mentions: { parse: [] },
    raised,
    resolved,
  };
}

/** Start checking, when `CLAWSPRAWL_ALERT_WEBHOOK_URL` is set. Returns a stop function. */
export function startAlerts(service: { getSnapshot(): DashboardSnapshot }): () => void {
  const url = process.env.CLAWSPRAWL_ALERT_WEBHOOK_URL;
  if (!url) return () => {};
  const withWarnings = process.env.CLAWSPRAWL_ALERT_LEVEL === "warn";
  const tracker = new AlertTracker();
  let sending = false;
  const timer = setInterval(async () => {
    if (sending) return;
    const snapshot = service.getSnapshot();
    const items = buildAttention(snapshot).filter((item) => withWarnings || item.tone === "error");
    const change = tracker.check(items, (item) => isReadable(snapshot, item));
    if (change.raised.length + change.resolved.length === 0) return;
    sending = true;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAlert(change)),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      tracker.delivered(change);
    } catch (err) {
      // Never log the URL: whoever has it can post to the channel.
      const reason = err instanceof Error ? err.message.replaceAll(url, "the webhook") : "unknown error";
      console.warn(`[clawsprawl:alerts] could not deliver, will retry: ${reason}`);
    } finally {
      sending = false;
    }
  }, CHECK_INTERVAL_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}
