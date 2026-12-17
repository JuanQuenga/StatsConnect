import { httpRouter } from "convex/server";
import { api, internal } from "../_generated/api";
import { httpAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import { MIN_META_PICKS } from "./stats";
import { envEnabled, envSeconds } from "./controls";
import { createBufferedIntake } from "./publicCache";
import {
  normalizeBrawlTag,
  type BrawlIntakeResult,
} from "./upstreamIntake";

const CACHE_NONE = "no-store";
const CACHE_CATALOG = "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400";
const CACHE_META = "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200";
const CACHE_DYNAMIC = "public, max-age=120, s-maxage=900, stale-while-revalidate=1800";
const CACHE_PLAYER = "public, max-age=120, s-maxage=300, stale-while-revalidate=600";
const STALE_FALLBACK_MS = 48 * 60 * 60 * 1_000;
const PREVIEW_DIRECTORY_TTL_MS = 24 * 60 * 60 * 1_000;
const CATALOG_TTL_MS = 6 * 60 * 60 * 1_000;
const EVENTS_TTL_MS = 15 * 60 * 1_000;
const RANKINGS_TTL_MS = 10 * 60 * 1_000;
const CLUB_TTL_MS = 15 * 60 * 1_000;

const baseCorsHeaders = {
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json; charset=utf-8",
};

function responseHeaders(status: number, cacheControl: string): Record<string, string> {
  return {
    ...baseCorsHeaders,
    "Cache-Control": status >= 400 ? CACHE_NONE : cacheControl,
  };
}

function rawJson(body: string, status = 200, cacheControl = CACHE_DYNAMIC): Response {
  return new Response(body, { headers: responseHeaders(status, cacheControl), status });
}

function json(body: unknown, status = 200, cacheControl = CACHE_DYNAMIC): Response {
  return rawJson(JSON.stringify(body), status, cacheControl);
}

function upstreamResponse(
  result: BrawlIntakeResult<unknown>,
  cacheControl = CACHE_DYNAMIC,
): Response {
  if (result.ok || result.rawBody) {
    return rawJson(result.rawBody, result.status, cacheControl);
  }
  if (result.error.code === "not_configured") {
    return json(
      {
        error: "API_NOT_CONFIGURED",
        message: "Set BRAWL_STARS_API_TOKEN in the Convex deployment environment.",
      },
      503,
    );
  }
  const publicMetadata = result.source === "public_metadata";
  return json(
    {
      error: result.error.code === "invalid_response" ? "UPSTREAM_INVALID_RESPONSE" : "UPSTREAM_UNAVAILABLE",
      message: publicMetadata
        ? "Metadata is temporarily unavailable."
        : "The Brawl Stars API could not be reached. Please try again shortly.",
    },
    result.status || 502,
  );
}

async function serveCachedEndpoint<T>(
  ctx: ActionCtx,
  options: {
    key: string;
    ttlMs: number;
    cacheControl: string;
    fetcher: () => Promise<BrawlIntakeResult<T>>;
    onFresh?: (value: T) => Promise<void>;
  },
): Promise<Response> {
  const now = Date.now();
  const cached = await ctx.runQuery(internal.brawl.publicCache.getCachedPublic, {
    key: options.key,
  });
  if (cached && cached.expiresAt > now) {
    return rawJson(cached.payload, 200, options.cacheControl);
  }

  const result = await options.fetcher();
  if (result.ok) {
    if (options.onFresh) {
      try {
        await options.onFresh(result.value);
      } catch (error) {
        console.warn("Brawl public cache callback failed", options.key, error);
      }
    }
    const fetchedAt = Date.now();
    await ctx.runMutation(internal.brawl.publicCache.putCachedPublic, {
      key: options.key,
      payload: result.rawBody,
      fetchedAt,
      expiresAt: fetchedAt + options.ttlMs,
      staleUntil: fetchedAt + STALE_FALLBACK_MS,
    });
    return rawJson(result.rawBody, 200, options.cacheControl);
  }

  if (cached && cached.staleUntil > now && result.error.code !== "not_found") {
    return rawJson(cached.payload, 200, CACHE_DYNAMIC);
  }
  return upstreamResponse(result, options.cacheControl);
}

function trophyBucket(value: string | null): "all" | "0-499" | "500-999" | "1000+" | null {
  return value === null || value === "all"
    ? "all"
    : value === "0-499" || value === "500-999" || value === "1000+"
      ? value
      : null;
}

function trendWindow(value: string | null): "7" | "30" | "90" | "all" | null {
  return value === "7" || value === "30" || value === "90" || value === "all" ? value : null;
}

function boundedLimit(value: string | null, fallback: number, maximum: number): number {
  const requested = Number(value ?? fallback);
  return Number.isFinite(requested) ? Math.min(maximum, Math.max(1, Math.trunc(requested))) : fallback;
}

declare const process: { env: Record<string, string | undefined> };

function boundedInteger(
  envValue: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  const configured = Number(envValue);
  if (!Number.isFinite(configured)) return fallback;
  return Math.min(Math.max(Math.floor(configured), minimum), maximum);
}

function parseJson<T>(text: string | undefined | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const player = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const tag = normalizeBrawlTag(url.searchParams.get("tag"));
  if (!tag) return json({ error: "INVALID_TAG", message: "Enter a valid Brawl Stars player tag." }, 400);

  const includeBattles = url.searchParams.get("includeBattles") !== "0";
  const previewOnly = url.searchParams.get("preview") === "1";
  const profileTtlMs =
    envSeconds(
      process.env,
      ["BRAWL_PLAYER_PROFILE_CACHE_SECONDS", "BRAWL_PROFILE_CACHE_TTL_SECONDS"],
      30 * 60,
    ) * 1_000;
  const battleLogTtlMs =
    envSeconds(
      process.env,
      ["BRAWL_PLAYER_BATTLE_CACHE_SECONDS", "BRAWL_BATTLE_LOG_CACHE_TTL_SECONDS"],
      10 * 60,
    ) * 1_000;

  // Social unfurl previews only need name + trophies; serve from the compact
  // ~200 B player directory row when fresh instead of reading the ~115 KB
  // brawlPlayerCache document or hitting upstream.
  if (previewOnly && !includeBattles) {
    const known = await ctx.runQuery(internal.brawl.players.getPlayerPreview, { tag });
    if (known && known.trophies !== undefined && Date.now() - known.updatedAt < PREVIEW_DIRECTORY_TTL_MS) {
      return json(
        {
          player: {
            tag: `#${known.tag}`,
            name: known.name,
            trophies: known.trophies,
            highestTrophies: known.trophies,
            expLevel: 0,
            expPoints: 0,
            ...(known.iconId !== undefined ? { icon: { id: known.iconId } } : {}),
            ...(known.clubName ? { club: { name: known.clubName } } : {}),
          },
        },
        200,
        CACHE_META,
      );
    }
  }

  if (!includeBattles) {
    const cached = await ctx.runQuery(internal.brawl.players.getPlayerCache, { tag });
    if (
      cached?.profileJson &&
      cached.profileFetchedAt !== undefined &&
      cached.profileFetchedAt > Date.now() - profileTtlMs
    ) {
      return json({ player: parseJson<unknown>(cached.profileJson) }, 200, CACHE_PLAYER);
    }
  }

  const { intake: upstream, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    const claim = await ctx.runMutation(internal.brawl.players.claimPlayerCache, {
      tag,
      profileTtlMs,
      battleLogTtlMs,
      leaseMs: 60_000,
      budgetLimit: boundedInteger(process.env.BRAWL_PUBLIC_MAX_CALLS_PER_HOUR, 1_000, 0, 20_000),
      upstreamEnabled:
        envEnabled(process.env.BRAWL_PUBLIC_API_ENABLED) && upstream.official.isConfigured(),
      skipBattleLog: !includeBattles,
    });

    let profileError: { status: number; message: string } | null = null;
    let profileRawText: string | undefined;
    let battleRawItems: unknown[] | null = null;

    if (claim.fetchProfile || claim.fetchBattleLog) {
      const [profileResult, battleLogResult] = await Promise.all([
        claim.fetchProfile ? upstream.official.player(tag) : Promise.resolve(null),
        claim.fetchBattleLog ? upstream.official.battleLog(tag) : Promise.resolve(null),
      ]);

      if (profileResult) {
        if (profileResult.ok) {
          profileRawText = JSON.stringify(profileResult.rawPayload);
          try {
            await ctx.runMutation(internal.brawl.players.recordProfile, profileResult.value);
          } catch (error) {
            console.warn("Brawl profile record failed", tag, error);
          }
        } else if (profileResult.error.code !== "not_found") {
          profileError = { status: profileResult.status || 502, message: profileResult.error.message };
        } else {
          profileError = { status: 404, message: "That player tag could not be found." };
        }
      }

      if (battleLogResult?.ok && battleLogResult.value.items.length > 0) {
        battleRawItems = battleLogResult.value.items;
        await ctx.scheduler.runAfter(0, internal.brawl.ingest.ingestBattleLogItems, {
          items: battleLogResult.value.items,
          focusTag: tag,
        });
      }
    }

    // Only a request that fetched something has anything to store or a lease
    // to release. A cache hit used to run this anyway, which read the ~110 KB
    // cache row and rewrote it unchanged on every cached profile view.
    if (claim.fetchProfile || claim.fetchBattleLog) {
      await ctx.runMutation(internal.brawl.players.completePlayerCache, {
        tag,
        profileAttempted: claim.fetchProfile,
        battleLogAttempted: claim.fetchBattleLog,
        ...(profileRawText !== undefined ? { profileJson: profileRawText } : {}),
        ...(battleRawItems !== null ? { battleLogJson: JSON.stringify(battleRawItems) } : {}),
      });
    }

    const cachedProfileText = claim.profileJson;
    const effectiveProfileText = profileRawText ?? cachedProfileText ?? null;

    // A fresh not-found is authoritative; every other failure falls back to the
    // last known-good cache before giving up.
    if (effectiveProfileText === null) {
      if (profileError && claim.fetchProfile) {
        if (profileError.status === 404) {
          return json({ error: "PLAYER_NOT_FOUND", message: profileError.message }, 404);
        }
        if (profileError.status === 503) {
          return json(
            {
              error: "API_NOT_CONFIGURED",
              message: "Set BRAWL_STARS_API_TOKEN in the Convex deployment environment.",
            },
            503,
          );
        }
        return json({ error: "UPSTREAM_UNAVAILABLE", message: profileError.message }, profileError.status);
      }
      return json(
        {
          error: claim.limited ? "RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
          message: claim.limited
            ? "Too many player lookups right now. Please try again shortly."
            : "The Brawl Stars API could not be reached. Please try again shortly.",
        },
        claim.limited ? 429 : 502,
      );
    }

    if (!includeBattles) {
      return json({ player: parseJson<unknown>(effectiveProfileText) }, 200, CACHE_PLAYER);
    }

    const effectiveBattleItems: unknown[] =
      battleRawItems ?? parseJson<unknown[]>(claim.battleLogJson) ?? [];

    return json(
      {
        battleLog: { items: effectiveBattleItems },
        player: parseJson<unknown>(effectiveProfileText),
      },
      200,
      CACHE_PLAYER,
    );
  } finally {
    await flushTelemetry();
  }
});

