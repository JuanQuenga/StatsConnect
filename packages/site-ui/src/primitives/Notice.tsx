import type { ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";

export type NoticeTone = "neutral" | "info" | "positive" | "negative" | "warning";

export type NoticeProps = {
  /** Tints the left rule, border and icon; the surface stays neutral. Default "neutral". */
  tone?: NoticeTone;
  /** Bold first line. */
  title?: ReactNode;
  children?: ReactNode;
  /** Leading icon (decorative). */
  icon?: ReactNode;
  /** Trailing slot: a retry button, a link. */
  action?: ReactNode;
  /** Default: "alert" for negative, otherwise "status". */
  role?: "status" | "alert" | "note";
  className?: string;
};

/** Inline state message (error, stale data, saved, info) on a neutral surface. */
export function Notice({ tone = "neutral", title, children, icon, action, role, className }: NoticeProps) {
  return (
    <div role={role ?? (tone === "negative" ? "alert" : "status")} className={cx(bem("sc-notice", { [tone]: tone !== "neutral" }), className)}>
      {icon ? (
        <span className="sc-notice__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="sc-notice__body">
        {title ? <strong className="sc-notice__title">{title}</strong> : null}
        {children ? <span>{children}</span> : null}
      </div>
      {action ? <div className="sc-notice__action">{action}</div> : null}
    </div>
  );
}
