import { useMemo, type ReactNode } from "react";
import { rateScale, type RateKind } from "../lib/rate.ts";
import type { SortState, SortValue } from "../lib/sort.ts";
import { DataTable, type DataTableColumn } from "../primitives/DataTable.tsx";
import { Entity, RankCell, type EntityProps } from "../primitives/Entity.tsx";
import { RateBar } from "../primitives/RateBar.tsx";

export type LeaderboardMetric<Row> = {
  key: string;
  header: ReactNode;
  value: (row: Row) => number | null | undefined;
  /** Formats the value for display. Default: `toLocaleString`. */
  format?: (value: number, row: Row) => ReactNode;
  /** Draws an inline rate bar (values are fractions). */
  rate?: RateKind;
  /** Kept on mobile. Default: the first metric. */
  primary?: boolean;
  sortable?: boolean;
};

export type LeaderboardColumn<Row> = DataTableColumn<Row>;

export type LeaderboardTableProps<Row> = {
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  getRank: (row: Row) => number;
  caption: ReactNode;
  /** Entity column header ("Player", "Clan", "Brawler"). */
  entityHeader: ReactNode;
  entity: (row: Row) => EntityProps;
  metrics: readonly LeaderboardMetric<Row>[];
  /** Extra non-metric columns after the metrics (clan, trend). Collapse on mobile. */
  extraColumns?: readonly DataTableColumn<Row>[];
  defaultSort?: SortState;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  manualSort?: boolean;
  loading?: boolean;
  empty?: ReactNode;
  locale?: string;
  /** Mobile expand button label (see `DataTable`). */
  expandLabel?: (row: Row, index: number) => string;
  /** Visually hidden header of the mobile expand column. */
  detailsLabel?: string;
  /** Table header sticks under the Site Navigation. Default true. */
  stickyHeader?: boolean;
  className?: string;
};

/**
 * DataTable with the ranking grammar: centred rank with podium tints, entity
 * column with a 24px icon, right-aligned tabular metrics, rate bars on win and
 * usage columns, sortable headers.
 */
export function LeaderboardTable<Row>({
  rows,
  getRowKey,
  getRank,
  caption,
  entityHeader,
  entity,
  metrics,
  extraColumns = [],
  defaultSort,
  sort,
  onSortChange,
  manualSort,
  loading,
  empty,
  locale,
  expandLabel,
  detailsLabel,
  stickyHeader,
  className,
}: LeaderboardTableProps<Row>) {
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const scales = new Map(metrics.filter((metric) => metric.rate).map((metric) => [metric.key, rateScale(rows.map(metric.value))]));
    return [
      { key: "rank", header: "#", role: "rank", sortValue: (row) => getRank(row), defaultDirection: "ascending", cell: (row) => <RankCell rank={getRank(row)} /> },
      { key: "entity", header: entityHeader, role: "entity", cell: (row) => <Entity {...entity(row)} /> },
      ...metrics.map<DataTableColumn<Row>>((metric) => ({
        key: metric.key,
        header: metric.header,
        role: "metric",
        primary: metric.primary,
        width: metric.rate ? "128px" : "112px",
        sortValue: metric.sortable === false ? undefined : (row): SortValue => metric.value(row),
        cell: (row) => {
          const value = metric.value(row);
          if (value === null || value === undefined || Number.isNaN(value)) return <span className="sc-muted">—</span>;
          const label = metric.format ? metric.format(value, row) : value.toLocaleString(locale);
          if (!metric.rate) return label;
          // Win rates read against a fixed 0–100% track; usage rescales to the column's best entry.
          return (
            <RateBar value={value} kind={metric.rate} max={metric.rate === "usage" ? scales.get(metric.key) : 1}>
              {label}
            </RateBar>
          );
        },
      })),
      ...extraColumns,
    ];
  }, [entity, entityHeader, extraColumns, getRank, locale, metrics, rows]);

  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={getRowKey}
      getRowRank={getRank}
      caption={caption}
      defaultSort={defaultSort}
      sort={sort}
      onSortChange={onSortChange}
      manualSort={manualSort}
      loading={loading}
      empty={empty}
      expandLabel={expandLabel}
      detailsLabel={detailsLabel}
      stickyHeader={stickyHeader}
      className={className}
    />
  );
}
