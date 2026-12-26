import { describe, expect, it } from "vitest";
import { sampleState } from "../../../tests/support/snapshot";
import { EVENT_GROUPS, eventGroup, describeEvent } from "./events";
import { formatAge, formatBytes, formatCount, formatDuration, plural } from "./format";
import { badge, html, meter, share, table } from "./html";
import { PANELS, visiblePanels, visibleSections } from "./panels";
import * as r from "./renderers";
import { initialState } from "./store";

/** Visible text: tags become spaces, whitespace collapses. */
const text = (value: { toString(): string }) => value.toString().replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("html", () => {
  it("escapes interpolations, keeps nested Html, drops empty values", () => {
    const evil = `<img src=x onerror="alert('1')">&`;
    expect(html`<b>${evil}</b>`.toString()).toBe("<b>&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;</b>");
    expect(html`${[html`<i>1</i>`, "<", 0]}${false}${null}${undefined}`.toString()).toBe("<i>1</i>&lt;0");
  });

  it("caps tables and says what was left out", () => {
    const out = table("T", [{ label: "N", hint: "num" }], Array.from({ length: 5 }, (_, i) => [i]), 3);
    expect(text(out)).toContain("and 2 more");
    expect(out.toString().match(/<td/g)).toHaveLength(3);
  });

  it("shows a share of nothing as 0%", () => {
    expect(share("exec", 0, 0, "0").toString()).toContain("width:0.0%");
  });

  it("clamps meters and changes tone near the limit", () => {
    expect(meter("m", 140).toString()).toContain('aria-valuenow="100"');
    expect(meter("m", 85).toString()).toContain("status-warn");
    expect(meter("m", 85, undefined, 90).toString()).toContain("status-ok");
    expect(badge("error", "x").toString()).toContain("■");
  });
});

describe("format", () => {
  it("formats durations, ages, counts and sizes", () => {
    expect([250, 45_000, 300_000, 3 * 3_600_000, 72 * 3_600_000].map(formatDuration)).toEqual(["250ms", "45s", "5m", "3h", "3d"]);
    expect([formatAge(0, 60_000), formatAge(60_000, 0), formatAge(500, 0)]).toEqual(["1m ago", "in 1m", "just now"]);
    expect([999, 1000, 1500, 2_000_000, 3.2e9].map(formatCount)).toEqual(["999", "1k", "1.5k", "2M", "3.2B"]);
    expect([5e8, 8.4e9, 2e12].map(formatBytes)).toEqual(["500 MB", "8.4 GB", "2.0 TB"]);
    expect([plural(1, "job"), plural(2, "job")]).toEqual(["1 job", "2 jobs"]);
  });
});

describe("events", () => {
  it.each([
    ["exec.approval.requested", "approvals"], ["session.approval", "approvals"], ["question.requested", "approvals"], ["session.tool", "tools"], ["session.message", "messages"],
    ["chat", "messages"], ["sessions.changed", "sessions"], ["agent", "agents"], ["agent.identity.changed", "agents"], ["cron.inventory.changed", "jobs"], ["node.hostStats", "nodes"],
    ["device.pair.changed", "nodes"], ["plugins.changed", "config"], ["update.run.changed", "gateway"], ["tick", "keepalive"], ["brand.new", "other"],
  ])("groups %s under %s", (name, group) => expect(eventGroup(name)).toBe(group));

  it("starts with keepalive traffic hidden", () => {
    expect(EVENT_GROUPS.filter((group) => !group.on).map((group) => group.id)).toEqual(["keepalive"]);
  });

  it("describes payloads by their scalar fields", () => {
    expect(describeEvent({ tool: "exec", nested: {}, jobId: "y".repeat(80), durationMs: 5 })).toBe(`tool exec · jobId ${"y".repeat(60)}… · durationMs 5`);
    expect(describeEvent(undefined)).toBe("");
  });

  it("never shows message text, prompts or paths", () => {
    expect(describeEvent({ text: "hi", message: "hi", prompt: "hi", deltaText: "hi", path: "/x", dbPath: "/x", error: "hi", command: "ls" })).toBe("");
  });
});

