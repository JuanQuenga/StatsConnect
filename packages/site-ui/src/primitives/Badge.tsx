import type { HTMLAttributes } from "react";
import { bem, cx } from "../lib/cx.ts";

export type BadgeTone = "neutral" | "accent" | "positive" | "negative" | "warning" | "info";

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
  /** 999px pill instead of the 4px chip radius. */
  pill?: boolean;
};

/**
 * 20px chip, 4px radius. Tones tint text and border over a neutral surface;
 * the accent tone is a signal (accent text and border), never an accent fill.
 */
export function Badge({ tone = "neutral", pill, className, ...props }: BadgeProps) {
  return <span className={cx(bem("sc-badge", { [tone]: true, pill }), className)} {...props} />;
}
