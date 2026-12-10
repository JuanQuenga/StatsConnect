import type { GameId } from "../games.ts";
import { brawlStars } from "./brawl-stars.ts";
import { clashRoyale } from "./clash-royale.ts";
import { hub } from "./hub.ts";
import type { GameSkin } from "./types.ts";

export type { GameSkin, HexColor } from "./types.ts";
export { brawlStars, clashRoyale, hub };

/** Every Game Skin, keyed by canonical game ID. Adding a game without a skin fails typecheck. */
export const skins = {
  hub,
  "brawl-stars": brawlStars,
  "clash-royale": clashRoyale,
} as const satisfies { readonly [Id in GameId]: GameSkin & { id: Id } };

export function skinFor<Id extends GameId>(id: Id): (typeof skins)[Id] {
  return skins[id];
}