const playerSearch = httpAction(async (ctx, request) => {
  const search = new URL(request.url).searchParams;
  const query = (search.get("q") || "").trim();
  const limit = boundedLimit(search.get("limit"), 12, 25);
  if (!query) return json({ players: [] }, 200, CACHE_PLAYER);
  return json(await ctx.runQuery(api.brawl.players.search, { query, limit }), 200, CACHE_PLAYER);
});

const playerHistory = httpAction(async (ctx, request) => {
  const tag = normalizeBrawlTag(new URL(request.url).searchParams.get("tag"));
  if (!tag) return json({ error: "INVALID_TAG", message: "Enter a valid Brawl Stars player tag." }, 400);
  return json({ snapshots: await ctx.runQuery(api.brawl.players.history, { tag, limit: 180 }) }, 200, CACHE_PLAYER);
});

const playerAnalytics = httpAction(async (ctx, request) => {
  const search = new URL(request.url).searchParams;
  const tag = normalizeBrawlTag(search.get("tag"));
  if (!tag) return json({ error: "INVALID_TAG", message: "Enter a valid Brawl Stars player tag." }, 400);
  const limit = boundedLimit(search.get("limit"), 50, 100);
  const beforeValue = Number(search.get("before"));
  const before = Number.isFinite(beforeValue) && beforeValue > 0 ? beforeValue : undefined;
  return json(await ctx.runQuery(api.brawl.players.analytics, { tag, limit, before }), 200, CACHE_PLAYER);
});

