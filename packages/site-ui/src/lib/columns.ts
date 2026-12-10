/**
 * Mobile column collapse for ranking tables. Under 640px a table keeps rank,
 * entity and one primary metric; every other column moves into an expandable
 * detail row, so there is never a horizontal page scroll.
 */
export type ColumnRole = "rank" | "entity" | "metric" | "text";

export type CollapsibleColumn = Readonly<{
  key: string;
  role?: ColumnRole;
  /** The metric that stays visible on mobile. Default: the first metric column. */
  primary?: boolean;
  /** Stays visible on mobile whatever its role (side-by-side comparison columns). */
  pinned?: boolean;
}>;

export type ColumnPartition<Column> = Readonly<{
  /** Columns visible at every width, in their original order. */
  pinned: Column[];
  /** Columns hidden on mobile and shown in the expandable detail row. */
  collapsed: Column[];
  /** Key of the primary metric, if the table has one. */
  primaryKey: string | null;
}>;

export function primaryMetricKey(columns: readonly CollapsibleColumn[]): string | null {
  const flagged = columns.find((column) => column.primary);
  if (flagged) return flagged.key;
  return columns.find((column) => column.role === "metric")?.key ?? null;
}

export function partitionColumns<Column extends CollapsibleColumn>(columns: readonly Column[]): ColumnPartition<Column> {
  const primaryKey = primaryMetricKey(columns);
  const hasEntity = columns.some((column) => column.role === "entity");
  const pinned: Column[] = [];
  const collapsed: Column[] = [];
  let keptFallbackText = false;
  for (const column of columns) {
    const role = column.role ?? "text";
    let keep = role === "rank" || role === "entity" || column.key === primaryKey || column.pinned === true;
    // A table without an entity column keeps its first text column as the row label.
    if (!keep && !hasEntity && !keptFallbackText && role === "text") {
      keep = true;
      keptFallbackText = true;
    }
    (keep ? pinned : collapsed).push(column);
  }
  return { pinned, collapsed, primaryKey };
}

/** Container widths (px) a table can collapse below. 640 is the default (phones and narrow side columns). */
export const tableCollapseWidths = [640, 800, 960, 1120, 1280] as const;
export type TableCollapseWidth = (typeof tableCollapseWidths)[number];

/** The narrowest an entity (or other flexible) column may get before the table collapses. */
const flexibleMin = { entity: 160, text: 96, metric: 72, rank: 56 } as const;

/**
 * The container width under which a table must collapse so its flexible
 * columns (no fixed px width, the entity above all) keep a readable minimum:
 * the sum of fixed px widths plus each flexible column's minimum, rounded to
 * the nearest of `tableCollapseWidths` (640 at least). A table whose
 * fixed columns already fill a tablet-width container (two 380px deck columns)
 * collapses at 800 rather than squeezing its opponent column to nothing.
 */
export function tableCollapseWidth(columns: readonly (CollapsibleColumn & { width?: string })[]): TableCollapseWidth {
  // Nothing to fold away: collapsing would change nothing.
  if (!partitionColumns(columns).collapsed.length) return 640;
  const needed = columns.reduce((sum, column) => {
    const px = column.width && /^\d+(\.\d+)?px$/.test(column.width.trim()) ? Number.parseFloat(column.width) : null;
    return sum + (px ?? flexibleMin[column.role ?? "text"]);
  }, 0);
  // The nearest threshold (ties round up): a flexible column may lose up to
  // 80px of its minimum just above the threshold, never collapse early by more.
  return tableCollapseWidths.reduce((best, width) => (Math.abs(width - needed) <= Math.abs(best - needed) ? width : best));
}
