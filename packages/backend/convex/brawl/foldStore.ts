import type { MutationCtx } from "../_generated/server";
import type { FoldMaps, StatDelta, TeamStatDelta } from "./foldPolicy";

/**
 * Database half of battle folding: applies folded per-key deltas to the five
 * aggregate tables, one read and one write per distinct key.
 */
export async function applyFoldMaps(ctx: MutationCtx, deltas: FoldMaps): Promise<void> {
  await flushMapBrawlerStats(ctx, deltas.brawlerDeltas);
  await flushDailyBrawlerStats(ctx, deltas.dailyBrawlerDeltas);
  await flushTeamStats(ctx, deltas.teamDeltas);
  await flushMatchupStats(ctx, deltas.matchupDeltas);
  await flushDailyMatchupStats(ctx, deltas.dailyMatchupDeltas);
}

export async function flushMapBrawlerStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  for (const [key, delta] of deltas) {
    const [rawMapId, rawBrawlerId, trophyBucket] = key.split("|");
    const mapId = Number(rawMapId);
    const brawlerId = Number(rawBrawlerId);
    const existing = await ctx.db
      .query("mapBrawlerStats")
      .withIndex("by_map_brawler_bucket", (q) =>
        q.eq("mapId", mapId).eq("brawlerId", brawlerId).eq("trophyBucket", trophyBucket),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        picks: existing.picks + delta.picks,
        wins: existing.wins + delta.wins,
        losses: existing.losses + delta.losses,
        starPlayer: existing.starPlayer + delta.starPlayer,
      });
      continue;
    }
    await ctx.db.insert("mapBrawlerStats", {
      mapId,
      brawlerId,
      trophyBucket,
      picks: delta.picks,
      wins: delta.wins,
      losses: delta.losses,
      starPlayer: delta.starPlayer,
    });
  }
}

export async function flushDailyBrawlerStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  for (const [key, delta] of deltas) {
    const [rawMapId, rawBrawlerId, trophyBucket, rawDay] = key.split("|");
    const mapId = Number(rawMapId);
    const brawlerId = Number(rawBrawlerId);
    const day = Number(rawDay);
    const existing = await ctx.db
      .query("dailyMapBrawlerStats")
      .withIndex("by_map_brawler_bucket_and_day", (q) =>
        q.eq("mapId", mapId).eq("brawlerId", brawlerId).eq("trophyBucket", trophyBucket).eq("day", day),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        picks: existing.picks + delta.picks,
        wins: existing.wins + delta.wins,
        losses: existing.losses + delta.losses,
        starPlayer: existing.starPlayer + delta.starPlayer,
        firstBattleAt: Math.min(existing.firstBattleAt, delta.firstBattleAt ?? existing.firstBattleAt),
        lastBattleAt: Math.max(existing.lastBattleAt, delta.lastBattleAt ?? existing.lastBattleAt),
      });
      continue;
    }
    await ctx.db.insert("dailyMapBrawlerStats", {
      day,
      mapId,
      brawlerId,
      trophyBucket,
      picks: delta.picks,
      wins: delta.wins,
      losses: delta.losses,
      starPlayer: delta.starPlayer,
      firstBattleAt: delta.firstBattleAt ?? 0,
      lastBattleAt: delta.lastBattleAt ?? 0,
    });
  }
}

export async function flushTeamStats(ctx: MutationCtx, deltas: Map<string, TeamStatDelta>): Promise<void> {
  for (const [key, delta] of deltas) {
    const [rawMapId, trophyBucket, teamHash] = key.split("|");
    const mapId = Number(rawMapId);
    const existing = await ctx.db
      .query("mapTeamStats")
      .withIndex("by_map_bucket_hash", (q) =>
        q.eq("mapId", mapId).eq("trophyBucket", trophyBucket).eq("teamHash", teamHash),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        picks: existing.picks + delta.picks,
        wins: existing.wins + delta.wins,
        losses: existing.losses + delta.losses,
      });
      continue;
    }
    await ctx.db.insert("mapTeamStats", {
      mapId,
      teamHash,
      brawlerIds: delta.brawlerIds,
      trophyBucket,
      picks: delta.picks,
      wins: delta.wins,
      losses: delta.losses,
    });
  }
}

export async function flushMatchupStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  for (const [key, delta] of deltas) {
    const [rawMapId, trophyBucket, rawBrawlerId, rawOpponentId] = key.split("|");
    const mapId = Number(rawMapId);
    const brawlerId = Number(rawBrawlerId);
    const opponentBrawlerId = Number(rawOpponentId);
    const existing = await ctx.db
      .query("mapBrawlerMatchups")
      .withIndex("by_map_bucket_brawler_opponent", (q) =>
        q
          .eq("mapId", mapId)
          .eq("trophyBucket", trophyBucket)
          .eq("brawlerId", brawlerId)
          .eq("opponentBrawlerId", opponentBrawlerId),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        picks: existing.picks + delta.picks,
        wins: existing.wins + delta.wins,
        losses: existing.losses + delta.losses,
      });
      continue;
    }
    await ctx.db.insert("mapBrawlerMatchups", {
      mapId,
      trophyBucket,
      brawlerId,
      opponentBrawlerId,
      picks: delta.picks,
      wins: delta.wins,
      losses: delta.losses,
    });
  }
}

export async function flushDailyMatchupStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  for (const [key, delta] of deltas) {
    const [rawMapId, trophyBucket, rawBrawlerId, rawOpponentId, rawDay] = key.split("|");
    const mapId = Number(rawMapId);
    const brawlerId = Number(rawBrawlerId);
    const opponentBrawlerId = Number(rawOpponentId);
    const day = Number(rawDay);
    const existing = await ctx.db
      .query("dailyBrawlerMatchups")
      .withIndex("by_map_bucket_brawler_opponent_and_day", (q) =>
        q
          .eq("mapId", mapId)
          .eq("trophyBucket", trophyBucket)
          .eq("brawlerId", brawlerId)
          .eq("opponentBrawlerId", opponentBrawlerId)
          .eq("day", day),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        picks: existing.picks + delta.picks,
        wins: existing.wins + delta.wins,
        losses: existing.losses + delta.losses,
        firstBattleAt: Math.min(existing.firstBattleAt, delta.firstBattleAt ?? existing.firstBattleAt),
        lastBattleAt: Math.max(existing.lastBattleAt, delta.lastBattleAt ?? existing.lastBattleAt),
      });
      continue;
    }
    await ctx.db.insert("dailyBrawlerMatchups", {
      day,
      mapId,
      trophyBucket,
      brawlerId,
      opponentBrawlerId,
      picks: delta.picks,
      wins: delta.wins,
      losses: delta.losses,
      firstBattleAt: delta.firstBattleAt ?? 0,
      lastBattleAt: delta.lastBattleAt ?? 0,
    });
  }
}

