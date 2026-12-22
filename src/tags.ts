import type { Game } from "./env.ts";

const TAG = /^[0289PYLQGRJCUV]{3,15}$/;

/** Bare uppercase tag, or null when the text cannot be a Supercell tag. Players often type O for 0. */
export function normalizeTag(input: string | undefined | null): string | null {
  const tag = (input ?? "").trim().replace(/^(#|%23)/, "").replaceAll(" ", "").toUpperCase().replaceAll("O", "0");
  return TAG.test(tag) ? tag : null;
}

/**
 * What a visitor meant by a search. "#..." is always a tag. Bare text is a tag only when it
 * has a digit and is long enough that a real name is unlikely.
 */
export function readQuery(input: string): { tag: string | null; certain: boolean } {
  const text = input.trim();
  const tag = normalizeTag(text);
  return { tag, certain: tag !== null && (text.startsWith("#") || (tag.length >= 6 && /\d/.test(text))) };
}

/** Case- and accent-insensitive form of a name, used for prefix search. */
export function nameKey(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Supercell names can carry colour markup, such as "<c5>Mikee</c>". */
export function cleanName(name: string): string {
  return name.replace(/<\/?c[0-9a-f]*>/gi, "").trim() || "Unnamed";
}

export function playerPath(game: Game, tag: string): string {
  return game === "brawl-stars" ? `/brawl-stars/players?tag=${tag}` : `/clash-royale/players/${tag}`;
}

export function clubPath(game: Game, tag: string): string {
  return game === "brawl-stars" ? `/brawl-stars/clubs?tag=${tag}` : `/clash-royale/clans/${tag}`;
}

/** Parses Supercell's "20261222T023824.886Z". */
export function apiTime(value: string | undefined): number {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(value ?? "");
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : 0;
}
