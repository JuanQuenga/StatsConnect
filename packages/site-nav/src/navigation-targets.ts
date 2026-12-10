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
/** Retired game subdomains: a link built from one of them goes to the Hub origin instead. */
const legacyGameOrigins: readonly string[] = gameSites.flatMap((game) => game.legacyHosts.map((host) => `https://${host}`));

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
  return legacyGameOrigins.includes(value) ? DEFAULT_HUB_ORIGIN : value;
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
 * it (no `/brawl-stars` or `/clash-royale` prefix). Use it for same-game links through the app's
 * link adapter.
 */
export function gameEntityPath(game: GameSiteShellId, entity: GameEntity, tag: string): string {
  return entityRoutes[game][entity](normalizeTag(tag));
}

/**
 * Absolute URL of a Game Site page from another site: the game's route prefix
 * (`/brawl-stars`, `/clash-royale`) on the Hub origin — production, previews and
 * local alike, so every switch stays on one origin and the shell swaps in place.
 * `path` is the in-app path, as {@link gameEntityPath} returns it.
 */
export function gameSiteHref(game: GameSiteShellId, path: string, hubOrigin?: string): string {
  const origin = normalizeOrigin(hubOrigin);
  const site = gameByShellId(game);
  const local = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${site.routePrefix}${local}`;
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

  if (options.currentSite === game) {
    if (options.applicationShell && options.applicationOrigin) {
      return `${normalizeOrigin(options.applicationOrigin)}${root}/`;
    }
    const pathname = options.currentPathname ?? "";
    return pathname === root || pathname.startsWith(`${root}/`) ? `${root}/` : "/";
  }

  // Every Game Site's build lives under its route prefix on the one origin.
  const origin = normalizeOrigin(options.applicationOrigin ?? options.hubOrigin);
  return `${origin}${root}/`;
}
