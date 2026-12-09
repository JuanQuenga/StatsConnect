import type { CSSProperties, ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";

export type StatDelta = {
  /** Already formatted, without sign glyph: "38", "1.2%". */
  value: ReactNode;
  direction: "up" | "down" | "flat";
  /** Accessible wording, e.g. "38 trophies gained today". Defaults to "up 38". */
  label?: string;
};

export type StatCardProps = {
  label: ReactNode;
  /** Already formatted value. Rendered tabular. */
  value: ReactNode;
  delta?: StatDelta;
  /** Caption under the value: "best 7,650", "season". */
  hint?: ReactNode;
  icon?: ReactNode;
  /** `xl` uses the 36px display stat for hero stats. */
  size?: "md" | "xl";
  className?: string;
};

const deltaGlyph = { up: "▲", down: "▼", flat: "–" } as const;

/** A labelled number: label (12px uppercase), value (20px tabular), optional delta and hint. */
export function StatCard({ label, value, delta, hint, icon, size = "md", className }: StatCardProps) {
  return (
    <dl className={cx(bem("sc-stat", { xl: size === "xl" }), className)}>
      <dt className="sc-stat__label">
        {icon ? <span className="sc-stat__icon" aria-hidden="true">{icon}</span> : null}
        {label}
      </dt>
      <dd className="sc-stat__value">
        <span className="sc-num">{value}</span>
        {delta ? (
          <span className={bem("sc-delta", { [delta.direction]: true })}>
            <span aria-hidden="true">{deltaGlyph[delta.direction]}</span>
            <span className="sc-num" aria-hidden={delta.label ? "true" : undefined}>{delta.value}</span>
            {delta.label ? <span className="sc-visually-hidden">{delta.label}</span> : null}
          </span>
        ) : null}
      </dd>
      {hint ? <dd className="sc-stat__hint">{hint}</dd> : null}
    </dl>
  );
}

/** A responsive row of StatCards (auto-fit, min 132px each; `columns` fixes the desktop count). */
export function StatGrid({ children, className, columns }: { children: ReactNode; className?: string; columns?: number }) {
  return (
    <div className={cx("sc-stat-grid", className)} style={columns ? ({ "--sc-stat-columns": columns } as CSSProperties) : undefined}>
      {children}
    </div>
  );
}
