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
  /**
   * Cool counter-light: the hub's secondary ambient glow and a third chart series.
   * Emitted as `--game-glow`; falls back to `accent2`.
   */
  glow?: HexColor;
  /**
   * Phase 1 bridge: the saturated hue the legacy game chrome (page ground, cards,
   * borders, nav bars) is tinted from with `color-mix()`. Emitted as `--game-ground`;
   * falls back to `accent`. Retires with the legacy stylesheets in Phase 3, when
   * surfaces become the neutral shell tokens.
   */
  ground?: HexColor;
  /** Font family of the wordmark slot (Site Navigation and Game Landing hero only). */
  wordmarkFont: string;
  /** Self-hosted font file under `src/brand/fonts/`, or null when the family is loaded elsewhere. */
  wordmarkFile: string | null;
  /** `font-weight` descriptor of the wordmark `@font-face`, e.g. `"100 900"` for a variable font. */
  wordmarkWeight?: string;
  /** Game icon under `src/brand/`. */
  icon: string;
  /** Labels for the profile header's entity links, or null when the entry has no profiles. */
  entityNames: Readonly<{ player: string; group: string }> | null;
}>;
