import {
  gameByHost,
  gameByShellId,
  gameSites,
  hubGame,
  type GameShellId,
  type GameSiteShellId,
} from "@statsconnect/site-theme/games";

/** The Hub or a Game Site, by the shell ID the registry gives it. */
export type ApplicationId = GameShellId;
type GameId = GameSiteShellId;

function hasRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function applicationForLocation(hostname: string, pathname: string): ApplicationId {
  const hosted = gameByHost(hostname);
  if (hosted && hosted.shellId !== hubGame.shellId) return hosted.shellId;
  const prefixed = gameSites.find((game) => hasRoutePrefix(pathname, game.routePrefix));
  return prefixed?.shellId ?? hubGame.shellId;
}

// Asset namespaces remain stable even when a game owns its hostname's root.
export function gameRouteBase(game: GameId, assetBase: string, hostname: string): string {
  return hostname === gameByShellId(game).host ? "/" : assetBase.replace(/\/$/, "") || "/";
}

export function gameRoutePath(game: GameId, assetBase: string, hostname: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  const base = gameRouteBase(game, assetBase, hostname);
  return `${base === "/" ? "" : base}${path}`;
}
