/**
 * Routes that render in the Network Shell (`SiteFrame` on the `--sc-bg-0`
 * canvas, site-ui templates) instead of the legacy arena frame.
 *
 * This list is the one switch for the Phase 3 migration. To migrate a route:
 * rebuild its page on a site-ui template without `<Layout>`, add its TanStack
 * route ID here, and delete its legacy CSS in the same change. Every other
 * route keeps rendering its own `<Layout>` and the legacy frame.
 */
export const NETWORK_SHELL_ROUTE_IDS = [
  "/",
  "/beta",
  "/cards/",
  "/cards/$slug",
  "/clans/$tag",
  "/clans/$tag_/manage",
  "/clans/$tag_/war",
  "/clans/search",
  "/decks",
  "/leaderboards",
  "/meta",
  "/news",
  "/players/",
  "/players/$tag",
  "/players/$tag_/history",
  "/players/$tag_/upgrades",
  "/players/compare",
  "/tools",
  "/tournaments",
] as const;

export type NetworkShellRouteId = (typeof NETWORK_SHELL_ROUTE_IDS)[number];

const routeIds: ReadonlySet<string> = new Set(NETWORK_SHELL_ROUTE_IDS);

/** True when the deepest matched route renders in the Network Shell. */
export function usesNetworkShell(routeId: string | undefined): boolean {
  return routeId !== undefined && routeIds.has(routeId);
}
