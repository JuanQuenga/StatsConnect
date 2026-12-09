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
      glow: "#6f86ff", // hub [data-game="clash-royale"] --ambient-2
      // Twilight indigo-violet chrome: every Season 90 surface, border and bar in
      // globals.css, arena.css and site-navigation.css is this mixed with black/white.
      ground: "#6a3cff",
      // .royale-hero .arena-hero-frame-art: background-position center 35%
      heroFocus: "50% 35%",
      // scene-wide: the 2172×724 crop used by the mobile nav bar and the profile hero
      art: ["hero", "scene", "bust", "scene-wide"],
    },
    "brawl-stars": {
      label: "Toyland",
      accent: "#ff4f9a", // hub [data-game="brawl-stars"] --game-accent
      accent2: "#ffd23f",
      glow: "#53d3ff", // hub --ambient-2 and Brawl --chart-3
      // Toyland royal indigo-plum chrome: Brawl index.css and the nav are this mixed with black/white.
      ground: "#584bd0",
      // .brawl-hero::before: background center top
      heroFocus: "50% 0%",
      // hero-subject: the transparent Rey & Ruby cutout layered over the hero
      art: ["hero", "scene", "bust", "hero-subject"],
    },
  },
} as const satisfies Season;
