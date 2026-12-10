/**
 * The game registry: the one list of the Hub and every Game Site.
 *
 * Keep this module import-free so Node scripts, Vercel functions and Vite apps
 * can all load it without path aliases or a bundler. Node-run code
 * (`scripts/`, `shared/`, `server/`) imports it by relative path, app code as
 * `@statsconnect/site-theme/games`. Visual identity lives in `skins/`,
 * seasonal art in `seasons/`.
 */

/** Fixed-name image positions a Season fills. Files live at `seasons/<id>/<game>/<slot>.webp`. */
export const artSlots = ["hero", "scene", "bust", "hero-wide", "hero-mobile", "hero-subject", "scene-wide"] as const;
export type ArtSlot = (typeof artSlots)[number];

export const games = [
  {
    /** Canonical ID, used by `data-game`, skins and seasons. */
    id: "hub",
    /** Short ID used by `shared/site-routes.ts` and static page paths. */
    shortId: "hub",
    /** ID used by `SiteNavigation` and the application shell (`SiteId`, `ApplicationId`). */
    shellId: "statsconnect",
    /** `DeliveryAppId` in `scripts/production-delivery.ts`. */
    deliveryAppId: "statsconnect",
    packageName: "statsconnect",
    workspaceDirectory: "apps/statsconnect",
    /** Path under the one public origin. Game Sites live at `/<id>`. */
    routePrefix: "/",
    host: "statsconnect.app",
    origin: "https://statsconnect.app",
    /** Retired homes that now redirect permanently to this entry's `url`. */
    legacyHosts: [],
    legacyRoutePrefixes: [],
    label: "StatsConnect",
    shortLabel: "Hub",
    /** Game Switcher secondary line. */
    switcherDetail: "Game hub",
    /** Document title of the experience's shell document. */
    title: "StatsConnect — Clash Royale & Brawl Stars player statistics",
    /** `<meta name="theme-color">` production serves for this experience. */
    themeColor: "#08070d",
    /** Art Slots every Season must supply for this entry. */
    requiredArt: ["hero-wide", "hero-mobile"],
  },
  {
    id: "brawl-stars",
    shortId: "bs",
    shellId: "brawl-stars",
    deliveryAppId: "brawlstats",
    packageName: "brawlstats.io",
    workspaceDirectory: "apps/brawlstats",
    routePrefix: "/brawl-stars",
    host: "statsconnect.app",
    origin: "https://statsconnect.app",
    legacyHosts: ["bs.statsconnect.app"],
    legacyRoutePrefixes: ["/bs", "/brawlstars"],
    label: "Brawl Stars",
    shortLabel: "BS",
    switcherDetail: "Open Brawl Stars statistics",
    title: "StatsConnect · Brawl Stars statistics",
    themeColor: "#0a101a",
    requiredArt: ["hero", "scene", "bust"],
  },
  {
    id: "clash-royale",
    shortId: "cr",
    shellId: "clash-royale",
    deliveryAppId: "clashcrown",
    packageName: "clash-crown",
    workspaceDirectory: "apps/clashcrown",
    routePrefix: "/clash-royale",
    host: "statsconnect.app",
    origin: "https://statsconnect.app",
    legacyHosts: ["cr.statsconnect.app"],
    legacyRoutePrefixes: ["/cr", "/clashroyale"],
    label: "Clash Royale",
    shortLabel: "CR",
    switcherDetail: "Open Clash Royale statistics",
    title: "StatsConnect · Clash Royale statistics",
    themeColor: "#15102a",
    requiredArt: ["hero", "scene", "bust"],
  },
] as const satisfies readonly GameEntryShape[];

type GameEntryShape = Readonly<{
  id: string;
  shortId: string;
  shellId: string;
  deliveryAppId: string;
  packageName: string;
  workspaceDirectory: `apps/${string}`;
  routePrefix: `/${string}`;
  host: string;
  origin: `https://${string}`;
  legacyHosts: readonly string[];
  legacyRoutePrefixes: readonly `/${string}`[];
  label: string;
  shortLabel: string;
  switcherDetail: string;
  title: string;
  themeColor: `#${string}`;
  requiredArt: readonly ArtSlot[];
}>;

