import type { GameId } from "../games.ts";

export type HexColor = `#${string}`;

/**
 * The permanent, declarative identity of one game. Seasons may override the
 * accents; everything else stays put between seasons.
 */
export type GameSkin = Readonly<{
  id: GameId;
  /** Signal colour: active tab, primary button, links, focus ring, first chart series. */
  accent: HexColor;
  /** Secondary signal colour: second chart series, highlights. */
  accent2: HexColor;
  /** Font family of the wordmark slot (Site Navigation and Game Landing hero only). */
  wordmarkFont: string;
  /** Self-hosted font file under `src/brand/fonts/`, or null when the family is loaded elsewhere. */
  wordmarkFile: string | null;
  /** Game icon under `src/brand/`. */
  icon: string;
  /** Labels for the profile header's entity links, or null when the entry has no profiles. */
  entityNames: Readonly<{ player: string; group: string }> | null;
}>;
