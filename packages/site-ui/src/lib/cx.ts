/** A class-name fragment: falsy values are dropped. */
export type ClassValue = string | false | null | undefined | 0;

/** Joins class names, dropping falsy values and collapsing whitespace. */
export function cx(...values: readonly ClassValue[]): string {
  let out = "";
  for (const value of values) {
    if (!value) continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    out = out ? `${out} ${trimmed}` : trimmed;
  }
  return out;
}

/**
 * BEM modifier helper: `bem("sc-btn", { primary: true, sm: false })` → `"sc-btn sc-btn--primary"`.
 * String values become `block--value`: `bem("sc-badge", { tone: "positive" })` → `"sc-badge sc-badge--positive"`.
 */
export function bem(block: string, modifiers: Readonly<Record<string, boolean | string | null | undefined>> = {}): string {
  const classes = [block];
  for (const [name, value] of Object.entries(modifiers)) {
    if (value === true) classes.push(`${block}--${name}`);
    else if (typeof value === "string" && value) classes.push(`${block}--${value}`);
  }
  return classes.join(" ");
}
