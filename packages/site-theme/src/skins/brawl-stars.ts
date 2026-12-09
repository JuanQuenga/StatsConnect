import type { GameSkin } from "./types.ts";

export const brawlStars = {
  id: "brawl-stars",
  accent: "#ffd21f", // pre-season Brawl --primary
  accent2: "#3ad6ff", // pre-season Brawl --accent
  wordmarkFont: "TotalBlack VF",
  wordmarkFile: "TotalBlackVF.otf",
  icon: "icons/brawl-stars.png",
  entityNames: { player: "Player", group: "Club" },
} as const satisfies GameSkin;
