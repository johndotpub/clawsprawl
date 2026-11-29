/**
 * Dashboard renderer entrypoint.
 *
 * Re-exports shared renderer helpers and panel renderers from modularized
 * submodules to keep existing imports stable.
 */

export {
 escapeHtml,
 eventBucket,
 formatAge,
 formatContextWindow,
 renderSkeletonRows,
} from "./renderers/shared";

export {
 renderAuditTimelineRows,
 renderChannelsStatusRows,
 renderCronRows,
 renderCronSchedulerRows,
 renderEventRows,
 renderHealthRows,
 renderMemoryStatusRows,
 renderModelRows,
 renderNodeFleetRows,
 renderPresenceRows,
 renderSessionRows,
 renderSkillsRows,
 renderSkillProposalRows,
 renderStatusRows,
 renderToolCatalogRows,
 renderUsageCostRows,
 renderUsageTimeseriesRows,
} from "./renderers/panels";
