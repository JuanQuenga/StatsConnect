import { cx } from "../lib/cx.ts";
import { sparklinePoints } from "../lib/sparkline.ts";

export type SparklineProps = {
  values: readonly number[];
  /** Accessible summary, e.g. "Trophies rising over 7 days". Without it the chart is decorative. */
  label?: string;
  width?: number;
  height?: number;
  /** `accent` (first chart series) or `muted`. */
  tone?: "accent" | "muted" | "positive" | "negative";
  className?: string;
};

/** Inline trend line (first chart series uses the game accent). */
export function Sparkline({ values, label, width = 64, height = 20, tone = "accent", className }: SparklineProps) {
  const points = sparklinePoints(values, width, height);
  return (
    <svg
      className={cx("sc-sparkline", `sc-sparkline--${tone}`, className)}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : "true"}
      focusable="false"
    >
      {points ? <polyline points={points} fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}
