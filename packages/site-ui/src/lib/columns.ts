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