describe("panels", () => {
  it("have unique ids and never publish an operator panel", () => {
    expect(new Set(PANELS.map((panel) => panel.id)).size).toBe(PANELS.length);
    expect(visiblePanels(false).map((panel) => panel.id)).toEqual(["gateway", "channels", "agents", "jobs", "usage"]);
    expect(visibleSections(false)).toHaveLength(1);
    expect(visiblePanels(true, true).map((panel) => panel.id)).toEqual(["attention", "channels", "agents"]);
    expect(visiblePanels(false, true).map((panel) => panel.id)).toEqual(["channels", "agents"]);
    expect(visibleSections(true).flatMap((section) => section.panels)).toHaveLength(PANELS.length);
  });

  it("each render before, with and without data", () => {
    const loadedEmpty = { ...initialState(), lastSuccessfulSnapshotAt: new Date().toISOString() };
    for (const panel of PANELS) {
      for (const state of [initialState(), loadedEmpty, sampleState()]) {
        expect(text(panel.render(state, true)), panel.id).not.toMatch(/undefined|NaN|\[object/);
        expect(text(panel.render(state, false)).length, panel.id).toBeGreaterThan(0);
      }
    }
  });

  it("escape hostile gateway text everywhere", () => {
    const evil = "<script>alert(1)</script>";
    const poison = (value: unknown): unknown =>
      typeof value === "string" ? evil : Array.isArray(value) ? value.map(poison) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, poison(v)])) : value;
    const clean = sampleState();
    const state = { ...clean, ...(poison(clean) as object), lastSuccessfulSnapshotAt: clean.lastSuccessfulSnapshotAt, summary: { ...(poison(clean.summary) as object), status: "ok" }, memory: clean.memory, events: [{ event: evil, detail: evil, seq: 1, receivedAt: 1 }] } as typeof clean;
    for (const panel of PANELS) expect(panel.render(state, true).toString(), panel.id).not.toContain("<script");
  });
});

describe("public rendering", () => {
  it("reads nothing but the summary", () => {
    const full = sampleState();
    const { summary, lastSuccessfulSnapshotAt } = full;
    const publicState = { ...initialState(), summary, lastSuccessfulSnapshotAt, connectionState: "connected" as const };
    for (const panel of visiblePanels(false)) {
      expect(panel.render(full, false).toString(), panel.id).toBe(panel.render(publicState, false).toString());
    }
  });
});

describe("header", () => {
  it("summarizes the fleet", () => {
    const state = sampleState();
    expect(r.fleetStatus(state)).toEqual(["warn", "degraded"]);
    expect(r.kpis(state)).toEqual({ agents: "2/4 busy", channels: "2/3 up", jobs: "4/5 healthy", updated: "just now" });
    expect(r.announce(state)).toBe("Fleet degraded. Channels 2/3 up. Jobs 4/5 healthy.");
  });

  it("puts trouble in the tab title", () => {
    expect(r.tabTitle(sampleState(), "Lab")).toBe("(2) degraded · Lab");
    expect(r.tabTitle({ ...sampleState(), summary: { ...sampleState().summary!, status: "ok" } }, "Lab")).toBe("Lab");
    expect(r.tabTitle(initialState(), "Lab")).toBe("Lab");
  });

  it("says stale once the browser loses the data, but keeps offline", () => {
    expect(r.fleetStatus({ ...sampleState(), connectionState: "error" })[1]).toBe("stale");
    const down = sampleState();
    expect(r.fleetStatus({ ...down, stale: true, summary: { ...down.summary!, status: "down" } })[1]).toBe("offline");
  });

  it("waits quietly before the first snapshot", () => {
    expect(r.kpis(initialState())).toEqual({ agents: "–", channels: "–", jobs: "–", updated: "–" });
    expect(r.announce(initialState())).toBe("Waiting for gateway data.");
  });
});

