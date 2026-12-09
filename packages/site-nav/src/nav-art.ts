// The only site-nav module that touches the Season. It imports a virtual module
// provided by `statsConnectTheme()` in each app's Vite config, so keep it out of
// files loaded by the plain `node --test` suites.
import { gameIcons, portalFrame, seasonArt } from "virtual:statsconnect-season-art";
import { gameByShellId, type GameShellId } from "@statsconnect/site-theme/games";

/** StatsConnect portal mark (permanent brand art). */
export const networkMarkUrl: string = portalFrame;

/** A site's Game Skin icon, for the Game Switcher and Omnisearch rows. */
export function gameIcon(site: GameShellId): string {
  return gameIcons[gameByShellId(site).id];
}

/** Whether the live Season gives this site a `bust` Art Slot for the mobile portal. */
export function hasCharacterBust(site: GameShellId): boolean {
  return Boolean(seasonArt[gameByShellId(site).id].bust);
}