const club = httpAction(async (ctx, request) => {
  const tag = normalizeBrawlTag(new URL(request.url).searchParams.get("tag"));
  if (!tag) return json({ error: "INVALID_TAG", message: "Enter a valid Brawl Stars club tag." }, 400);
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: `club:${tag}`,
      ttlMs: CLUB_TTL_MS,
      cacheControl: CACHE_DYNAMIC,
      fetcher: () => intake.official.club(tag),
      onFresh: async (value) => {
        await ctx.runMutation(internal.brawl.clubs.recordClub, { club: value });
      },
    });
  } finally {
    await flushTelemetry();
  }
});

const clubHistory = httpAction(async (ctx, request) => {
  const tag = normalizeBrawlTag(new URL(request.url).searchParams.get("tag"));
  if (!tag) return json({ error: "INVALID_TAG", message: "Enter a valid Brawl Stars club tag." }, 400);
  return json(
    await ctx.runQuery(api.brawl.clubs.history, {
      tag,
      snapshotLimit: 365,
      eventLimit: 500,
    }),
    200,
    CACHE_DYNAMIC,
  );
});

const clubCommunity = httpAction(async (ctx, request) => {
  const limit = boundedLimit(new URL(request.url).searchParams.get("limit"), 20, 50);
  return json(await ctx.runQuery(api.brawl.clubs.communityActivity, { limit }), 200, CACHE_DYNAMIC);
});

