import {
  gameByShellId,
  gameSites,
  hubGame,
  type GameShellId,
  type GameSiteShellId,
} from "@statsconnect/site-theme/games";

/** A connected profile the Game Switcher and Omnisearch link to. */
export type GameProfileDestination = {
  game: GameSiteShellId;
  tag: string;
  name?: string;
};

/** What a tag names inside a Game Site: a player, or its group (Clash clan, Brawl club). */
export type GameEntity = "player" | "group";

const DEFAULT_HUB_ORIGIN: string = hubGame.origin;
const gameSiteOrigins: readonly string[] = gameSites.map((game) => game.origin);

/**
 * Where each Game Site serves a player or group by tag, relative to its route
 * root. Keyed by every Game Site, so adding a game to the registry fails
 * typecheck until its profile routes are declared here.
 */
const entityRoutes: { readonly [Id in GameSiteShellId]: Readonly<Record<GameEntity, (tag: string) => string>> } = {
  "brawl-stars": {
    player: (tag) => `/players?tag=${encodeURIComponent(tag)}`,
    group: (tag) => `/clubs?tag=${encodeURIComponent(tag)}`,
  },
  "clash-royale": {
    player: (tag) => `/players/${encodeURIComponent(tag)}`,
    group: (tag) => `/clans/${encodeURIComponent(tag)}`,
  },
};

function normalizeOrigin(origin: string | undefined): string {
  const value = (origin?.trim() || DEFAULT_HUB_ORIGIN).replace(/\/$/, "");
  return gameSiteOrigins.includes(value) ? DEFAULT_HUB_ORIGIN : value;
}

type GameAssetHrefOptions = {
  applicationOrigin?: string;
  applicationShell?: boolean;
  currentPathname?: string;
  currentSite?: GameShellId;
  hubOrigin?: string;
};

function normalizeTag(tag: string): string {
  return tag.trim().replace(/^#/, "").toUpperCase();
}

/**
 * The in-app path of a player or group page, as the Game Site's own router sees
 * it (no `/bs` or `/cr` prefix). Use it for same-game links through the app's
 * link adapter.
 */
export function gameEntityPath(game: GameSiteShellId, entity: GameEntity, tag: string): string {
  return entityRoutes[game][entity](normalizeTag(tag));
}

/**
 * Absolute URL of a Game Site page from another site: the canonical game host
 * in production, the `/bs` or `/cr` path on any other origin (previews, local).
 * `path` is the in-app path, as {@link gameEntityPath} returns it.
 */
export function gameSiteHref(game: GameSiteShellId, path: string, hubOrigin?: string): string {
  const origin = normalizeOrigin(hubOrigin);
  const site = gameByShellId(game);
  const local = path.startsWith("/") ? path : `/${path}`;
  return origin === DEFAULT_HUB_ORIGIN ? `${site.origin}${local}` : `${origin}${site.routePrefix}${local}`;
}

function gameHref(game: GameSiteShellId, entity: GameEntity, tag: string | undefined, hubOrigin?: string): string {
  const bare = tag ? normalizeTag(tag) : "";
  return gameSiteHref(game, bare ? gameEntityPath(game, entity, bare) : "/", hubOrigin);
}

export function gameSwitcherHref(
  destination: GameShellId | GameProfileDestination,
  hubOrigin?: string,
): string {
  const origin = normalizeOrigin(hubOrigin);
  if (destination === hubGame.shellId) return `${origin}/`;
  if (typeof destination === "string") return gameHref(destination as GameSiteShellId, "player", undefined, origin);
  return gameHref(destination.game, "player", destination.tag, origin);
}

export function gameDestinationHref(
  game: GameSiteShellId,
  tag?: string,
  hubOrigin?: string,
): string {
  return gameHref(game, "player", tag, hubOrigin);
}

/** Cross-site URL of a player or group page; see {@link gameDestinationHref}. */
export function gameEntityHref(
  game: GameSiteShellId,
  entity: GameEntity,
  tag: string,
  hubOrigin?: string,
): string {
  return gameHref(game, entity, tag, hubOrigin);
}

export function gameAssetHref(
  game: GameSiteShellId,
  options: GameAssetHrefOptions = {},
): string {
  const root = gameByShellId(game).routePrefix;

  // Build assets retain their namespace even when game pages live at host root.
  const assetOrigin = options.applicationOrigin ?? options.hubOrigin;
  if (assetOrigin && normalizeOrigin(assetOrigin) === DEFAULT_HUB_ORIGIN) {
    return `${gameSwitcherHref(game)}${root.slice(1)}/`;
  }

  if (options.currentSite === game) {
    if (options.applicationShell && options.applicationOrigin) {
      return `${normalizeOrigin(options.applicationOrigin)}${root}/`;
    }

    const pathname = options.currentPathname ?? "";
    return pathname === root || pathname.startsWith(`${root}/`) ? `${root}/` : "/";
  }

  const origin = normalizeOrigin(options.hubOrigin);
  return origin === DEFAULT_HUB_ORIGIN
    ? `${gameSwitcherHref(game)}${root.slice(1)}/`
    : `${origin}${root}/`;
}
