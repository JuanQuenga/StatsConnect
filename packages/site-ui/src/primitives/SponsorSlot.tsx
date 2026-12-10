import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";

export type SponsorSlotVariant = "banner" | "inline" | "card";

export type SponsorSlotProps = {
  /** Off by default: renders nothing until explicitly enabled. */
  enabled?: boolean;
  /** Reserves fixed vertical space so enabling a placement causes zero layout shift. */
  variant?: SponsorSlotVariant;
  /** Accessible label and muted eyebrow shown above the placement. */
  label?: string;
  /** Placement content (house Plus upsell, sponsor message, or external ad mount). */
  children?: ReactNode;
  className?: string;
};

/**
 * Inert, token-styled container for a sponsor, ad, or StatsConnect+ placement.
 * Makes no network calls and loads no scripts; off by default (`enabled={false}`).
 */
export function SponsorSlot({
  enabled = false,
  variant = "banner",
  label = "Sponsored",
  children,
  className,
}: SponsorSlotProps) {
  if (!enabled) return null;

  return (
    <aside aria-label={label} className={cx("sc-sponsor", `sc-sponsor--${variant}`, className)}>
      <p className="sc-sponsor__label">{label}</p>
      <div className="sc-sponsor__body">{children}</div>
    </aside>
  );
}