const rankings = httpAction(async (ctx, request) => {
  const search = new URL(request.url).searchParams;
  const kind = search.get("kind");
  const country = (search.get("country") || "global").toLowerCase();
  const limit = boundedLimit(search.get("limit"), 50, 200);
  if (!/^(global|[a-z]{2})$/.test(country)) {
    return json({ error: "INVALID_COUNTRY", message: "Use global or a two-letter country code." }, 400);
  }
  if (kind !== "players" && kind !== "clubs" && kind !== "brawlers") {
    return json({ error: "INVALID_RANKING", message: "Choose players, clubs, or brawlers." }, 400);
  }

  let brawlerId: number | undefined;
  if (kind === "brawlers") {
    const value = search.get("brawlerId");
    if (!value || !/^\d{8}$/.test(value)) {
      return json({ error: "INVALID_BRAWLER", message: "A numeric brawlerId is required." }, 400);
    }
    brawlerId = Number(value);
  }
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: `rankings:${kind}:${country}:${limit}:${brawlerId ?? ""}`,
      ttlMs: RANKINGS_TTL_MS,
      cacheControl: CACHE_DYNAMIC,
      fetcher: () => intake.official.rankings({ country, kind, limit, brawlerId }),
    });
  } finally {
    await flushTelemetry();
  }
});

const brawlers = httpAction(async (ctx) => {
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: "brawlers:v1",
      ttlMs: CATALOG_TTL_MS,
      cacheControl: CACHE_CATALOG,
      fetcher: () => intake.publicMetadata.brawlers(),
    });
  } finally {
    await flushTelemetry();
  }
});

const events = httpAction(async (ctx) => {
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: "events:v1",
      ttlMs: EVENTS_TTL_MS,
      cacheControl: CACHE_DYNAMIC,
      fetcher: () => intake.official.eventRotation(),
    });
  } finally {
    await flushTelemetry();
  }
});

const maps = httpAction(async (ctx) => {
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: "maps:v1",
      ttlMs: CATALOG_TTL_MS,
      cacheControl: CACHE_CATALOG,
      fetcher: () => intake.publicMetadata.maps(),
    });
  } finally {
    await flushTelemetry();
  }
});

const gamemodes = httpAction(async (ctx) => {
  const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
  try {
    return await serveCachedEndpoint(ctx, {
      key: "gamemodes:v1",
      ttlMs: CATALOG_TTL_MS,
      cacheControl: CACHE_CATALOG,
      fetcher: () => intake.publicMetadata.gamemodes(),
    });
  } finally {
    await flushTelemetry();
  }
});

