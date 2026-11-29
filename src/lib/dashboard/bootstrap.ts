/**
 * Browser-side dashboard bootstrap.
 *
 * Public panels hydrate from `/api/public/*` (the aggregate fleet summary
 * only). Private panels and the raw activity feed unlock after a
 * server-validated ClawSprawl bearer token creates an httpOnly session.
 *
 * @module dashboard/bootstrap
 */

import {
  DASHBOARD_PANEL_DEFINITIONS,
  type DashboardPanelDefinition,
} from "./panel-config";
import {
  renderAuditTimelineRows,
  renderEventRows,
  renderMemoryStatusRows,
  renderModelRows,
  renderNodeFleetRows,
  renderPresenceRows,
  renderSessionRows,
  renderSkeletonRows,
  renderSkillProposalRows,
} from "./renderers";
import {
  announceFleet,
  renderAgentsPanel,
  renderChannelsPanel,
  renderGatewayPanel,
  renderSchedulesPanel,
  renderSkillsPanel,
  renderToolsPanel,
  renderUsagePanel,
  summarizeKpis,
} from "./renderers/fleet";
import { EVENT_BUCKETS, badge, formatAge } from "./renderers/shared";
import { DashboardStore } from "./store";
import type { DashboardSnapshotPayload, DashboardState } from "./store";

export const BOOTSTRAP_CONFIG = {
  STALE_THRESHOLD_MS: 90_000,
  REFRESH_INTERVAL_MS: 30_000,
  EVENT_BATCH_DEBOUNCE_MS: 500,
  MAX_EVENTS: 200,
  STALE_CHECK_INTERVAL_MS: 5_000,
  SSE_REOPEN_DELAY_MS: 5_000,
  PUBLIC_DASHBOARD_API_URL: "/api/public/dashboard.json",
  PRIVATE_DASHBOARD_API_URL: "/api/private/dashboard.json",
  PUBLIC_EVENTS_API_URL: "/api/public/events",
  PRIVATE_EVENTS_API_URL: "/api/private/events",
  PRIVATE_SESSION_API_URL: "/api/private/session",
} as const;

type PanelKey = DashboardPanelDefinition["key"];
type PanelRenderer = (state: DashboardState, isPrivate: boolean) => string;

/** One renderer per registry key. Allocated once at module scope. */
const PANEL_RENDERERS: Record<PanelKey, PanelRenderer> = {
  statusListEl: renderGatewayPanel,
  healthListEl: renderChannelsPanel,
  agentListEl: renderAgentsPanel,
  sessionListEl: renderSessionRows,
  cronListEl: renderSchedulesPanel,
  usageCostListEl: renderUsagePanel,
  modelListEl: renderModelRows,
  toolCatalogListEl: renderToolsPanel,
  skillsListEl: renderSkillsPanel,
  skillProposalsListEl: (s) => renderSkillProposalRows(s.skillProposals),
  memoryStatusListEl: renderMemoryStatusRows,
  presenceListEl: renderPresenceRows,
  nodeFleetListEl: (s) => renderNodeFleetRows(s.nodeFleet),
  auditTimelineListEl: (s) => renderAuditTimelineRows(s.auditTimeline),
};

/** Fixed (non-panel) elements, looked up once by id. */
const ELEMENT_IDS = {
  root: "gateway-dashboard-root",
  message: "gateway-message",
  fleetStatus: "fleet-status",
  kpiAgents: "kpi-agents",
  kpiChannels: "kpi-channels",
  kpiCron: "kpi-cron",
  kpiUpdated: "kpi-updated",
  eventList: "gateway-event-list",
  eventFilters: "gateway-event-filters",
  privateViewForm: "private-view-form",
  privateViewToken: "private-view-token",
  privateViewLock: "private-view-lock",
  privateViewFeedback: "private-view-feedback",
  updateBanner: "update-available-banner",
  updateText: "update-available-text",
  shutdownBanner: "shutdown-banner",
  shutdownText: "shutdown-text",
} as const;

type Elements = Record<keyof typeof ELEMENT_IDS, HTMLElement | null>;