describe("operator panels", () => {
  const state = sampleState();

  it("order sessions by running, then recency, with context use", () => {
    const out = text(r.sessions(state));
    expect(out.indexOf("Incident: email channel")).toBeLessThan(out.indexOf("Main session"));
    expect(out).toContain("62% of 200k");
    expect(out).toContain("failed");
    expect(text(r.sessions({ ...state, sessions: [{ key: "k", agentId: "a", title: "T", totalTokens: 1200 }] }))).toContain("1.2k");
  });

  it("order jobs failing first and disabled last", () => {
    const out = text(r.jobs(state, true));
    const order = ["mail-digest", "heartbeat", "backup-verify", "old-report"].map((name) => out.indexOf(name));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(out).toContain("failed ×3");
    expect(out).toContain("not run yet");
  });

  it("show usage with a cost, and say so when there is none", () => {
    expect(text(r.usage(state, true))).toMatch(/155\.3M tokens in the last 30 days · \$59\.01/);
    expect(text(r.usage(state, false))).not.toContain("$");
    expect(text(r.usage({ ...state, usage: { days: [], cost: 0 } }, true))).toBe("No usage recorded.");
  });

  it("never say all clear without fresh data", () => {
    const clear = { ...initialState(), lastSuccessfulSnapshotAt: new Date().toISOString() };
    expect(text(r.attention({ ...clear, connectionState: "connected" }))).toContain("all clear");
    expect(text(r.attention({ ...clear, connectionState: "connected", stale: true }))).not.toContain("all clear");
    expect(text(r.attention({ ...clear, connectionState: "error" }))).not.toContain("all clear");
  });

  it("link every problem to a panel that exists", () => {
    const ids = PANELS.map((panel) => panel.id);
    for (const panel of Object.values(r.AREA_PANEL)) expect(ids).toContain(panel);
    expect(text(r.attention(state))).toMatch(/^2 errors, 3 warnings/);
    expect(r.attention(state).toString()).toContain('<a href="/#panel-jobs">');
  });

  it("show recent runs, session errors, costs and backups", () => {
    expect(r.jobs(state, true).toString().match(/class="run-failed"/g)).toHaveLength(5);
    expect(text(r.jobs(state, true))).toContain("4/15 failed");
    expect(text(r.sessions(state))).toMatch(/waiting on subagents.*timed out after 600s/);
    expect(text(r.breakdown(state))).toContain("Incident: email channel 24% $14.20 · 26M");
    expect(text(r.backups(state))).toMatch(/workspace git ● ok 5h ago 50 MB 24h in 18h/);
    expect(text(r.host(state))).toMatch(/Load trend 5h.*Disk trend 5h/);
  });

  it("show queue states", () => {
    const lanes = [
      { lane: "a", active: 0, queued: 0, draining: true }, { lane: "b", active: 0, queued: 2, draining: false }, { lane: "c", active: 0, queued: 1, draining: false, blockedBy: "a" }, { lane: "d", active: 0, queued: 0, draining: false },
    ];
    const out = text(r.queues({ ...state, lanes }));
    for (const word of ["draining", "waiting", "full", "idle"]) expect(out).toContain(word);
  });

  it("list every account of a multi-account channel", () => {
    const accounts = { discord: [{ id: "one", up: true, reconnectAttempts: 0 }, { id: "two", up: false, reconnectAttempts: 2 }] };
    const out = text(r.channels({ ...state, channels: { accounts, issues: [] } }, true));
    expect(out).toMatch(/one.*up.*two.*down retry 2/);
  });

  it("filter the activity feed", () => {
    const events = [{ event: "tick", detail: "", seq: 1, receivedAt: 1 }, { event: "cron", detail: "name x", seq: 2, receivedAt: 1 }];
    expect(text(r.feed({ ...state, events }, true, new Set(["jobs"] as const)))).toMatch(/cron name x$/);
    expect(text(r.feed({ ...state, events }, true, new Set()))).toBe("No events match these filters.");
  });
});
