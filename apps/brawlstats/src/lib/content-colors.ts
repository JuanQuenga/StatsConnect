/**
 * Colours that are game content, not presentation: they come from (or mirror)
 * the Brawl Stars data itself, the way a brawler portrait does. They are the
 * only colour literals in this app. Never use them as a surface or for text;
 * pages show them as small indicators (a dot, an edge) beside the content they
 * describe. Everything else is a Network Shell token (`--sc-*`, `--game-*`).
 */

/** Banner colours the game itself uses for each mode's event slot. */
const EVENT_MODE_COLORS: Readonly<Record<string, string>> = {
  basketBrawl: "#e8a334",
  bigGame: "#dc2423",
  bossFight: "#dc2423",
  bounty: "#24c6f2",
  brawlBall: "#8ca0e0",
  duels: "#d3aa27",
  duoShowdown: "#81d621",
  gemGrab: "#9a3df5",
  heist: "#d65cd3",
  hotZone: "#e33c50",
  knockout: "#f7831c",
  roboRumble: "#dc2423",
  showdown: "#81d621",
  soloShowdown: "#81d621",
  trioShowdown: "#81d621",
  volleyBrawl: "#e8a334",
  wipeout: "#5bc9e8",
};

/** Event slot colour for an API mode key, or the game's default blue slot. */
export function eventModeColor(mode?: string | null): string {
  return (mode && EVENT_MODE_COLORS[mode]) || "#3d7bf2";
}

/** Rarity colour used when the catalog sends none (the game's Rare gold). */
export const FALLBACK_RARITY_COLOR = "#f5c85b";
