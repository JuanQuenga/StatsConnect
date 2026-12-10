import type { GameSkin } from "./types.ts";

export const clashRoyale = {
  id: "clash-royale",
  accent: "#4a9bf0", // royal blue, the pre-season --cr-bar-top in arena.css
  accent2: "#ffd45c", // crown gold, --gold in globals.css
  ground: "#3794ff", // pre-season royal-blue chrome (arena bars, nav, report ink)
  wordmarkFont: "Supercell Magic",
  wordmarkFile: "supercell-webfont.ttf",
  wordmarkWeight: "400",
  icon: "icons/clash-royale.png",
  entityNames: { player: "Player", group: "Clan" },
} as const satisfies GameSkin;
