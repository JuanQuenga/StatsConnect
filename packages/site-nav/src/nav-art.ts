// The only site-nav module that touches the theme's virtual modules. It imports a virtual module
// provided by `statsConnectTheme()` in each app's Vite config, so keep it out of
// files loaded by the plain `node --test` suites.
import { gameIcons } from "virtual:statsconnect-season-art";
import { gameByShellId, type GameShellId } from "@statsconnect/site-theme/games";

/** A site's Game Skin icon, for the Game Switcher and Omnisearch rows. */
export function gameIcon(site: GameShellId): string {
  return gameIcons[gameByShellId(site).id];
}

