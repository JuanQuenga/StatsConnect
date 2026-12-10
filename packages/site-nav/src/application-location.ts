import {
  gameForPath,
  type GameShellId,
  type GameSiteShellId,
} from "@statsconnect/site-theme/games";

/** The Hub or a Game Site, by the shell ID the registry gives it. */
export type ApplicationId = GameShellId;
type GameId = GameSiteShellId;

/**
 * Which experience owns a path. Every experience lives on one origin, so the
 * path alone decides: `/brawl-stars/*` and `/clash-royale/*` are Game Sites,
 * everything else is the Hub. `_hostname` is kept for callers and ignored.
 */
export function applicationForLocation(_hostname: string, pathname: string): ApplicationId {
  return gameForPath(pathname).shellId;
}

/** The router base of a Game Site: its asset base (`/brawl-stars`), or `/` when built standalone. */
export function gameRouteBase(_game: GameId, assetBase: string, _hostname: string): string {
  return assetBase.replace(/\/$/, "") || "/";
}

export function gameRoutePath(game: GameId, assetBase: string, hostname: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  const base = gameRouteBase(game, assetBase, hostname);
  return `${base === "/" ? "" : base}${path}`;
}