export type GameEntry = (typeof games)[number];
/** Canonical ID of the Hub or a Game Site. */
export type GameId = GameEntry["id"];
export type GameShortId = GameEntry["shortId"];
export type GameShellId = GameEntry["shellId"];
export type GameDeliveryAppId = GameEntry["deliveryAppId"];
/** Canonical ID of a Game Site (every entry except the Hub). */
export type GameSiteId = Exclude<GameId, "hub">;
export type GameSiteShortId = Exclude<GameShortId, "hub">;
export type GameSiteShellId = Exclude<GameShellId, "statsconnect">;
export type GameSiteEntry = Extract<GameEntry, { id: GameSiteId }>;

export type GameById<Id extends GameId> = Extract<GameEntry, { id: Id }>;
export type GameByShortId<Id extends GameShortId> = Extract<GameEntry, { shortId: Id }>;
export type GameByShellId<Id extends GameShellId> = Extract<GameEntry, { shellId: Id }>;
export type GameByDeliveryAppId<Id extends GameDeliveryAppId> = Extract<GameEntry, { deliveryAppId: Id }>;

export const hubGame = games[0];
export const gameSites = games.filter((game): game is GameSiteEntry => game.id !== "hub");

export const gameIds = games.map((game) => game.id);
export const gameSiteIds = gameSites.map((game) => game.id);

function find<K extends keyof GameEntry>(key: K, value: unknown): GameEntry | undefined {
  return games.find((game) => game[key] === value);
}

function required<T>(game: T | undefined, scheme: string, value: string): T {
  if (!game) throw new Error(`Unknown game ${scheme}: ${value}`);
  return game;
}

export function gameById<Id extends GameId>(id: Id): GameById<Id> {
  return required(find("id", id), "id", id) as GameById<Id>;
}

export function gameByShortId<Id extends GameShortId>(id: Id): GameByShortId<Id> {
  return required(find("shortId", id), "short id", id) as GameByShortId<Id>;
}

export function gameByShellId<Id extends GameShellId>(id: Id): GameByShellId<Id> {
  return required(find("shellId", id), "shell id", id) as GameByShellId<Id>;
}

export function gameByDeliveryAppId<Id extends GameDeliveryAppId>(id: Id): GameByDeliveryAppId<Id> {
  return required(find("deliveryAppId", id), "delivery app id", id) as GameByDeliveryAppId<Id>;
}

/** The Game Site whose retired subdomain this is (`bs.statsconnect.app`), if any. */
export function gameByLegacyHost(host: string): GameEntry | undefined {
  const value = host.toLowerCase().replace(/\.$/, "");
  return games.find((game) => (game.legacyHosts as readonly string[]).includes(value));
}

/**
 * The entry that owns a path on the public origin: the Game Site whose route
 * prefix the path starts with, otherwise the Hub.
 */
export function gameForPath(pathname: string): GameEntry {
  return games.find((game) => game.routePrefix !== "/" && (pathname === game.routePrefix || pathname.startsWith(`${game.routePrefix}/`))) ?? games[0];
}

/** Canonical public URL of an entry, without a trailing slash: `https://statsconnect.app/brawl-stars`. */
export function gameUrl(game: GameEntry): string {
  return game.routePrefix === "/" ? game.origin : `${game.origin}${game.routePrefix}`;
}

export function isGameId(value: unknown): value is GameId {
  return find("id", value) !== undefined;
}

export function isGameSiteId(value: unknown): value is GameSiteId {
  return value !== "hub" && isGameId(value);
}

export function isGameShortId(value: unknown): value is GameShortId {
  return find("shortId", value) !== undefined;
}

export function isGameShellId(value: unknown): value is GameShellId {
  return find("shellId", value) !== undefined;
}

export function isGameDeliveryAppId(value: unknown): value is GameDeliveryAppId {
  return find("deliveryAppId", value) !== undefined;
}

/** `/` for the Hub, `/brawl-stars/` and `/clash-royale/` for Game Sites: the Vite `base`. */
export function gameBasePath(game: GameEntry): string {
  return game.routePrefix === "/" ? "/" : `${game.routePrefix}/`;
}