function queryElements(): Elements {
  return Object.fromEntries(
    Object.entries(ELEMENT_IDS).map(([name, id]) => [name, document.querySelector(`#${id}`)]),
  ) as Elements;
}

function setText(node: HTMLElement | null, value: string): void {
  if (node) node.textContent = value;
}

interface GatewayDashboardOptions {
  publicDashboardApiUrl?: string;
  privateDashboardApiUrl?: string;
  publicEventsApiUrl?: string;
  privateEventsApiUrl?: string;
  privateSessionApiUrl?: string;
}

export function initGatewayDashboard(options: GatewayDashboardOptions = {}): void {
  const urls = {
    publicDashboard: options.publicDashboardApiUrl ?? BOOTSTRAP_CONFIG.PUBLIC_DASHBOARD_API_URL,
    privateDashboard: options.privateDashboardApiUrl ?? BOOTSTRAP_CONFIG.PRIVATE_DASHBOARD_API_URL,
    publicEvents: options.publicEventsApiUrl ?? BOOTSTRAP_CONFIG.PUBLIC_EVENTS_API_URL,
    privateEvents: options.privateEventsApiUrl ?? BOOTSTRAP_CONFIG.PRIVATE_EVENTS_API_URL,
    privateSession: options.privateSessionApiUrl ?? BOOTSTRAP_CONFIG.PRIVATE_SESSION_API_URL,
  };
  const el = queryElements();
  const privateViewEnabled = el.root?.getAttribute("data-private-view-enabled") === "true";
  const privateConfigured = el.root?.getAttribute("data-private-configured") === "true";
  const store = new DashboardStore(BOOTSTRAP_CONFIG.MAX_EVENTS);

  // Panels present in the DOM for this view (private ones are only rendered
  // server-side when unlocked).
  const panels = DASHBOARD_PANEL_DEFINITIONS.filter(
    (panel) => privateViewEnabled || panel.visibility === "public",
  )
    .map((panel) => ({ panel, node: document.querySelector<HTMLElement>(`#${panel.id}`) }))
    .filter((entry): entry is { panel: DashboardPanelDefinition; node: HTMLElement } => entry.node !== null);

  let enabledFilters = new Set<string>(EVENT_BUCKETS);
  let fetchInFlight = false;
  let refreshPending = false;
  let eventDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  const intervals: Array<ReturnType<typeof setInterval>> = [];
  const sseReopenTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const eventSources = new Map<string, EventSource>();

  // Lives across renders so unchanged panels skip the innerHTML rewrite.
  const panelCache = new Map<string, string>();
  const setHtml = (node: HTMLElement, html: string, cacheKey: string): void => {
    if (panelCache.get(cacheKey) === html) return;
    panelCache.set(cacheKey, html);
    // pi-lens-ignore: ast-grep:no-inner-html, ts-xss-dom-sink
    node.innerHTML = html;
  };

  const renderHeader = (state: DashboardState): void => {
    const kpis = summarizeKpis(state);
    // Same glyph + word pill as every panel badge (status is never color-only).
    if (el.fleetStatus) setHtml(el.fleetStatus, badge(kpis.status[0], kpis.status[1]), "fleetStatus");
    setText(el.kpiAgents, kpis.agents);
    setText(el.kpiChannels, kpis.channels);
    setText(el.kpiCron, kpis.cron);
    const updatedMs = state.lastSuccessfulSnapshotAt ? Date.parse(state.lastSuccessfulSnapshotAt) : NaN;
    setText(el.kpiUpdated, Number.isFinite(updatedMs) ? `updated ${formatAge(updatedMs)}` : "not updated yet");
    setText(el.message, announceFleet(state));
  };

  const renderBanners = (state: DashboardState): void => {
    if (el.updateBanner && el.updateText) {
      const update = state.updateAvailable;
      el.updateBanner.classList.toggle("hidden", !update);
      if (update) {
        el.updateText.textContent = `OpenClaw ${update.latestVersion} available (current: ${update.currentVersion}, channel: ${update.channel})`;
      }
    }
    if (el.shutdownBanner && el.shutdownText) {
      const shutdown = state.shutdown;
      el.shutdownBanner.classList.toggle("hidden", !shutdown);
      if (shutdown) {
        const eta = shutdown.restartExpectedMs ? `, expected back in ${Math.round(shutdown.restartExpectedMs / 1000)}s` : "";
        el.shutdownText.textContent = `Gateway restarting${shutdown.reason ? ` (${shutdown.reason})` : ""}${eta}`;
      }
    }
  };

  const renderState = (state: DashboardState): void => {
    renderHeader(state);
    renderBanners(state);
    for (const { panel, node } of panels) {
      // Optional surfaces: hide unless the gateway advertises the method.
      if (panel.requiresMethod) {
        const article = node.closest?.("article");
        if (article) article.hidden = !state.availableMethods.includes(panel.requiresMethod);
      }
      let html: string;
      try {
        html = PANEL_RENDERERS[panel.key](state, privateViewEnabled);
      } catch (err) {
        // Isolate failures per panel so one bad payload cannot abort the rest.
        console.error(`Panel ${panel.key} render failed:`, err);
        html = '<li class="empty-row">This panel could not be rendered.</li>';
      }
      setHtml(node, html, panel.key);
      node.setAttribute?.("aria-busy", "false");
    }
    if (privateViewEnabled && el.eventList) {
      setHtml(el.eventList, renderEventRows(state, enabledFilters), "eventList");
    }
  };

  const onFilterChange = () => {
    const selected = Array.from(
      el.eventFilters?.querySelectorAll('input[type="checkbox"]:checked') ?? [],
    ).map((node) => node.getAttribute("value"));
    enabledFilters = new Set(selected.filter((value): value is string => Boolean(value)));
    renderState(store.getSnapshot());
  };

  const unsubscribeStore = store.subscribe(renderState);

  async function fetchSnapshot(url: string, onAuthFailure?: () => void): Promise<DashboardSnapshotPayload | null> {
    const response = await fetch(url);
    if (response.status === 401) {
      onAuthFailure?.();
      return null;
    }
    if (!response.ok) {
      console.warn("[clawsprawl] dashboard fetch failed:", response.status, url);
      store.setConnectionState("error");
      return null;
    }
    const data = await response.json();
    if (typeof data !== "object" || data === null || !("connectionState" in data)) {
      console.warn("[clawsprawl] dashboard fetch returned invalid shape:", url);
      return null;
    }
    return data as DashboardSnapshotPayload;
  }

  async function fetchDashboard(): Promise<void> {
    if (fetchInFlight) {
      // Coalesce: a refresh requested mid-fetch re-runs once afterwards.
      refreshPending = true;
      return;
    }
    fetchInFlight = true;
    try {
      // Private is a superset of public: apply exactly one snapshot so panels
      // never flash empty, and a failed fetch keeps the last good state.
      // Freshness (stale / lastSuccessfulSnapshotAt) comes from the server.
      const data = privateViewEnabled
        ? await fetchSnapshot(urls.privateDashboard, () => window.location.reload())
        : await fetchSnapshot(urls.publicDashboard);
      if (data) store.applySnapshot(data);
    } catch (err) {
      console.error("[clawsprawl] dashboard fetch error:", err);
      store.setConnectionState("error");
      setText(el.message, "Failed to fetch dashboard data from server. Retrying...");
    } finally {
      fetchInFlight = false;
      if (refreshPending) {
        refreshPending = false;
        void fetchDashboard();
      }
    }
  }

  function scheduleEventRefresh(): void {
    if (eventDebounceTimer) return;
    eventDebounceTimer = setTimeout(() => {
      eventDebounceTimer = null;
      void fetchDashboard();
    }, BOOTSTRAP_CONFIG.EVENT_BATCH_DEBOUNCE_MS);
  }

  /**
   * Open (or reopen) an SSE stream. EventSource retries network drops itself,
   * but a non-200 response (e.g. a proxy 502 during an SSR restart) closes it
   * for good, so a CLOSED stream is reopened after a delay.
   */
  function connectSSE(name: string, url: string, listeners: Record<string, (event: MessageEvent) => void>): void {
    // A fresh connect supersedes any pending reopen (it would close this stream).
    clearTimeout(sseReopenTimers.get(name));
    sseReopenTimers.delete(name);
    eventSources.get(name)?.close();
    const source = new EventSource(url);
    eventSources.set(name, source);
    for (const [type, listener] of Object.entries(listeners)) source.addEventListener(type, listener);
    source.onerror = () => {
      if (source.readyState !== EventSource.CLOSED) return;
      console.warn(`[clawsprawl] ${name} SSE closed — reopening.`);
      if (sseReopenTimers.has(name)) return;
      sseReopenTimers.set(
        name,
        setTimeout(() => {
          sseReopenTimers.delete(name);
          connectSSE(name, url, listeners);
        }, BOOTSTRAP_CONFIG.SSE_REOPEN_DELAY_MS),
      );
    };
  }

  function connectStreams(): void {
    const onSnapshotUpdated = () => void fetchDashboard();
    if (!privateViewEnabled) {
      connectSSE("public", urls.publicEvents, { "snapshot-updated": onSnapshotUpdated });
      return;
    }
    // The private stream carries snapshot invalidations too: one stream only.
    connectSSE("private", urls.privateEvents, {
      "snapshot-updated": onSnapshotUpdated,
      "gateway-event": (event) => {
        try {
          const data = JSON.parse(event.data);
          store.pushEvent({ type: "event", event: data.event, payload: data.payload, seq: data.seq });
          scheduleEventRefresh();
        } catch {
          /* Ignore malformed events */
        }
      },
    });
  }

  async function unlockPrivateView(token: string): Promise<void> {
    const response = await fetch(urls.privateSession, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      setText(el.privateViewFeedback, "Unlock failed. Check your token and try again.");
      return;
    }
    window.location.reload();
  }

  const onFormSubmit = (event: Event) => {
    event.preventDefault();
    const token = (el.privateViewToken as HTMLInputElement | null)?.value?.trim() ?? "";
    if (!privateConfigured || token.length === 0) {
      setText(el.privateViewFeedback, "Enter your bearer token to unlock the operator view.");
      return;
    }
    void unlockPrivateView(token);
  };
  const onLockClick = () => {
    void fetch(urls.privateSession, { method: "DELETE" }).then(() => window.location.reload());
  };

  el.eventFilters?.addEventListener("change", onFilterChange);
  el.privateViewForm?.addEventListener("submit", onFormSubmit);
  el.privateViewLock?.addEventListener("click", onLockClick);

  window.addEventListener("beforeunload", () => {
    for (const interval of intervals) clearInterval(interval);
    if (eventDebounceTimer) clearTimeout(eventDebounceTimer);
    for (const timer of sseReopenTimers.values()) clearTimeout(timer);
    for (const source of eventSources.values()) source.close();
    unsubscribeStore();
    el.eventFilters?.removeEventListener("change", onFilterChange);
    el.privateViewForm?.removeEventListener("submit", onFormSubmit);
    el.privateViewLock?.removeEventListener("click", onLockClick);
  });

  // Bootstrap: skeletons, first fetch, live stream, poll + stale fallbacks.
  // Through setHtml so the render cache knows the DOM holds a skeleton; a
  // direct write left panels whose first render was cached stuck loading.
  for (const { panel, node } of panels) setHtml(node, renderSkeletonRows(3), panel.key);
  store.setConnectionState("connecting");
  void fetchDashboard().then(() => {
    connectStreams();
    intervals.push(setInterval(() => void fetchDashboard(), BOOTSTRAP_CONFIG.REFRESH_INTERVAL_MS));
    intervals.push(
      setInterval(() => {
        const { lastSuccessfulSnapshotAt } = store.getSnapshot();
        const age = lastSuccessfulSnapshotAt ? Date.now() - Date.parse(lastSuccessfulSnapshotAt) : Infinity;
        store.setStale(age > BOOTSTRAP_CONFIG.STALE_THRESHOLD_MS);
      }, BOOTSTRAP_CONFIG.STALE_CHECK_INTERVAL_MS),
    );
  });
}
