import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";

export type FilterBarProps = {
  /** Compact controls on the left: `<Select size="sm">`s, toggles. */
  filters?: ReactNode;
  /** Row filter on the right (`<Input size="sm" type="search">`). */
  search?: ReactNode;
  /** Trailing actions (export, reset). */
  actions?: ReactNode;
  /** Accessible name of the group. Default "Filters". */
  label?: string;
  className?: string;
};

/** The row between Tabs and the table on every ranking and meta page. Wraps on narrow screens. */
export function FilterBar({ filters, search, actions, label = "Filters", className }: FilterBarProps) {
  return (
    <div role="group" aria-label={label} className={cx("sc-filterbar", className)}>
      {filters ? <div className="sc-filterbar__filters">{filters}</div> : null}
      {search || actions ? (
        <div className="sc-filterbar__end">
          {search}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
