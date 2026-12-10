export type SortDirection = "ascending" | "descending";
export type SortState = Readonly<{ key: string; direction: SortDirection }> | null;
export type SortValue = number | string | boolean | Date | null | undefined;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function isMissing(value: SortValue): value is null | undefined {
  return value === null || value === undefined || (typeof value === "number" && Number.isNaN(value));
}

function comparable(value: Exclude<SortValue, null | undefined>): number | string {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

/** Ascending comparison of two present values. Strings use a numeric-aware, case-insensitive collator. */
export function compareValues(a: Exclude<SortValue, null | undefined>, b: Exclude<SortValue, null | undefined>): number {
  const left = comparable(a);
  const right = comparable(b);
  if (typeof left === "number" && typeof right === "number") return left - right;
  return collator.compare(String(left), String(right));
}

/**
 * Stable sort. Missing values (null, undefined, NaN) always sort last, whichever
 * the direction, so a "descending trophies" table never opens on blanks.
 */
export function sortRows<Row>(rows: readonly Row[], getValue: (row: Row) => SortValue, direction: SortDirection): Row[] {
  const sign = direction === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: getValue(row) }))
    .sort((a, b) => {
      const aMissing = isMissing(a.value);
      const bMissing = isMissing(b.value);
      if (aMissing || bMissing) return aMissing === bMissing ? a.index - b.index : aMissing ? 1 : -1;
      const order = compareValues(a.value as Exclude<SortValue, null | undefined>, b.value as Exclude<SortValue, null | undefined>);
      return order === 0 ? a.index - b.index : order * sign;
    })
    .map((entry) => entry.row);
}

/**
 * Header click: a new column opens in its own default direction (numbers
 * usually descending), the same column flips.
 */
export function nextSort(current: SortState, key: string, defaultDirection: SortDirection = "descending"): SortState {
  if (!current || current.key !== key) return { key, direction: defaultDirection };
  return { key, direction: current.direction === "ascending" ? "descending" : "ascending" };
}

/** Value of `aria-sort` for a column header. */
export function ariaSort(state: SortState, key: string): SortDirection | "none" {
  return state && state.key === key ? state.direction : "none";
}
