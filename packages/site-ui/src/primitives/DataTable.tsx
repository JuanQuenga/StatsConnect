import { Fragment, useId, useMemo, useState, type ReactNode } from "react";
import { partitionColumns, tableCollapseWidth, type ColumnRole } from "../lib/columns.ts";
import { bem, cx } from "../lib/cx.ts";
import { podiumTone } from "../lib/podium.ts";
import { ariaSort, nextSort, sortRows, type SortDirection, type SortState, type SortValue } from "../lib/sort.ts";

export type DataTableColumn<Row> = {
  key: string;
  header: ReactNode;
  /**
   * `rank` and `entity` stay visible on mobile together with the primary
   * metric; everything else collapses into the expandable detail row.
   * `metric` columns are right-aligned and tabular.
   */
  role?: ColumnRole;
  /** The metric kept on mobile. Default: the first `metric` column. */
  primary?: boolean;
  /** Keeps this column visible on mobile too (e.g. the two sides of a comparison). Keep pinned columns few and narrow. */
  pinned?: boolean;
  align?: "start" | "end" | "center";
  /** Makes the column sortable. */
  sortValue?: (row: Row) => SortValue;
  /** Direction on first click. Default: descending for metrics, ascending otherwise. */
  defaultDirection?: SortDirection;
  cell: (row: Row, index: number) => ReactNode;
  /** CSS width of the column, e.g. "112px" or "24%" (the table uses fixed layout). Rank columns default to 56px (40px on mobile). */
  width?: string;
  /** Label in the mobile detail row. Default: `header`. */
  detailLabel?: ReactNode;
};

export type DataTableProps<Row> = {
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row, index: number) => string;
  /** Table caption. Visually hidden unless `showCaption`. Required for a named table. */
  caption: ReactNode;
  showCaption?: boolean;
  /** Controlled sort. */
  sort?: SortState;
  defaultSort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** Rows arrive already sorted (server-side); headers still announce and change the sort. */
  manualSort?: boolean;
  /** Rank for podium tints (1–3). */
  getRowRank?: (row: Row) => number | null | undefined;
  /** Shown in a full-width cell when there are no rows. */
  empty?: ReactNode;
  /** Renders skeleton rows instead of data. */
  loading?: boolean;
  loadingRows?: number;
  /** Accessible label of the mobile expand button. Default "Show details for row N". */
  expandLabel?: (row: Row, index: number) => string;
  /** Visually hidden header of the mobile expand column. Default "Details". */
  detailsLabel?: string;
  /** Table header sticks under the Site Navigation. Default true. */
  stickyHeader?: boolean;
  className?: string;
};

function alignOf<Row>(column: DataTableColumn<Row>): "start" | "end" | "center" {
  return column.align ?? (column.role === "metric" ? "end" : column.role === "rank" ? "center" : "start");
}

