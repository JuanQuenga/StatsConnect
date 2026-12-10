import { Children, isValidElement, type CSSProperties, type ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { statGridPlan, statGridStyle, type StatGridDensity, type StatGridItem } from "../lib/stat-grid.ts";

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

const plainText = (node: ReactNode): string | null => (typeof node === "string" || typeof node === "number" ? String(node) : null);

/**
 * A row of StatCards. The column count follows the grid's own width (a
 * container query), never more columns than the widest value fits: two on a
 * phone, three or more only when the values fit. `columns` caps the count
 * (default: one per card, at most six). Every card in the grid shares one value
 * size, which steps down before a number would clip, and label / value / hint
 * line up across a row.
 */
export function StatGrid({
  children,
  className,
  columns,
  density = "md",
}: {
  children: ReactNode;
  className?: string;
  columns?: number;
  /** `compact` plans for the 16px values of a compact PlayerHeader. */
  density?: StatGridDensity;
}) {
  const items: StatGridItem[] = Children.toArray(children)
    .filter(isValidElement)
    .map((child) => {
      const props = (child.type === StatCard ? child.props : {}) as Partial<StatCardProps>;
      return { value: plainText(props.value ?? null), label: plainText(props.label ?? null), delta: props.delta ? plainText(props.delta.value) : null, xl: props.size === "xl" };
    });
  const style = {
    ...(columns ? { "--sc-stat-columns": columns } : {}),
    ...(items.length ? statGridStyle(statGridPlan(items, columns, density)) : {}),
  } as CSSProperties;
  return (
    <div className="sc-stat-grid-host">
      <div className={cx("sc-stat-grid", items.length ? "sc-stat-grid--planned" : null, className)} style={style}>
        {children}
      </div>
    </div>
  );
}
