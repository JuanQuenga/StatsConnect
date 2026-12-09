/**
 * Inline rate bars: a win or usage rate gets a bar behind its number so a
 * table reads as a chart. Rates are fractions (0.542 = 54.2%).
 */
export type RateKind = "win" | "usage";
export type RateTone = "positive" | "negative" | "neutral";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Bar fill as a 0–1 fraction of the track. `max` rescales the track: a usage
 * column whose best entry is 12% passes `max: 0.12` so that entry fills it.
 */
export function rateFill(value: number | null | undefined, max = 1): number {
  if (typeof value !== "number" || !Number.isFinite(value) || !(max > 0)) return 0;
  return clamp(value / max, 0, 1);
}

/** Bar width as a CSS percentage string, rounded to 0.1%. */
export function rateWidth(value: number | null | undefined, max = 1): string {
  return `${Math.round(rateFill(value, max) * 1000) / 10}%`;
}

/** Win rates above the baseline read positive; usage rates are always neutral. */
export function rateTone(value: number | null | undefined, kind: RateKind = "win", baseline = 0.5): RateTone {
  if (kind === "usage" || typeof value !== "number" || !Number.isFinite(value)) return "neutral";
  return value > baseline ? "positive" : "neutral";
}

/** Track maximum for a column: the largest finite value, or 1 when there is none. */
export function rateScale(values: Iterable<number | null | undefined>): number {
  let max = 0;
  for (const value of values) if (typeof value === "number" && Number.isFinite(value) && value > max) max = value;
  return max > 0 ? max : 1;
}
