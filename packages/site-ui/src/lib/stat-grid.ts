/**
 * StatGrid layout: how many columns a row of StatCards gets at each container
 * width, so a value never clips and labels never cut mid-word.
 *
 * CSS cannot measure text, so the grid estimates its widest card from the
 * formatted values and labels it is given, then picks a column count for each
 * container-width band (`statGridBreakpoints`). The stylesheet reads the result
 * from inline custom properties inside `@container` rules:
 *
 * - `--sc-stat-c<i>`: column count from breakpoint i upward.
 * - `--sc-stat-o<i>`: `span <n>` for a lone last card (fills its row) or `auto`.
 * - `--sc-stat-em`: the widest value in em at the stat font, which the value
 *   uses to step its size down before it would clip (all cards share it).
 */

/** Container widths (px) where the column count may change. Index 0 is the base. */
export const statGridBreakpoints = [0, 280, 320, 360, 400, 480, 560, 640, 720, 800, 960, 1120] as const;

/** Grid gap in px (`--sc-space-2`). */
export const statGridGap = 8;

/**
 * Per density: horizontal padding + border of a StatCard (px), the narrowest
 * card worth drawing (px) and the value size (px). `md` is the 132px floor the
 * unplanned grid uses too, so a phone-width card (~326px) gets two columns and
 * labels such as "3-crown wins" keep whole words; `compact` matches
 * `.sc-player--compact .sc-stat` (16px values, 10px side padding).
 */
const densities = {
  md: { chrome: 26, minCard: 132, statPx: 20 },
  compact: { chrome: 22, minCard: 104, statPx: 16 },
} as const;
export type StatGridDensity = keyof typeof densities;
/** An `xl` value is 36px Barlow Condensed, about 0.8 of Inter's advance per em. */
const xlPx = 36 * 0.8;
/** Label size (`--sc-text-label`), px, with +0.06em tracking, uppercase. */
const labelCharPx = 8.4;
/** Width of an unknown (non-text) value, in em. */
const unknownValueEm = 5;
/** A value may step down to this fraction of its size before the grid reflows. */
const minValueScale = 0.85;

/** Advance widths of Inter 650 tabular glyphs, in em (rounded up). */
function glyphEm(char: string): number {
  if (/[0-9]/.test(char)) return 0.62;
  if (char === "," || char === "." || char === ":" || char === ";") return 0.3;
  if (char === " ") return 0.28;
  if (char === "/" || char === "-" || char === "–" || char === "·") return 0.42;
  if (char === "%") return 0.86;
  if (char === "+" || char === "−" || char === "#") return 0.64;
  if (/[A-Z]/.test(char)) return 0.7;
  if (/[a-z]/.test(char)) return 0.58;
  // CJK, emoji and other wide glyphs.
  if (char.codePointAt(0)! > 0x2e80) return 1.05;
  return 0.65;
}

/** Estimated width of a formatted value at the stat size, in em. */
export function statValueEm(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return unknownValueEm;
  const text = String(value).trim();
  if (!text) return 1;
  let em = 0;
  for (const char of text) em += glyphEm(char);
  return Math.round(em * 100) / 100;
}

/** Width (px) of the longest single word in a label: labels wrap between words, never inside one. */
export function statLabelWordPx(label: string | null | undefined): number {
  if (!label) return 0;
  const longest = label.split(/\s+/).reduce((max, word) => Math.max(max, [...word].length), 0);
  return Math.ceil(longest * labelCharPx);
}

/** Width (px) of a delta beside the value: glyph, number, caption size, plus the 8px gap. */
export function statDeltaPx(delta: string | number | null | undefined): number {
  if (delta === null || delta === undefined || delta === "") return 0;
  return Math.ceil(8 + 9 + [...String(delta)].length * 7);
}

/** The narrowest card (px) that fits a value (allowing a small step-down) with its delta, and the longest label word. */
export function statCardMinWidth(valueEm: number, labelWordPx = 0, deltaPx = 0, { density = "md", xl = false }: { density?: StatGridDensity; xl?: boolean } = {}): number {
  const { chrome, minCard, statPx } = densities[density];
  const valuePx = valueEm * (xl ? xlPx : statPx) * minValueScale + deltaPx;
  return Math.ceil(Math.max(minCard, valuePx + chrome, labelWordPx + chrome));
}

/** Columns that fit `count` cards of at least `cardWidth` px in a container `width` px wide, capped at `max`. */
export function statGridColumns({ count, max, cardWidth, width, gap = statGridGap }: { count: number; max?: number; cardWidth: number; width: number; gap?: number }): number {
  if (count <= 1) return 1;
  const cap = Math.max(1, Math.min(count, Math.floor(max ?? count), 6));
  const fit = Math.max(1, Math.floor((width + gap) / (cardWidth + gap)));
  const columns = Math.min(cap, fit);
  if (count % columns === 0 || columns <= 2) return columns;
  // Prefer an even split (6 cards: 3 + 3, not 4 + 2) when one is at least
  // half as wide; otherwise keep the count and let the last row be short.
  for (let candidate = columns - 1; candidate >= Math.ceil(columns / 2); candidate -= 1) {
    if (count % candidate === 0) return candidate;
  }
  return columns;
}

/** A lone card on the last row spans the whole row instead of leaving empty cells. */
export function statGridOrphanSpan(count: number, columns: number): number | null {
  return columns > 1 && count % columns === 1 ? columns : null;
}

export type StatGridItem = { value?: string | number | null; label?: string | null; delta?: string | number | null; xl?: boolean };

export type StatGridPlan = {
  /** Column count per breakpoint (same order as `statGridBreakpoints`). */
  columns: number[];
  /** Span of the last card per breakpoint, or null. */
  orphanSpan: (number | null)[];
  /** Widest value, em at the stat font. */
  valueEm: number;
  /** Narrowest card that fits every item, px. */
  cardWidth: number;
};

export function statGridPlan(items: readonly StatGridItem[], max?: number, density: StatGridDensity = "md"): StatGridPlan {
  const valueEm = items.reduce((widest, item) => Math.max(widest, statValueEm(item.value)), 1);
  const labelPx = items.reduce((widest, item) => Math.max(widest, statLabelWordPx(item.label)), 0);
  const cardWidth = items.reduce(
    (widest, item) => Math.max(widest, statCardMinWidth(statValueEm(item.value), labelPx, statDeltaPx(item.delta), { density, xl: item.xl })),
    statCardMinWidth(valueEm, labelPx, 0, { density }),
  );
  const columns = statGridBreakpoints.map((width) => statGridColumns({ count: items.length, max, cardWidth, width: Math.max(width, 240) }));
  return { columns, orphanSpan: columns.map((count) => statGridOrphanSpan(items.length, count)), valueEm, cardWidth };
}

/** Inline custom properties for a plan (`--sc-stat-c<i>`, `--sc-stat-o<i>`, `--sc-stat-em`). */
export function statGridStyle(plan: StatGridPlan): Record<string, string | number> {
  const style: Record<string, string | number> = { "--sc-stat-em": plan.valueEm };
  plan.columns.forEach((count, index) => {
    style[`--sc-stat-c${index}`] = count;
    style[`--sc-stat-o${index}`] = plan.orphanSpan[index] ? `span ${plan.orphanSpan[index]}` : "auto";
  });
  return style;
}
