/**
 * Panel registry: the single source of truth for every panel's id, title,
 * section, visibility, size and renderer. `GatewayBootstrap.astro` builds the
 * markup from it and `bootstrap.ts` renders into it.
 *
 * Adding a panel is one entry here and one function in renderers.ts.
 */
import type { Html } from "./html";
import * as render from "./renderers";
import type { DashboardState } from "./store";

/** Page sections, in display order. */
const SECTIONS = [
  { id: "overview", title: "Overview" },
  { id: "agents", title: "Agents" },
  { id: "automation", title: "Automation" },
  { id: "usage", title: "Usage" },
  { id: "capabilities", title: "Capabilities" },
  { id: "infrastructure", title: "Infrastructure" },
  { id: "activity", title: "Activity" },
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

/** Grid footprint on wide screens: 1/3, 2/3 or the full width. */
type PanelSize = "sm" | "md" | "lg";

export interface Panel {
  id: string;
  title: string;
  section: SectionId;
  size: PanelSize;
  render: (state: DashboardState, isPrivate: boolean) => Html;
  /** Shown to everyone, with summary data only. Default: operators only. */
  public?: { size: PanelSize };
  /** Hidden when the gateway does not advertise this method. */
  requires?: string;
}

export const PANELS: Panel[] = [
  { id: "attention", title: "Needs attention", section: "overview", size: "md", render: render.attention },
  { id: "gateway", title: "Gateway", section: "overview", size: "sm", render: render.gateway, public: { size: "sm" } },
  { id: "channels", title: "Channels", section: "overview", size: "md", render: render.channels, public: { size: "md" } },
  { id: "host", title: "Host", section: "overview", size: "sm", render: render.host, requires: "system.info" },
  { id: "agents", title: "Agents", section: "agents", size: "sm", render: render.agents, public: { size: "lg" } },
  { id: "sessions", title: "Sessions", section: "agents", size: "md", render: render.sessions },
  { id: "jobs", title: "Scheduled jobs", section: "automation", size: "lg", render: render.jobs, public: { size: "sm" } },
  { id: "usage", title: "Token usage", section: "usage", size: "md", render: render.usage, public: { size: "md" } },
  { id: "quotas", title: "Quotas & sign-ins", section: "usage", size: "sm", render: render.quotas },
  { id: "breakdown", title: "Where tokens go", section: "usage", size: "lg", render: render.breakdown },
  { id: "models", title: "Models", section: "capabilities", size: "sm", render: render.models },
  { id: "tools", title: "Tools", section: "capabilities", size: "sm", render: render.tools },
  { id: "skills", title: "Skills", section: "capabilities", size: "sm", render: render.skills },
  { id: "nodes", title: "Nodes", section: "infrastructure", size: "md", render: render.nodes },
  { id: "clients", title: "Clients", section: "infrastructure", size: "sm", render: render.clients },
  { id: "queues", title: "Work queues", section: "infrastructure", size: "md", render: render.queues, requires: "diagnostics.lanes" },
  { id: "memory", title: "Memory", section: "infrastructure", size: "sm", render: render.memory },
  { id: "feed", title: "Live activity", section: "activity", size: "md", render: render.feed },
  { id: "audit", title: "Audit trail", section: "activity", size: "sm", render: render.audit, requires: "audit.activity.list" },
];

/** Panels this view may show, with the size they take in it. */
export function visiblePanels(isPrivate: boolean): Panel[] {
  return isPrivate ? PANELS : PANELS.flatMap((panel) => (panel.public ? [{ ...panel, size: panel.public.size }] : []));
}

/**
 * The page outline. Operators get one section per area; the public status
 * page is a single grid that fits on one screen.
 */
export function visibleSections(isPrivate: boolean): Array<{ id: string; title: string; panels: Panel[] }> {
  const panels = visiblePanels(isPrivate);
  if (!isPrivate) return [{ id: "overview", title: "Fleet status", panels }];
  return SECTIONS.map((section) => ({ ...section, panels: panels.filter((panel) => panel.section === section.id) })).filter(
    (section) => section.panels.length > 0,
  );
}