const mapDetail = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const idPart = url.pathname.split("/").filter(Boolean).at(-1) || "";
  if (!/^\d+$/.test(idPart)) {
    return json({ error: "INVALID_MAP", message: "A numeric map id is required." }, 400);
  }
  const mapId = Number(idPart);
  const selectedTrophyBucket = trophyBucket(url.searchParams.get("trophyBucket"));
  if (!selectedTrophyBucket) {
    return json({ error: "INVALID_TROPHY_BUCKET", message: "Choose a supported trophy bracket." }, 400);
  }

  let mapItems: unknown[] | null = null;
  const cachedMaps = await ctx.runQuery(internal.brawl.publicCache.getCachedPublic, {
    key: "maps:v1",
  });
  const now = Date.now();
  if (cachedMaps && cachedMaps.expiresAt > now) {
    const parsed = parseJson<{ items?: unknown[]; list?: unknown[] }>(cachedMaps.payload);
    mapItems = parsed?.items ?? parsed?.list ?? null;
  }

  if (!mapItems) {
    const { intake, flushTelemetry } = createBufferedIntake(ctx, { consumer: "interactive" });
    try {
      const mapsResult = await intake.publicMetadata.maps();
      if (!mapsResult.ok) {
        if (cachedMaps && cachedMaps.staleUntil > now) {
          const parsed = parseJson<{ items?: unknown[]; list?: unknown[] }>(cachedMaps.payload);
          mapItems = parsed?.items ?? parsed?.list ?? null;
        }
        if (!mapItems) return upstreamResponse(mapsResult);
      } else {
        const fetchedAt = Date.now();
        await ctx.runMutation(internal.brawl.publicCache.putCachedPublic, {
          key: "maps:v1",
          payload: mapsResult.rawBody,
          fetchedAt,
          expiresAt: fetchedAt + CATALOG_TTL_MS,
          staleUntil: fetchedAt + STALE_FALLBACK_MS,
        });
        mapItems = mapsResult.value.items;
      }
    } finally {
      await flushTelemetry();
    }
  }

  const map = mapItems.find((item) => {
    if (typeof item !== "object" || item === null || !("id" in item)) return false;
    return item.id === mapId;
  });
  if (!map) return json({ error: "MAP_NOT_FOUND", message: "That map is not in the current catalog." }, 404);

  const meta = await ctx.runQuery(api.brawl.stats.getMapStats, {
    mapId,
    trophyBucket: selectedTrophyBucket,
  });
  return json(
    {
      map,
      stats: meta.stats,
      teams: meta.teams,
      matchups: meta.matchups,
      sampleSize: meta.sampleSize,
      minPicks: meta.minPicks ?? MIN_META_PICKS,
    },
    200,
    CACHE_META,
  );
});

const brawlerMeta = httpAction(async (ctx, request) => {
  const search = new URL(request.url).searchParams;
  const brawlerId = Number(search.get("id"));
  if (!Number.isInteger(brawlerId) || brawlerId <= 0) {
    return json({ error: "INVALID_BRAWLER", message: "A numeric brawler id is required." }, 400);
  }
  const selectedTrophyBucket = trophyBucket(search.get("trophyBucket"));
  if (!selectedTrophyBucket) {
    return json({ error: "INVALID_TROPHY_BUCKET", message: "Choose a supported trophy bracket." }, 400);
  }
  return json(
    await ctx.runQuery(api.brawl.stats.getBrawlerStats, {
      brawlerId,
      trophyBucket: selectedTrophyBucket,
    }),
    200,
    CACHE_META,
  );
});

const metaResearch = httpAction(async (ctx, request) => {
  const selectedTrophyBucket = trophyBucket(new URL(request.url).searchParams.get("trophyBucket"));
  if (!selectedTrophyBucket) {
    return json({ error: "INVALID_TROPHY_BUCKET", message: "Choose a supported trophy bracket." }, 400);
  }
  const snapshot = await ctx.runQuery(internal.brawl.stats.getMetaSnapshot, {
    key: `meta:${selectedTrophyBucket}`,
  });
  if (snapshot) return rawJson(snapshot.payload, 200, CACHE_META);
  return json(await ctx.runQuery(api.brawl.stats.getMetaResearch, { trophyBucket: selectedTrophyBucket }), 200, CACHE_META);
});

