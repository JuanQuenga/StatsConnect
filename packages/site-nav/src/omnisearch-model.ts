// Pure parts of the Omnisearch: tag detection, result grouping and ranking,
// destination URLs and keyboard index maths. No React, no DOM, so the plain
// `node --test` suite can load it.
import { games, gameSites, hubGame, type GameShellId, type GameSiteShellId } from "@statsconnect/site-theme/games";
import { skins } from "@statsconnect/site-theme/skins";
import { gameEntityHref, gameEntityPath, gameSiteHref, type GameEntity } from "./navigation-targets.ts";

/** The Supercell tag alphabet, as `vercel.json` matches it: optional `#`, 3–15 characters. */
export const supercellTagPattern = /^#?[0289PYLQGRJCUV]{3,15}$/i;

/**
 * Returns the bare, upper-case tag when the input could be a Supercell tag,
 * normalised the way the Game Sites do (trim, drop spaces and a leading `#`).
 */
export function detectTag(input: string): string | null {
  const compact = input.trim().replaceAll(" ", "");
  if (!supercellTagPattern.test(compact)) return null;
  return compact.replace(/^#/, "").toUpperCase();
}

/** One profile row: a player or group in one Game Site. */
export type OmnisearchItem = {
  game: GameSiteShellId;
  entity: GameEntity;
  /** Bare or `#`-prefixed tag; normalised when building the destination. */
  tag: string;
  name: string;
  /** Secondary line, e.g. `Clash Royale · 7,412 trophies`. */
  detail?: string;
  /**
   * Overrides the destination with an in-app path of `game`, for rows such as
   * "search clans named …" that open a results page instead of a profile.
   */
  path?: string;
};

/**
 * Name search for one Game Site, supplied by the host app so the Site
 * Navigation stays backend-agnostic. Abort `signal` means the query is stale.
 */
export type OmnisearchProvider = {
  game: GameSiteShellId;
  search: (query: string, signal: AbortSignal) => Promise<readonly OmnisearchItem[]>;
};

export type OmnisearchSectionId = "tag" | "results" | "tracked" | "recent";

export type OmnisearchResult = OmnisearchItem & {
  /** Stable key, unique within one result list. */
  key: string;
  /** Game label and entity label for the leading column. */
  gameLabel: string;
  entityLabel: string;
};

export type OmnisearchSection = {
  id: OmnisearchSectionId;
  results: readonly OmnisearchResult[];
};

/** Minimum query length before name providers run (matches Clash Royale's 3-character clan search minimum). */
export const omnisearchMinQuery = 3;

/** Default debounce before live name providers fire, in milliseconds. */
export const omnisearchDefaultDebounceMs = 350;

/**
 * Returns whether live name providers should run for this query.
 * Explicit `#`-prefixed inputs are treated as Supercell tags (instant local
 * "Open tag" rows) and never trigger upstream name searches.
 */
export function shouldRunOmnisearchProviders(query: string, providerCount: number): boolean {
  if (providerCount <= 0) return false;
  const trimmed = query.trim();
  if (trimmed.length < omnisearchMinQuery) return false;
  if (trimmed.startsWith("#")) return false;
  return true;
}

export function omnisearchCacheKey(providerKey: string, query: string): string {
  return `${providerKey}::${query.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

export type OmnisearchCacheEntry = Readonly<{
  items: readonly OmnisearchItem[];
  expiresAt: number;
}>;

export type OmnisearchCache = Readonly<{
  get: (key: string, now?: number) => readonly OmnisearchItem[] | null;
  set: (key: string, items: readonly OmnisearchItem[], now?: number) => void;
  clear: () => void;
}>;

/** Bounded in-memory TTL cache for Omnisearch provider results. */
export function createOmnisearchCache(options: { maxEntries?: number; ttlMs?: number } = {}): OmnisearchCache {
  const maxEntries = options.maxEntries ?? 50;
  const ttlMs = options.ttlMs ?? 5 * 60_000;
  const store = new Map<string, OmnisearchCacheEntry>();

  return {
    get(key, now = Date.now()) {
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now) {
        store.delete(key);
        return null;
      }
      // Refresh LRU order.
      store.delete(key);
      store.set(key, entry);
      return entry.items;
    },
    set(key, items, now = Date.now()) {
      if (store.has(key)) store.delete(key);
      else if (store.size >= maxEntries) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(key, { items, expiresAt: now + ttlMs });
    },
    clear() {
      store.clear();
    },
  };
}

const gameOrder = new Map<GameShellId, number>(games.map((game, index) => [game.shellId, index]));
const gameLabels = new Map<GameShellId, string>(games.map((game) => [game.shellId, game.label]));

function skinFor(game: GameSiteShellId) {
  const entry = gameSites.find((site) => site.shellId === game);
  return entry ? skins[entry.id] : null;
}

/** `Player`, `Clan` or `Club`, from the Game Skin's entity names. */
export function entityLabel(game: GameSiteShellId, entity: GameEntity): string {
  const names = skinFor(game)?.entityNames;
  if (!names) return entity === "player" ? "Player" : "Group";
  return names[entity];
}

function bareTag(tag: string): string {
  return tag.trim().replace(/^#/, "").toUpperCase();
}

function toResult(item: OmnisearchItem, section: OmnisearchSectionId): OmnisearchResult {
  return {
    ...item,
    key: `${section}:${item.game}:${item.entity}:${bareTag(item.tag)}:${item.path ?? ""}`,
    gameLabel: gameLabels.get(item.game) ?? item.game,
    entityLabel: entityLabel(item.game, item.entity),
  };
}

/**
 * Game Sites in the order Omnisearch ranks them: the current Game Site first,
 * then the rest in registry order. On the Hub every game ranks equally.
 */
export function rankedGameSites(currentSite: GameShellId): GameSiteShellId[] {
  const ids = gameSites.map((game) => game.shellId);
  if (currentSite === hubGame.shellId) return ids;
  return [...ids].sort((a, b) => Number(b === currentSite) - Number(a === currentSite));
}

/** "Open tag" rows: player then group, per Game Site, current Game Site first. */
export function tagItems(tag: string, currentSite: GameShellId): OmnisearchItem[] {
  return rankedGameSites(currentSite).flatMap((game) =>
    (["player", "group"] as const).map((entity) => ({ game, entity, tag, name: `#${tag}` })),
  );
}

