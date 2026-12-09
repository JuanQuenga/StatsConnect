import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { groupByTier, type Tier, type TierGroup } from "../lib/tiers.ts";
import { EntityChip, type EntityIcon } from "../primitives/Entity.tsx";

export type TierItem = {
  key: string;
  name: ReactNode;
  href?: string;
  icon?: EntityIcon;
  /** Trailing value on the chip, e.g. "56.1%". */
  meta?: ReactNode;
  /** Makes the chip a button (see `EntityChip`). */
  onSelect?: () => void;
  pressed?: boolean;
  /** Accessible name of the chip. */
  label?: string;
};

export type TierListProps<Item extends TierItem = TierItem> = {
  /** Either pre-grouped rows… */
  groups?: readonly TierGroup<Item>[];
  /** …or items plus a tier accessor. */
  items?: readonly Item[];
  getTier?: (item: Item) => Tier | string | null | undefined;
  /** Accessible name, e.g. "Brawler tier list". */
  label: string;
  /** Hide empty tiers. Default false (the grid keeps its height). */
  hideEmpty?: boolean;
  emptyLabel?: ReactNode;
  className?: string;
};

/**
 * Meta tier list: rows S to D of entity chips. Each row is a list with the
 * tier letter as its label. Tier letters use the podium/semantic tokens, never
 * the game accent.
 */
export function TierList<Item extends TierItem = TierItem>({ groups, items = [], getTier, label, hideEmpty = false, emptyLabel = "None", className }: TierListProps<Item>) {
  const rows = groups ?? groupByTier(items, (item) => (getTier ? getTier(item) : null), { includeEmpty: !hideEmpty });
  return (
    <section className={cx("sc-tierlist", className)} aria-label={label}>
      {rows
        .filter((row) => !hideEmpty || row.items.length > 0)
        .map((row) => {
          return (
            <div key={row.tier} className={`sc-tier sc-tier--${row.tier.toLowerCase()}`}>
              <div className="sc-tier__letter" aria-hidden="true">
                {row.tier}
              </div>
              {row.items.length ? (
                <ul className="sc-tier__items" aria-label={`${row.tier} tier`}>
                  {row.items.map((item) => (
                    <li key={item.key}>
                      <EntityChip name={item.name} href={item.href} icon={item.icon} meta={item.meta} onSelect={item.onSelect} pressed={item.pressed} label={item.label} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sc-tier__empty">
                  <span className="sc-visually-hidden">{row.tier} tier: </span>
                  {emptyLabel}
                </p>
              )}
            </div>
          );
        })}
    </section>
  );
}

/** Alias used by the blueprint's Meta grammar. */
export const MetaTierList = TierList;
