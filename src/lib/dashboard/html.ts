/**
 * Auto-escaping HTML templates and the small set of UI primitives built on
 * them. Every interpolated value is escaped unless it is already `Html`, so
 * a renderer cannot inject gateway text by forgetting a call.
 */

export class Html {
  constructor(private readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

type Child = Html | string | number | false | null | undefined | readonly Child[];

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function render(value: Child): string {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof Html) return value.toString();
  if (Array.isArray(value)) return value.map(render).join("");
  return String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

/** Tagged template: `` html`<b>${untrusted}</b>` ``. */
export function html(parts: TemplateStringsArray, ...values: Child[]): Html {
  return new Html(parts.reduce((out, part, i) => out + part + (i < values.length ? render(values[i]) : ""), ""));
}

export type Tone = "ok" | "warn" | "error" | "muted";

/** A glyph per tone, so status never relies on color alone. */
const GLYPH: Record<Tone, string> = { ok: "●", warn: "▲", error: "■", muted: "○" };

export function badge(tone: Tone, text: string): Html {
  return html`<span class="status-badge status-${tone}"><span aria-hidden="true">${GLYPH[tone]}</span>${text}</span>`;
}

export function empty(message: string): Html {
  return html`<p class="empty">${message}</p>`;
}

export function skeleton(): Html {
  return html`<div class="skeleton" aria-hidden="true"></div><div class="skeleton" aria-hidden="true"></div>`;
}

/** Definition list of short facts. Entries without a value are dropped. */
export function facts(entries: Array<readonly [string, Child]>): Html {
  return html`<dl class="facts">${entries
    .filter(([, value]) => value !== undefined && value !== null && value !== false && value !== "")
    .map(([name, value]) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>`;
}

export interface Column {
  label: string;
  /** `wide`: hidden on small screens. `num`: right-aligned. */
  hint?: "wide" | "num" | "wide num";
}

/** Data table. `limit` caps the rows and says how many were left out. */
export function table(caption: string, columns: Column[], rows: Child[][], limit = 50): Html {
  const extra = rows.length - limit;
  return html`<table class="data-table"><caption class="sr-only">${caption}</caption>
<thead><tr>${columns.map((c) => html`<th scope="col" class="${c.hint ?? ""}">${c.label}</th>`)}</tr></thead>
<tbody>${rows
    .slice(0, limit)
    .map((cells) => html`<tr>${cells.map((cell, i) => html`<td class="${columns[i].hint ?? ""}">${cell}</td>`)}</tr>`)}</tbody></table>
${extra > 0 && empty(`and ${extra} more`)}`;
}

/** One entry of a ranked list: its part of the whole, with no good or bad. */
export function share(name: string, value: number, total: number, detail: string): Html {
  const percent = total > 0 ? (value / total) * 100 : 0;
  return html`<div class="meter"><div class="meter-head"><span>${name}</span><span>${Math.round(percent)}% <span class="dim">${detail}</span></span></div>
<div class="meter-track" aria-hidden="true"><div style="width:${percent.toFixed(1)}%"></div></div></div>`;
}

/** Labelled bar for a 0 to 100 share. Amber from `warnAt`, red from 97. */
export function meter(name: string, percent: number, detail?: string, warnAt = 80): Html {
  const value = Math.round(Math.min(100, Math.max(0, percent)));
  const tone: Tone = value >= 97 ? "error" : value >= warnAt ? "warn" : "ok";
  return html`<div class="meter status-${tone}"><div class="meter-head"><span>${name}</span><span class="meter-value">${value}%${detail && html` <span class="dim">${detail}</span>`}</span></div>
<div class="meter-track" role="meter" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}"><div style="width:${value}%"></div></div></div>`;
}

/** Column chart of one series. Values are in each bar's tooltip and the label. */
export function bars(name: string, points: Array<{ label: string; value: number; tip: string }>): Html {
  const max = Math.max(...points.map((point) => point.value), 1);
  return html`<figure class="bars" role="img" aria-label="${name}"><div class="bars-plot">${points.map(
    (point) => html`<div class="bar" data-tip="${point.tip}"><div style="height:${((point.value / max) * 100).toFixed(1)}%"></div></div>`,
  )}</div>
<figcaption aria-hidden="true"><span>${points[0]?.label}</span><span>${points.at(-1)?.label}</span></figcaption></figure>`;
}

/** Inline trend line from 0 to `top` (default: the highest value). */
export function sparkline(name: string, values: number[], top?: number): Html {
  const max = top ?? Math.max(...values, 1);
  const step = 100 / Math.max(1, values.length - 1);
  const points = values.map((value, i) => `${(i * step).toFixed(1)},${(22 - (value / max) * 20).toFixed(1)}`).join(" ");
  return html`<svg class="sparkline" viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label="${name}"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
