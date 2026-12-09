import type { GameSkin } from "./types.ts";

export const hub = {
  id: "hub",
  accent: "#a99af0", // pre-season hub --accent / --game-accent
  accent2: "#7cc6df", // pre-season hub --game-accent-2
  wordmarkFont: "Barlow Condensed", // loaded by the hub from Google Fonts
  wordmarkFile: null,
  icon: "portal-frame.webp",
  entityNames: null,
} as const satisfies GameSkin;
