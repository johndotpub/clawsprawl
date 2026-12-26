/**
 * Outbound alerts: post to a webhook when a problem enters or leaves "Needs
 * attention". `content` makes a Discord webhook URL work as it is; n8n and
 * others can use the structured fields.
 *
 * State lives in memory, so a restart repeats alerts for open problems.
 */
import { buildAttention, type AttentionItem } from "../dashboard/attention";
import type { DashboardSnapshot } from "../dashboard/snapshot";

const CHECK_INTERVAL_MS = 30_000;
const TIMEOUT_MS = 10_000;
/** Discord refuses messages over 2000 characters. */
const MAX_CONTENT_LENGTH = 1_900;

export interface AlertChange {
  raised: AttentionItem[];
  resolved: AttentionItem[];
}

/** Reports a change only once two checks in a row agree, so a blip stays quiet. */
export class AlertTracker {
  private open = new Map<string, AttentionItem>();
  private previous = new Map<string, AttentionItem>();

  check(items: AttentionItem[]): AlertChange {
    const current = new Map(items.map((item) => [item.key, item]));
    const change = {
      raised: [...current.values()].filter(({ key }) => this.previous.has(key) && !this.open.has(key)),
      resolved: [...this.open.values()].filter(({ key }) => !this.previous.has(key) && !current.has(key)),
    };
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
  const line = (icon: string, { area, text, detail }: AttentionItem) => `${icon} **${area}:** ${text}${detail ? `\n> ${detail.replace(/\s+/g, " ").slice(0, 200)}` : ""}`;
  const content = [...raised.map((item) => line(item.tone === "error" ? "🔴" : "🟠", item)), ...resolved.map((item) => line("✅ Resolved", { ...item, detail: undefined }))].join("\n");
  return {
    content: content.length > MAX_CONTENT_LENGTH ? `${content.slice(0, MAX_CONTENT_LENGTH)}…` : content,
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
    const change = tracker.check(buildAttention(service.getSnapshot()).filter((item) => withWarnings || item.tone === "error"));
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
