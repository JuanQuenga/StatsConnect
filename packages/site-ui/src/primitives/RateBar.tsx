import type { ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { rateTone, rateWidth, type RateKind } from "../lib/rate.ts";

export type RateBarProps = {
  /** Rate as a fraction (0.542). */
  value: number | null | undefined;
  /** Already formatted label ("54.2%"). */
  children: ReactNode;
  /** Track maximum (see `rateScale`). Default 1. */
  max?: number;
  /** Win rates above `baseline` use `--sc-positive`; usage is always `--sc-fg-3`. */
  kind?: RateKind;
  baseline?: number;
  className?: string;
};

/** A number with a quiet bar behind it, so a table column reads as a chart. */
export function RateBar({ value, children, max = 1, kind = "win", baseline = 0.5, className }: RateBarProps) {
  return (
    <span className={cx(bem("sc-rate", { [rateTone(value, kind, baseline)]: true }), className)}>
      <span className="sc-rate__bar" aria-hidden="true" style={{ width: rateWidth(value, max) }} />
      <span className="sc-rate__value sc-num">{children}</span>
    </span>
  );
}
