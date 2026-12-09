// Ambient types for the modules provided by `statsConnectTheme()`.
// Reference from an app: `/// <reference types="@statsconnect/site-theme/virtual" />`.

declare module "virtual:statsconnect-skins.css" {}

declare module "virtual:statsconnect-season-art" {
  import type { ArtSlot, GameId } from "@statsconnect/site-theme/games";

  export const seasonId: string;
  export const seasonArt: { readonly [Id in GameId]: Readonly<Partial<Record<ArtSlot, string>>> };
  export const gameIcons: { readonly [Id in GameId]: string };
  export const portalFrame: string;
}
