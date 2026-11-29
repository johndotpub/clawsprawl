/**
 * Dashboard panel registry: the single source of truth for every panel's
 * DOM id, title, section, visibility and size. Used by both
 * `GatewayBootstrap.astro` (markup) and `bootstrap.ts` (lookup + render).
 *
 * Adding a panel: one entry here, one renderer in `PANEL_RENDERERS`
 * (bootstrap.ts), and its data source in `READ_RPCS` (server-service.ts).
 */

/** Page sections, in display order. Each becomes an `<h2>` + nav link. */
export const DASHBOARD_SECTIONS = [
  { id: "overview", title: "Overview" },
  { id: "agents", title: "Agents & Sessions" },
  { id: "schedules", title: "Schedules" },
  { id: "usage", title: "Models & Usage" },
  { id: "capabilities", title: "Capabilities" },
  { id: "infra", title: "Infrastructure" },
  { id: "activity", title: "Activity" },
] as const;

export type DashboardSectionId = (typeof DASHBOARD_SECTIONS)[number]["id"];

/** Grid footprint: sm = 1/3, md = 2/3, lg = full width (on wide screens). */
export type PanelSize = "sm" | "md" | "lg";

/** Tailwind column spans per size. 12-col track from `sm`, 3 columns from `xl`. */
export const PANEL_SIZE_CLASS: Record<PanelSize, string> = {
  sm: "sm:col-span-6 xl:col-span-4",
  md: "sm:col-span-12 xl:col-span-8",
  lg: "sm:col-span-12",
};

/** Declarative metadata for one dashboard panel. */
export interface DashboardPanelDefinition {
  /** Internal key used by bootstrap wiring and the renderer table. */
  key:
    | "statusListEl"
    | "healthListEl"
    | "agentListEl"
    | "sessionListEl"
    | "cronListEl"
    | "usageCostListEl"
    | "modelListEl"
    | "toolCatalogListEl"
    | "skillsListEl"
    | "skillProposalsListEl"
    | "memoryStatusListEl"
    | "presenceListEl"
    | "nodeFleetListEl"
    | "auditTimelineListEl";
  /** DOM id of the panel's list container. */
  id: string;
  /** Panel heading (plain text: no emoji, screen readers read them aloud). */
  title: string;
  section: DashboardSectionId;
  /** `public` panels render for everyone (summary data when locked). */
  visibility: "public" | "private";
  size: PanelSize;
  /**
   * Gateway method the panel depends on. When the gateway does not advertise
   * it, the panel is hidden instead of showing a permanent empty state.
   */
  requiresMethod?: string;
}

export const DASHBOARD_PANEL_DEFINITIONS: DashboardPanelDefinition[] = [
  { key: "statusListEl", id: "gateway-status-list", title: "Gateway", section: "overview", visibility: "public", size: "sm" },
  { key: "healthListEl", id: "gateway-health-list", title: "Channels", section: "overview", visibility: "public", size: "md" },
  { key: "agentListEl", id: "gateway-agent-list", title: "Agents", section: "agents", visibility: "public", size: "lg" },
  { key: "sessionListEl", id: "gateway-session-list", title: "Sessions", section: "agents", visibility: "private", size: "lg" },
  { key: "cronListEl", id: "gateway-cron-list", title: "Scheduled Jobs", section: "schedules", visibility: "public", size: "lg" },
  { key: "usageCostListEl", id: "gateway-usage-cost-list", title: "Token Usage", section: "usage", visibility: "public", size: "md" },
  { key: "modelListEl", id: "gateway-model-list", title: "Models", section: "usage", visibility: "private", size: "sm" },
  { key: "toolCatalogListEl", id: "gateway-tool-catalog-list", title: "Tools", section: "capabilities", visibility: "public", size: "sm" },
  { key: "skillsListEl", id: "gateway-skills-list", title: "Skills", section: "capabilities", visibility: "public", size: "sm" },
  { key: "skillProposalsListEl", id: "gateway-skill-proposals-list", title: "Skill Proposals", section: "capabilities", visibility: "private", size: "sm", requiresMethod: "skills.proposals.list" },
  { key: "memoryStatusListEl", id: "gateway-memory-status-list", title: "Memory", section: "infra", visibility: "private", size: "sm" },
  { key: "presenceListEl", id: "gateway-presence-list", title: "Clients", section: "infra", visibility: "private", size: "sm" },
  { key: "nodeFleetListEl", id: "gateway-node-fleet-list", title: "Nodes", section: "infra", visibility: "private", size: "sm", requiresMethod: "node.list" },
  { key: "auditTimelineListEl", id: "gateway-audit-timeline-list", title: "Audit Trail", section: "activity", visibility: "private", size: "lg", requiresMethod: "audit.activity.list" },
];

/** Panels shown to everyone. */
export const PUBLIC_DASHBOARD_PANELS = DASHBOARD_PANEL_DEFINITIONS.filter((panel) => panel.visibility === "public");

/** Panels that need an unlocked private session. */
export const PRIVATE_DASHBOARD_PANELS = DASHBOARD_PANEL_DEFINITIONS.filter((panel) => panel.visibility === "private");

/** The section that hosts the private live activity feed. */
const FEED_SECTION: DashboardSectionId = "activity";

/**
 * Sections with something to show in this view, with their panels. Used by
 * both the page body and the header nav, so a nav link never points at an
 * empty section.
 */
export function visibleSections(privateViewEnabled: boolean) {
  return DASHBOARD_SECTIONS.map((section) => ({
    ...section,
    panels: DASHBOARD_PANEL_DEFINITIONS.filter(
      (panel) => panel.section === section.id && (privateViewEnabled || panel.visibility === "public"),
    ),
    hasFeed: privateViewEnabled && section.id === FEED_SECTION,
  })).filter((section) => section.panels.length > 0 || section.hasFeed);
}
