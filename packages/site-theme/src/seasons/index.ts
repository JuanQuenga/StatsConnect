import type { GameId } from "../games.ts";
import { skins } from "../skins/index.ts";
import type { GameSkin, HexColor } from "../skins/types.ts";
import { currentSeason } from "./current.ts";
import type { Season, SeasonGameEntry } from "./types.ts";

export type { FocusPoint, Season, SeasonGameEntry } from "./types.ts";
export { currentSeason };

export type ResolvedTheme = Readonly<{
  id: GameId;
  seasonId: Season["id"];
  accent: HexColor;
  accent2: HexColor;
  glow: HexColor;
  ground: HexColor;
  label: string | undefined;
  entry: SeasonGameEntry;
}>;

/** Skin accents with the season's overrides applied. */
export function resolveTheme(id: GameId, season: Season = currentSeason): ResolvedTheme {
  const skin: GameSkin = skins[id];
  const entry: SeasonGameEntry = season.games[id];
  const accent = entry.accent ?? skin.accent;
  const accent2 = entry.accent2 ?? skin.accent2;
  return {
    id,
    seasonId: season.id,
    accent,
    accent2,
    glow: entry.glow ?? skin.glow ?? accent2,
    ground: entry.ground ?? skin.ground ?? accent,
    label: entry.label,
    entry,
  };
}
