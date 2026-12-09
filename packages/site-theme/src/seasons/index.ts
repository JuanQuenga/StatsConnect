import type { GameId } from "../games.ts";
import { skins } from "../skins/index.ts";
import type { HexColor } from "../skins/types.ts";
import { currentSeason } from "./current.ts";
import type { Season, SeasonGameEntry } from "./types.ts";

export type { FocusPoint, Season, SeasonGameEntry } from "./types.ts";
export { currentSeason };

export type ResolvedTheme = Readonly<{
  id: GameId;
  seasonId: Season["id"];
  accent: HexColor;
  accent2: HexColor;
  label: string | undefined;
  entry: SeasonGameEntry;
}>;

/** Skin accents with the season's overrides applied. */
export function resolveTheme(id: GameId, season: Season = currentSeason): ResolvedTheme {
  const skin = skins[id];
  const entry: SeasonGameEntry = season.games[id];
  return {
    id,
    seasonId: season.id,
    accent: entry.accent ?? skin.accent,
    accent2: entry.accent2 ?? skin.accent2,
    label: entry.label,
    entry,
  };
}