const metaTrends = httpAction(async (ctx, request) => {
  const search = new URL(request.url).searchParams;
  const selectedTrophyBucket = trophyBucket(search.get("trophyBucket"));
  const selectedWindow = trendWindow(search.get("window"));
  if (!selectedTrophyBucket) {
    return json({ error: "INVALID_TROPHY_BUCKET", message: "Choose a supported trophy bracket." }, 400);
  }
  if (!selectedWindow) {
    return json({ error: "INVALID_TREND_WINDOW", message: "Choose 7, 30, 90, or all." }, 400);
  }
  const rawBrawlerId = search.get("brawlerId");
  const brawlerId = rawBrawlerId === null ? undefined : Number(rawBrawlerId);
  if (brawlerId !== undefined && (!Number.isInteger(brawlerId) || brawlerId <= 0)) {
    return json({ error: "INVALID_BRAWLER", message: "A numeric brawler id is required." }, 400);
  }
  const hasPrecomputedSnapshot =
    brawlerId === undefined &&
    (selectedWindow === "7" ||
      selectedWindow === "30" ||
      (selectedTrophyBucket === "all" && selectedWindow === "90"));
  if (hasPrecomputedSnapshot) {
    const snapshot = await ctx.runQuery(internal.brawl.stats.getMetaSnapshot, {
      key: `trends:${selectedTrophyBucket}:${selectedWindow}`,
    });
    if (snapshot) return rawJson(snapshot.payload, 200, CACHE_META);
  }
  return json(
    await ctx.runQuery(internal.brawl.stats.getMetaTrends, {
      trophyBucket: selectedTrophyBucket,
      window: selectedWindow,
      brawlerId,
      now: Date.now(),
    }),
    200,
    CACHE_META,
  );
});

const options = httpAction(async () => new Response(null, { headers: { ...baseCorsHeaders, "Cache-Control": CACHE_META }, status: 204 }));

const exactPaths = [
  "/api/player",
  "/api/player-search",
  "/api/player-history",
  "/api/player-analytics",
  "/api/club",
  "/api/club-history",
  "/api/clubs/activity",
  "/api/rankings",
  "/api/brawlers",
  "/api/events",
  "/api/maps",
  "/api/gamemodes",
  "/api/brawler-meta",
  "/api/meta",
  "/api/meta-trends",
] as const;

export function registerBrawlHttpRoutes(http: ReturnType<typeof httpRouter>): void {
  for (const path of exactPaths) {
    http.route({ method: "OPTIONS", path, handler: options });
  }
  http.route({ method: "OPTIONS", pathPrefix: "/api/maps/", handler: options });
  http.route({ method: "GET", path: "/api/player", handler: player });
  http.route({ method: "GET", path: "/api/player-search", handler: playerSearch });
  http.route({ method: "GET", path: "/api/player-history", handler: playerHistory });
  http.route({ method: "GET", path: "/api/player-analytics", handler: playerAnalytics });
  http.route({ method: "GET", path: "/api/club", handler: club });
  http.route({ method: "GET", path: "/api/club-history", handler: clubHistory });
  http.route({ method: "GET", path: "/api/clubs/activity", handler: clubCommunity });
  http.route({ method: "GET", path: "/api/rankings", handler: rankings });
  http.route({ method: "GET", path: "/api/brawlers", handler: brawlers });
  http.route({ method: "GET", path: "/api/events", handler: events });
  http.route({ method: "GET", path: "/api/maps", handler: maps });
  http.route({ method: "GET", pathPrefix: "/api/maps/", handler: mapDetail });
  http.route({ method: "GET", path: "/api/gamemodes", handler: gamemodes });
  http.route({ method: "GET", path: "/api/brawler-meta", handler: brawlerMeta });
  http.route({ method: "GET", path: "/api/meta", handler: metaResearch });
  http.route({ method: "GET", path: "/api/meta-trends", handler: metaTrends });
}
