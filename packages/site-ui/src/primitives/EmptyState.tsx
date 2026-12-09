import type { ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";

export type EmptyStateProps = {
  /** Short statement, e.g. "No players match". A paragraph, not a heading, so it never changes a page's heading order. */
  title: ReactNode;
  detail?: ReactNode;
  /** Leading icon (decorative). */
  icon?: ReactNode;
  /** A call to action under the copy. */
  action?: ReactNode;
  /** Less vertical padding, for use inside a card or table cell. */
  compact?: boolean;
  className?: string;
};

/** Dashed placeholder for a list or section with nothing to show yet. */
export function EmptyState({ title, detail, icon, action, compact = false, className }: EmptyStateProps) {
  return (
    <div className={cx(bem("sc-empty", { compact }), className)}>
      {icon ? (
        <span className="sc-empty__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <p className="sc-empty__title">{title}</p>
      {detail ? <p className="sc-empty__detail">{detail}</p> : null}
      {action ? <div className="sc-empty__action">{action}</div> : null}
    </div>
  );
}
