import type { CSSProperties } from "react";
import { cx } from "../lib/cx.ts";

export type SkeletonProps = {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  /** `line` is a text-height bar, `block` a panel, `circle` an avatar. */
  shape?: "line" | "block" | "circle";
  className?: string;
};

/** Loading placeholder. Pulses unless the user prefers reduced motion. Hidden from assistive tech. */
export function Skeleton({ width, height, shape = "line", className }: SkeletonProps) {
  return <span aria-hidden="true" className={cx("sc-skeleton", `sc-skeleton--${shape}`, className)} style={{ width, height }} />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("sc-skeleton-text", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className="sc-skeleton sc-skeleton--line" style={{ width: index === lines - 1 ? "60%" : "100%" }} />
      ))}
    </span>
  );
}
