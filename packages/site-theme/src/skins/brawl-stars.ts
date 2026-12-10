import type { GameSkin } from "./types.ts";

export const brawlStars = {
  id: "brawl-stars",
  accent: "#ffd21f", // pre-season Brawl --primary
  accent2: "#3ad6ff", // pre-season Brawl --accent
  ground: "#2950a2", // pre-season cobalt chrome: --background/--card/--border are this mixed with black or white
  wordmarkFont: "TotalBlack VF",
  wordmarkFile: "TotalBlackVF.otf",
  wordmarkWeight: "100 900",
  icon: "icons/brawl-stars.png",
  entityNames: { player: "Player", group: "Club" },
} as const satisfies GameSkin;
