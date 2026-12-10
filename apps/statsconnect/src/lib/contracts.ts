import { gameById, isGameSiteId, type GameSiteId } from "@statsconnect/site-theme/games";

/** A Game Site in the game registry (`@statsconnect/site-theme/games`). */
export type GameId = GameSiteId;

export type ProfileDisplay = {
  name: string;
  avatarUrl: string | null;
  headline: { label: string; value: number } | null;
  affiliation: { name: string; tag: string | null } | null;
};

export type ProfileSummary = { game: GameId; playerTag: string; display: ProfileDisplay };

export type CacheMetadata = {
  state: "hit" | "refreshed" | "stale" | "stub";
  fetchedAt: number;
  expiresAt: number;
};

export type AdapterResult<T> = { data: T; cache: CacheMetadata };

export type StatsConnectPlusOffer = {
  name: string;
  scope: string;
  availability: "foundation";
  checkoutAvailable: boolean;
  features: string[];
  notice: string;
};

export type ProfileErrorCode =
  | "INVALID_VIEWER"
  | "INVALID_TAG"
  | "PROFILE_NOT_FOUND"
  | "NOT_CONFIGURED"
  | "UPSTREAM_FORBIDDEN"
  | "RATE_LIMITED"
  | "UPSTREAM_UNAVAILABLE"
  | "BAD_UPSTREAM_RESPONSE";

/**
 * Hub copy per Game Site, in Hub display order. The `Record` type makes a new
 * registry entry fail to compile until it has a description here.
 */
const gameDescriptions = {
  "clash-royale": "Trophies, battles, cards, deck, and chest cycle.",
  "brawl-stars": "Trophies, victories, recent battles, and brawler roster.",
} as const satisfies Record<GameId, string>;

/** Game Site sections the Hub links to from each game tile, as in-app paths. */
const gameSections = {
  "clash-royale": [
    { label: "Players", path: "/players" },
    { label: "Meta", path: "/meta" },
    { label: "Decks", path: "/decks" },
  ],
  "brawl-stars": [
    { label: "Players", path: "/players" },
    { label: "Maps", path: "/maps" },
    { label: "Meta", path: "/meta" },
  ],
} as const satisfies Record<GameId, ReadonlyArray<{ label: string; path: string }>>;

export type HubGame = {
  id: GameId;
  name: string;
  description: string;
  sections: ReadonlyArray<{ label: string; path: string }>;
};

export const games: ReadonlyArray<HubGame> = (Object.keys(gameDescriptions) as GameId[]).map((id) => ({
  id,
  name: gameById(id).label,
  description: gameDescriptions[id],
  sections: gameSections[id],
}));

export function gameName(game: GameId): string {
  return games.find((entry) => entry.id === game)?.name ?? game;
}

export function isGameId(value: string): value is GameId {
  return isGameSiteId(value);
}
