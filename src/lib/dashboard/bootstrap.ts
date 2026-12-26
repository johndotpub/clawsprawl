/**
 * Browser entry point: fetch snapshots, follow the live stream, render panels.
 *
 * Anonymous visitors use `/api/public/*` (the fleet summary only). Operators
 * use `/api/private/*`, after a bearer token is exchanged for an httpOnly
 * session cookie.
 */
import { EVENT_GROUPS, type EventGroup } from "./events";
import { badge, empty, skeleton, type Html, type Tone } from "./html";
import { visiblePanels } from "./panels";
import { announce, feed, fleetStatus, kpis, tabTitle } from "./renderers";
import { DashboardStore, type DashboardState } from "./store";

export const CONFIG = {
  /** Poll fallback. The live stream normally triggers fetches. */
  REFRESH_INTERVAL_MS: 30_000,
  /** Re-render cadence, so relative times keep moving. */
  CLOCK_INTERVAL_MS: 10_000,
  /** Least time between renders while events stream in. */
  RENDER_INTERVAL_MS: 250,
  /** Older data than this is labelled stale. The server refreshes every 60 s. */
  STALE_AFTER_MS: 150_000,
  SSE_REOPEN_DELAY_MS: 5_000,
} as const;

const byId = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`);

function setText(id: string, text: string): void {
  const node = byId(id);
  if (node && node.textContent !== text) node.textContent = text;
}

/** The favicon, or a plain warning or error light. */
function tabIcon(tone: Tone): string {
  const color = { warn: "%23ffb000", error: "%23ff4d4f", ok: "", muted: "" }[tone];
  return color ? `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><circle cx='8' cy='8' r='7' fill='${color}'/></svg>` : "/favicon.svg";
}

/** Keep a wall screen awake. The browser drops the lock whenever the page is hidden. */
function keepAwake(): void {
  const lock = () => {
    if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").catch(() => {});
  };
  lock();
  document.addEventListener("visibilitychange", lock);
}

export function initDashboard(): void {
  const root = byId("dashboard");
  if (!root) return;
  const isPrivate = root.dataset.private === "true";
  const api = `/api/${isPrivate ? "private" : "public"}`;
  const wall = root.dataset.wall === "true";
  const store = new DashboardStore();
  const panels = visiblePanels(isPrivate, wall).flatMap((panel) => {
    const node = byId(`panel-${panel.id}`);
    return node ? [{ panel, node }] : [];
  });
  let groups = new Set<EventGroup>(EVENT_GROUPS.filter((group) => group.on).map((group) => group.id));

  // --- Render --------------------------------------------------------------

  /** Leave a panel alone while text in it is selected, or the feed is being read. */
  const inUse = (node: HTMLElement): boolean => {
    const selection = window.getSelection();
    const selecting = selection && !selection.isCollapsed && node.contains(selection.anchorNode);
    return Boolean(selecting) || (node.id === "panel-feed" && node.scrollTop > 0);
  };

  /** Only panels that scroll are tab stops and landmarks. */
  const markScrollable = (): void => {
    const scrolls = panels.map(({ node }) => node.scrollHeight > node.clientHeight + 1);
    panels.forEach(({ node, panel }, i) => {
      if (node.hasAttribute("tabindex") === scrolls[i]) return;
      for (const [name, value] of [["tabindex", "0"], ["role", "region"], ["aria-labelledby", `panel-${panel.id}-title`]]) {
        if (scrolls[i]) node.setAttribute(name, value);
        else node.removeAttribute(name);
      }
    });
  };

  /** Last markup per node: unchanged panels keep their DOM, focus and scroll. */
  const rendered = new Map<HTMLElement, string>();
  const setHtml = (node: HTMLElement | null, content: Html): void => {
    const markup = content.toString();
    if (!node || rendered.get(node) === markup || inUse(node)) return;
    rendered.set(node, markup);
    // Safe: `Html` only comes from the auto-escaping `html` template.
    node.innerHTML = markup;
  };

  const pageName = document.title;
  const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');

  const render = (state: DashboardState): void => {
    setHtml(byId("fleet-status"), badge(...fleetStatus(state)));
    for (const [name, value] of Object.entries(kpis(state))) setText(`kpi-${name}`, value);
    setText("fleet-announcement", announce(state));
    const title = tabTitle(state, pageName);
    if (document.title !== title) document.title = title;
    const icon = tabIcon(fleetStatus(state)[0]);
    if (iconLink && iconLink.getAttribute("href") !== icon) iconLink.href = icon;

    const { shutdown } = state;
    const banner = byId("shutdown-banner");
    if (banner) banner.hidden = !shutdown;
    const eta = shutdown?.restartExpectedMs ? ` Expected back in ${Math.round(shutdown.restartExpectedMs / 1000)}s.` : "";
    setText("shutdown-banner", shutdown ? `Gateway is restarting${shutdown.reason ? ` (${shutdown.reason})` : ""}.${eta}` : "");

    for (const { panel, node } of panels) {
      // Hide an unsupported panel once we know what the gateway offers.
      const unsupported = panel.requires && state.availableMethods.length > 0 && !state.availableMethods.includes(panel.requires);
      node.closest("article")?.toggleAttribute("hidden", Boolean(unsupported));
      try {
        setHtml(node, panel.id === "feed" ? feed(state, isPrivate, groups) : panel.render(state, isPrivate));
      } catch (err) {
        // One bad payload must not take down the other panels.
        console.error(`[clawsprawl] panel ${panel.id} failed to render:`, err);
        setHtml(node, empty("This panel could not be rendered."));
      }
    }
    markScrollable();
  };

  /** Paint at once, then at most every RENDER_INTERVAL_MS however many events arrive. */
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let renderedAt = 0;
  const queueRender = (): void => {
    renderTimer ??= setTimeout(() => {
      renderTimer = undefined;
      renderedAt = Date.now();
      render(store.getSnapshot());
    }, Math.max(0, renderedAt + CONFIG.RENDER_INTERVAL_MS - Date.now()));
  };

  // --- Data ----------------------------------------------------------------

  let fetching = false;
  let fetchAgain = false;

  /** Load a snapshot. Requests made meanwhile collapse into one follow-up. */
  async function load(): Promise<void> {
    if (fetching) {
      fetchAgain = true;
      return;
    }
    fetching = true;
    try {
      const response = await fetch(`${api}/dashboard.json`);
      if (response.status === 401) {
        // The operator session ended: reload into the public view.
        window.location.reload();
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      store.applySnapshot(await response.json());
    } catch (err) {
      // Keep the last good data on screen; the header says it is stale.
      console.warn("[clawsprawl] snapshot fetch failed:", err);
      store.setConnectionState("error");
    } finally {
      fetching = false;
      if (fetchAgain) {
        fetchAgain = false;
        void load();
      }
    }
  }

  let source: EventSource | undefined;
  let reopenTimer: ReturnType<typeof setTimeout> | undefined;
  let lastSeq = 0;

  function follow(): void {
    source = new EventSource(`${api}/events`);
    source.addEventListener("snapshot-updated", () => void load());
    source.addEventListener("gateway-event", (message) => {
      try {
        const event = JSON.parse((message as MessageEvent<string>).data);
        // The server replays its buffer on every (re)connect. Its numbers
        // only rise, even across a restart.
        if (event.seq <= lastSeq) return;
        lastSeq = event.seq;
        store.pushEvent(event);
      } catch {
        /* Skip a malformed event. */
      }
    });
    source.onerror = () => {
      // The browser retries dropped connections itself, but an HTTP error
      // (a proxy 502 during a restart) closes the stream for good.
      if (source?.readyState !== EventSource.CLOSED) return;
      clearTimeout(reopenTimer);
      reopenTimer = setTimeout(follow, CONFIG.SSE_REOPEN_DELAY_MS);
    };
  }

  const tick = (): void => {
    const loadedAt = Date.parse(store.getSnapshot().lastSuccessfulSnapshotAt ?? "");
    if (Date.now() - loadedAt > CONFIG.STALE_AFTER_MS) store.setStale(true);
    queueRender();
  };

  // --- Controls ------------------------------------------------------------

  byId("event-filters")?.addEventListener("change", (event) => {
    const { value, checked } = event.target as HTMLInputElement;
    groups = new Set(groups);
    if (checked) groups.add(value as EventGroup);
    else groups.delete(value as EventGroup);
    render(store.getSnapshot());
  });

  byId("operator-login")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = byId<HTMLInputElement>("operator-token")?.value.trim();
    if (!token) {
      setText("operator-feedback", "Enter your operator token.");
      return;
    }
    const response = await fetch("/api/private/session", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (response?.ok) window.location.reload();
    else setText("operator-feedback", response?.status === 429 ? "Too many attempts. Try again in 15 minutes." : "That token was not accepted.");
  });

  byId("operator-lock")?.addEventListener("click", async () => {
    await fetch("/api/private/session", { method: "DELETE" }).catch(() => null);
    window.location.reload();
  });

  trackSection();
  if (wall) keepAwake();

  // --- Start ---------------------------------------------------------------

  for (const { node } of panels) setHtml(node, skeleton());
  void load().then(() => {
    store.subscribe(queueRender);
    follow();
  });
  const timers = [setInterval(() => void load(), CONFIG.REFRESH_INTERVAL_MS), setInterval(tick, CONFIG.CLOCK_INTERVAL_MS)];
  window.addEventListener("pagehide", () => {
    timers.forEach(clearInterval);
    clearTimeout(reopenTimer);
    source?.close();
  });
  // Back/forward cache restores the page with its timers and stream stopped.
  window.addEventListener("pageshow", (event) => event.persisted && window.location.reload());
}

/** Mark the nav link of the section being read. */
function trackSection(): void {
  const links = new Map([...document.querySelectorAll<HTMLAnchorElement>(".section-nav a")].map((link) => [link.hash.slice(1), link]));
  if (links.size === 0 || typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(
    (entries) => {
      const current = entries.find((entry) => entry.isIntersecting);
      if (!current) return;
      for (const [id, link] of links) {
        if (id !== current.target.id) {
          link.removeAttribute("aria-current");
          continue;
        }
        link.setAttribute("aria-current", "true");
        // Small screens scroll the nav sideways: keep the current tab in view.
        link.closest("ul")?.scrollTo({ left: link.offsetLeft - 16 });
      }
    },
    // A band just below the sticky header: whichever section crosses it is current.
    { rootMargin: "-20% 0px -75% 0px" },
  );
  for (const id of links.keys()) {
    const section = byId(id);
    if (section) observer.observe(section);
  }
}