/**
 * A real `<table>`: sortable headers are buttons inside `<th aria-sort>`, the
 * entity cell is the row header, 40px rows, podium tints for ranks 1–3. Under
 * 640px it keeps rank, entity and the primary metric and moves the rest into
 * an expandable detail row, so the page never scrolls sideways. A table whose
 * fixed px column widths leave its entity column under 160px collapses at a
 * wider container width (800–1280, from `tableCollapseWidth`).
 */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  caption,
  showCaption = false,
  sort: controlledSort,
  defaultSort = null,
  onSortChange,
  manualSort = false,
  getRowRank,
  empty = "No rows match these filters.",
  loading = false,
  loadingRows = 8,
  expandLabel,
  detailsLabel = "Details",
  stickyHeader = true,
  className,
}: DataTableProps<Row>) {
  const [uncontrolledSort, setUncontrolledSort] = useState<SortState>(defaultSort);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const sort = controlledSort !== undefined ? controlledSort : uncontrolledSort;
  const baseId = useId();
  const { collapsed } = useMemo(() => partitionColumns(columns), [columns]);
  const collapseWidth = useMemo(() => tableCollapseWidth(columns), [columns]);
  const collapsedKeys = useMemo(() => new Set(collapsed.map((column) => column.key)), [collapsed]);
  // The detail toggle column only exists when there are data rows to expand.
  const hasDetail = collapsed.length > 0 && !loading && rows.length > 0;
  const rowHeaderKey = (columns.find((column) => column.role === "entity") ?? columns.find((column) => column.role !== "rank"))?.key;

  const sortedRows = useMemo(() => {
    if (manualSort || !sort) return rows;
    const column = columns.find((candidate) => candidate.key === sort.key);
    return column?.sortValue ? sortRows(rows, column.sortValue, sort.direction) : rows;
  }, [columns, manualSort, rows, sort]);

  function changeSort(column: DataTableColumn<Row>) {
    const next = nextSort(sort, column.key, column.defaultDirection ?? (column.role === "metric" ? "descending" : "ascending"));
    if (controlledSort === undefined) setUncontrolledSort(next);
    onSortChange?.(next);
  }

  function toggle(key: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const columnClass = (column: DataTableColumn<Row>) =>
    cx(
      `sc-cell--${alignOf(column)}`,
      column.role === "rank" && "sc-cell--rank",
      column.role === "entity" && "sc-cell--entity",
      column.role === "metric" && "sc-num",
      collapsedKeys.has(column.key) && "sc-col--collapsible",
      sort?.key === column.key && "is-sorted",
    );
  const totalColumns = columns.length + (hasDetail ? 1 : 0);
  // Collapsed, hidden columns create no table columns, so a spanning cell must
  // span only the visible ones: a larger colSpan adds empty tracks and squeezes
  // the visible header into part of the width.
  const visibleColumns = columns.length - collapsed.length + (hasDetail ? 1 : 0);

  return (
    <div className={cx(bem("sc-table-wrap", { sticky: stickyHeader, [`collapse-${collapseWidth}`]: collapseWidth > 640 }), className)}>
      <table className="sc-table" aria-busy={loading || undefined}>
        <caption className={showCaption ? "sc-table__caption" : "sc-visually-hidden"}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => {
              const sortable = Boolean(column.sortValue);
              const state = ariaSort(sort, column.key);
              return (
                <th key={column.key} scope="col" aria-sort={sortable ? state : undefined} className={cx("sc-th", columnClass(column))} style={column.width ? { width: column.width } : undefined}>
                  {sortable ? (
                    <button type="button" className="sc-th__sort" onClick={() => changeSort(column)}>
                      <span>{column.header}</span>
                      <span className="sc-th__arrow" aria-hidden="true">
                        <svg viewBox="0 0 10 12" width="8" height="10" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" focusable="false">
                          {state !== "descending" ? <path d="M2 4.5 5 1.5 8 4.5" /> : null}
                          {state !== "ascending" ? <path d="M2 7.5 5 10.5 8 7.5" /> : null}
                        </svg>
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
            {hasDetail ? (
              <th scope="col" className="sc-th sc-col--toggle">
                <span className="sc-visually-hidden">{detailsLabel}</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {loading
            ? Array.from({ length: loadingRows }, (_, index) => (
                <tr key={`loading-${index}`} className="sc-tr" aria-hidden="true">
                  {columns.map((column) => (
                    <td key={column.key} className={cx("sc-td", columnClass(column))}>
                      <span className="sc-skeleton sc-skeleton--line" />
                    </td>
                  ))}
                  {hasDetail ? <td className="sc-td sc-col--toggle" /> : null}
                </tr>
              ))
            : null}
          {!loading && sortedRows.length === 0 ? (
            <tr className="sc-tr">
              <td className="sc-td sc-table__empty" colSpan={totalColumns}>
                {empty}
              </td>
              {collapsed.length ? (
                <td className="sc-td sc-table__empty sc-table__empty--collapsed" colSpan={columns.length - collapsed.length}>
                  {empty}
                </td>
              ) : null}
            </tr>
          ) : null}
          {!loading &&
            sortedRows.map((row, index) => {
              const key = getRowKey(row, index);
              const isOpen = expanded.has(key);
              const detailId = `${baseId}-detail-${index}`;
              const tone = podiumTone(getRowRank?.(row));
              return (
                <Fragment key={key}>
                  <tr className={cx("sc-tr", tone && `sc-tr--${tone}`, isOpen && "is-expanded")}>
                    {columns.map((column) => {
                      const Cell = column.key === rowHeaderKey ? "th" : "td";
                      return (
                        <Cell key={column.key} scope={Cell === "th" ? "row" : undefined} className={cx("sc-td", columnClass(column))}>
                          {column.cell(row, index)}
                        </Cell>
                      );
                    })}
                    {hasDetail ? (
                      <td className="sc-td sc-col--toggle">
                        <button
                          type="button"
                          className="sc-row-toggle"
                          aria-expanded={isOpen}
                          aria-controls={detailId}
                          aria-label={expandLabel?.(row, index) ?? `Show details for row ${index + 1}`}
                          onClick={() => toggle(key)}
                        >
                          <span aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg></span>
                        </button>
                      </td>
                    ) : null}
                  </tr>
                  {hasDetail ? (
                    <tr id={detailId} className="sc-tr-detail" hidden={!isOpen}>
                      {/* Only shown while the table is collapsed. */}
                      <td colSpan={visibleColumns}>
                        <dl className="sc-tr-detail__list">
                          {collapsed.map((column) => (
                            <div key={column.key} className="sc-tr-detail__item">
                              <dt>{column.detailLabel ?? column.header}</dt>
                              <dd className={column.role === "metric" ? "sc-num" : undefined}>{column.cell(row, index)}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
        </tbody>
      </table>
    </div>
  );
}