function sortByGame(items: readonly OmnisearchItem[], currentSite: GameShellId): OmnisearchItem[] {
  const rank = new Map(rankedGameSites(currentSite).map((game, index) => [game, index]));
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) =>
      (rank.get(a.item.game) ?? gameOrder.get(a.item.game) ?? 0) - (rank.get(b.item.game) ?? gameOrder.get(b.item.game) ?? 0)
      || a.index - b.index)
    .map(({ item }) => item);
}

function dedupe(items: readonly OmnisearchItem[]): OmnisearchItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.game}:${item.entity}:${bareTag(item.tag)}:${item.path ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type OmnisearchSectionsInput = {
  query: string;
  currentSite: GameShellId;
  /** Name-search results, already collected from every provider. */
  results?: readonly OmnisearchItem[];
  tracked?: readonly OmnisearchItem[];
  recent?: readonly OmnisearchItem[];
  /** Cap for the tracked and recent lists in the empty state. */
  limit?: number;
};

/**
 * The sections the Omnisearch shows, in order. Empty input shows TRACKED then
 * RECENT. A tag shows OPEN TAG rows first. Name results follow, current Game
 * Site first. Empty sections are dropped.
 */
export function omnisearchSections({
  query,
  currentSite,
  results = [],
  tracked = [],
  recent = [],
  limit = 5,
}: OmnisearchSectionsInput): OmnisearchSection[] {
  const sections: OmnisearchSection[] = [];
  const trimmed = query.trim();
  if (!trimmed) {
    const trackedItems = dedupe(sortByGame(tracked, currentSite)).slice(0, limit);
    const trackedKeys = new Set(trackedItems.map((item) => `${item.game}:${item.entity}:${bareTag(item.tag)}`));
    const recentItems = dedupe(recent)
      .filter((item) => !trackedKeys.has(`${item.game}:${item.entity}:${bareTag(item.tag)}`))
      .slice(0, limit);
    sections.push({ id: "tracked", results: trackedItems.map((item) => toResult(item, "tracked")) });
    sections.push({ id: "recent", results: recentItems.map((item) => toResult(item, "recent")) });
    return sections.filter((section) => section.results.length > 0);
  }

  const tag = detectTag(trimmed);
  if (tag) sections.push({ id: "tag", results: tagItems(tag, currentSite).map((item) => toResult(item, "tag")) });
  sections.push({ id: "results", results: dedupe(sortByGame(results, currentSite)).map((item) => toResult(item, "results")) });
  return sections.filter((section) => section.results.length > 0);
}

export function flattenSections(sections: readonly OmnisearchSection[]): OmnisearchResult[] {
  return sections.flatMap((section) => section.results);
}

export type OmnisearchDestination =
  /** Same Game Site: an in-app path for the app's router (link adapter). */
  | { kind: "app"; href: string }
  /** Another site: an absolute URL that loads a new document in production. */
  | { kind: "site"; href: string };

/**
 * Where a result goes. Results for the current Game Site stay inside its router;
 * every other result is a link to that game's path on the Hub origin
 * (`/brawl-stars`, `/clash-royale`), built by the Game Switcher's own URL rules.
 */
export function omnisearchDestination(
  item: OmnisearchItem,
  currentSite: GameShellId,
  hubOrigin?: string,
): OmnisearchDestination {
  if (item.game === currentSite) {
    return { kind: "app", href: item.path ?? gameEntityPath(item.game, item.entity, item.tag) };
  }
  if (item.path) return { kind: "site", href: gameSiteHref(item.game, item.path, hubOrigin) };
  return { kind: "site", href: gameEntityHref(item.game, item.entity, item.tag, hubOrigin) };
}

export type OmnisearchKey = "ArrowDown" | "ArrowUp" | "Home" | "End" | "PageDown" | "PageUp";

/** Next active option index for a navigation key, wrapping at the ends. `-1` means none. */
export function nextActiveIndex(current: number, count: number, key: OmnisearchKey): number {
  if (count <= 0) return -1;
  switch (key) {
    case "ArrowDown":
      return current < 0 || current >= count - 1 ? 0 : current + 1;
    case "ArrowUp":
      return current <= 0 ? count - 1 : current - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "PageDown":
      return Math.min(count - 1, Math.max(current, 0) + 5);
    case "PageUp":
      return Math.max(0, current - 5);
  }
}

/** The subset of a keyboard event the open shortcut needs. */
export type ShortcutEvent = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  isComposing?: boolean;
  /** The event target is an input, textarea, select or contenteditable element. */
  typing: boolean;
};

/** `⌘K` / `Ctrl+K` anywhere, `/` when not typing. */
export function isOmnisearchShortcut(event: ShortcutEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.altKey) return false;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") return true;
  return event.key === "/" && !event.metaKey && !event.ctrlKey && !event.typing;
}
