import type { ArtSlot, GameId } from "../games.ts";
import type { HexColor } from "../skins/types.ts";

/** CSS `<position>` pair, `"<x>% <y>%"`, for `object-position` / `background-position`. */
export type FocusPoint = `${number}% ${number}%`;

export type SeasonGameEntry = Readonly<{
  /** Short season name shown on Game Landing and Hub tiles. */
  label?: string;
  /** Overrides the skin accent for this season. */
  accent?: HexColor;
  /** Overrides the skin accent2 for this season. */
  accent2?: HexColor;
  /** Overrides the skin glow (cool counter-light) for this season. */
  glow?: HexColor;
  /** Overrides the skin ground (hue the legacy game chrome is tinted from) for this season. */
  ground?: HexColor;
  /** Focus of the `hero` (or hub `hero-wide`) slot. */
  heroFocus: FocusPoint;
  /** Focus of the hub `hero-mobile` slot. */
  heroMobileFocus?: FocusPoint;
  /** Slots present in `seasons/<id>/<game>/`. Must include the registry's `requiredArt`. Art is decorative: no alt text. */
  art: readonly ArtSlot[];
}>;

export type Season = Readonly<{
  /** Folder name, `YYYY-MM`. */
  id: `${number}-${number}`;
  games: { readonly [Id in GameId]: SeasonGameEntry };
}>;
