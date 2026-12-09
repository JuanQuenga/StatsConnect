import type { Season } from "../types.ts";

/**
 * December 2026: Clash Royale Season 90 (Evolved Archer Queen & Sneaky
 * Archers) and Brawl Stars Brawlidays 2026 / Toyland (Rey & Ruby).
 * Values are the ones the live CSS served when this folder was created.
 */
export const season = {
  id: "2026-12",
  games: {
    hub: {
      // .hub-hero__worlds img: 58% center (desktop), center 58% (<=640px, mobile source)
      heroFocus: "58% 50%",
      heroMobileFocus: "50% 58%",
      art: ["hero-wide", "hero-mobile"],
    },
    "clash-royale": {
      label: "Season 90",
      accent: "#c77dff", // hub [data-game="clash-royale"] --game-accent
      accent2: "#efd67d",
      // .royale-hero .arena-hero-frame-art: background-position center 35%
      heroFocus: "50% 35%",
      art: ["hero", "scene", "bust"],
    },
    "brawl-stars": {
      label: "Toyland",
      accent: "#ff4f9a", // hub [data-game="brawl-stars"] --game-accent
      accent2: "#ffd23f",
      // .brawl-hero::before: background center top
      heroFocus: "50% 0%",
      // hero-subject: the transparent Rey & Ruby cutout layered over the hero
      art: ["hero", "scene", "bust", "hero-subject"],
    },
  },
} as const satisfies Season;
