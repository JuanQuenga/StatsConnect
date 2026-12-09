import type { ComponentProps, ReactNode } from "react";
import { Card, SectionHeader as ShellSectionHeader } from "@statsconnect/site-ui";
import { brawlerBorderUrl } from "@/lib/artwork";
import type { Tier } from "@/lib/meta-board";
import type { BrawlerCatalogItem, MapListItem } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ModeInfo = { id: number; name: string; imageUrl?: string; color?: string };

/** Catalog lookups shared by every meta board section. */
export type MetaLookups = {
  brawlers: ReadonlyMap<number, BrawlerCatalogItem>;
  maps: ReadonlyMap<number, MapListItem>;
  modes: ReadonlyMap<number, ModeInfo>;
  mapModes: ReadonlyMap<number, number | undefined>;
};

export function brawlerName(lookups: MetaLookups, id: number) {
  return lookups.brawlers.get(id)?.name || `#${id}`;
}

/** Tier tones, the same semantic tokens the shared TierList uses. */
export const TIER_TONES: Record<Tier, string> = {
  S: "var(--sc-rank-1)",
  A: "var(--sc-positive)",
  B: "var(--sc-info)",
  C: "var(--sc-fg-2)",
  D: "var(--sc-negative)",
};

export function signed(value: number, digits = 2) {
  const fixed = value.toFixed(digits);
  if (Number(fixed) === 0) return (0).toFixed(digits);
  return value > 0 ? `+${fixed}` : fixed;
}

export function BrawlerPortrait({ id, name, className }: { id: number; name: string; className?: string }) {
  return (
    <img
      src={brawlerBorderUrl(id)}
      alt={name}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn("aspect-square shrink-0 rounded-md bg-secondary object-cover", className)}
    />
  );
}

export function SectionHeader({ id, title, detail, action }: { id: string; title: string; detail?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3">
      <ShellSectionHeader id={id} title={title} action={action} />
      {detail ? <p className="-mt-1 text-sm text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

/** A board section on the elevation-1 card surface. */
export function Panel({ className, children, ...props }: ComponentProps<"section">) {
  return (
    <Card className={cn("p-4", className)} {...props}>
      {children}
    </Card>
  );
}

export function TierBadge({ tier, className }: { tier: Tier | null; className?: string }) {
  if (!tier) return <span className={cn("text-muted-foreground", className)}>—</span>;
  return (
    <span
      className={cn("inline-grid size-5 place-items-center rounded-sm border font-display text-xs font-bold", className)}
      style={{ color: TIER_TONES[tier], borderColor: TIER_TONES[tier] }}
    >
      {tier}
    </span>
  );
}
