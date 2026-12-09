export const tiers = ["S", "A", "B", "C", "D"] as const;
export type Tier = (typeof tiers)[number];

export type TierGroup<Item> = Readonly<{ tier: Tier; items: Item[] }>;

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (tiers as readonly string[]).includes(value);
}

/**
 * Groups items into S–D rows, keeping each item's input order inside its row.
 * Items whose tier is not S–D are dropped. Empty rows are kept by default so
 * the grid stays the same height between filters.
 */
export function groupByTier<Item>(
  items: readonly Item[],
  getTier: (item: Item) => string | null | undefined,
  { includeEmpty = true }: { includeEmpty?: boolean } = {},
): TierGroup<Item>[] {
  const groups = new Map<Tier, Item[]>(tiers.map((tier) => [tier, []]));
  for (const item of items) {
    const tier = getTier(item);
    if (isTier(tier)) groups.get(tier)!.push(item);
  }
  return tiers
    .map((tier) => ({ tier, items: groups.get(tier)! }))
    .filter((group) => includeEmpty || group.items.length > 0);
}

/** Default share of entities per tier, best first (S 10%, A 20%, B 30%, C 25%, D 15%). */
export const defaultTierDistribution: readonly number[] = [0.1, 0.2, 0.3, 0.25, 0.15];

/**
 * Assigns tiers by rank on a score (higher is better), following a
 * distribution of shares that sums to 1. Ties share the better tier.
 * Items with no score are left out.
 */
export function assignTiersByScore<Item>(
  items: readonly Item[],
  getScore: (item: Item) => number | null | undefined,
  distribution: readonly number[] = defaultTierDistribution,
): Map<Item, Tier> {
  if (distribution.length !== tiers.length) throw new Error(`A tier distribution needs ${tiers.length} shares.`);
  const scored = items
    .map((item) => ({ item, score: getScore(item) }))
    .filter((entry): entry is { item: Item; score: number } => typeof entry.score === "number" && Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score);
  const total = scored.length;
  const cutoffs: number[] = [];
  let running = 0;
  for (const share of distribution) {
    running += share;
    cutoffs.push(Math.round(running * total));
  }
  const result = new Map<Item, Tier>();
  let tierIndex = 0;
  scored.forEach((entry, index) => {
    const previous = scored[index - 1];
    const tied = previous !== undefined && previous.score === entry.score;
    if (!tied) while (tierIndex < tiers.length - 1 && index >= cutoffs[tierIndex]!) tierIndex += 1;
    result.set(entry.item, tiers[tierIndex]!);
  });
  return result;
}
