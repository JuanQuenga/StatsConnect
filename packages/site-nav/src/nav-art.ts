// The only site-nav module that touches the Season. It imports a virtual module
// provided by `statsConnectTheme()` in each app's Vite config, so keep it out of
// files loaded by the plain `node --test` suites.
import { portalFrame, seasonArt } from "virtual:statsconnect-season-art";
import type { SiteId } from "./SiteNavigation";

/** StatsConnect portal mark (permanent brand art). */
export const networkMarkUrl: string = portalFrame;

/** Character bust shown in the mobile portal for each Game Site: the Season's `bust` Art Slot. */
export function characterBust(site: SiteId): string | null {
  if (site === "statsconnect") return null;
  return seasonArt[site].bust ?? null;
}
