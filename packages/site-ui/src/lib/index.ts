// Pure logic, importable from Node without a bundler (`@statsconnect/site-ui/logic`).
export { bem, cx, type ClassValue } from "./cx.ts";
export { ariaSort, compareValues, nextSort, sortRows, type SortDirection, type SortState, type SortValue } from "./sort.ts";
export { partitionColumns, primaryMetricKey, type CollapsibleColumn, type ColumnPartition, type ColumnRole } from "./columns.ts";
export { assignTiersByScore, defaultTierDistribution, groupByTier, isTier, tiers, type Tier, type TierGroup } from "./tiers.ts";
export { clamp, rateFill, rateScale, rateTone, rateWidth, type RateKind, type RateTone } from "./rate.ts";
export { podiumTone, type PodiumTone } from "./podium.ts";
export { sparklinePoints } from "./sparkline.ts";
export {
  statCardMinWidth,
  statDeltaPx,
  statGridBreakpoints,
  statGridColumns,
  statGridGap,
  statGridOrphanSpan,
  statGridPlan,
  statGridStyle,
  statLabelWordPx,
  statValueEm,
  type StatGridItem,
  type StatGridPlan,
} from "./stat-grid.ts";
