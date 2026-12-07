import type { MutationCtx } from "../_generated/server";
import type { FoldMaps, StatDelta, TeamStatDelta } from "./foldPolicy";

const FLUSH_BATCH_SIZE = 50;

async function inChunks<T>(items: T[], size: number, fn: (batch: T[]) => Promise<void>): Promise<void> {
  for (let index = 0; index < items.length; index += size) {
    await fn(items.slice(index, index + size));
  }
}

/**
 * Database half of battle folding: applies folded per-key deltas to the five
 * aggregate tables, one read and one write per distinct key, batched in parallel.
 */
export async function applyFoldMaps(ctx: MutationCtx, deltas: FoldMaps): Promise<void> {
  await flushMapBrawlerStats(ctx, deltas.brawlerDeltas);
  await flushDailyBrawlerStats(ctx, deltas.dailyBrawlerDeltas);
  await flushTeamStats(ctx, deltas.teamDeltas);
  await flushMatchupStats(ctx, deltas.matchupDeltas);
  await flushDailyMatchupStats(ctx, deltas.dailyMatchupDeltas);
}

export async function flushMapBrawlerStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  await inChunks([...deltas.entries()], FLUSH_BATCH_SIZE, async (batch) => {
    const parsed = batch.map(([key, delta]) => {
      const [rawMapId, rawBrawlerId, trophyBucket] = key.split("|");
      return { mapId: Number(rawMapId), brawlerId: Number(rawBrawlerId), trophyBucket, delta };
    });
    const existingRows = await Promise.all(
      parsed.map((item) =>
        ctx.db
          .query("mapBrawlerStats")
          .withIndex("by_map_brawler_bucket", (q) =>
            q.eq("mapId", item.mapId).eq("brawlerId", item.brawlerId).eq("trophyBucket", item.trophyBucket),
          )
          .unique(),
      ),
    );
    await Promise.all(
      parsed.map((item, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            picks: existing.picks + item.delta.picks,
            wins: existing.wins + item.delta.wins,
            losses: existing.losses + item.delta.losses,
            starPlayer: existing.starPlayer + item.delta.starPlayer,
          });
        }
        return ctx.db.insert("mapBrawlerStats", {
          mapId: item.mapId,
          brawlerId: item.brawlerId,
          trophyBucket: item.trophyBucket,
          picks: item.delta.picks,
          wins: item.delta.wins,
          losses: item.delta.losses,
          starPlayer: item.delta.starPlayer,
        });
      }),
    );
  });
}

export async function flushDailyBrawlerStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  await inChunks([...deltas.entries()], FLUSH_BATCH_SIZE, async (batch) => {
    const parsed = batch.map(([key, delta]) => {
      const [rawMapId, rawBrawlerId, trophyBucket, rawDay] = key.split("|");
      return { mapId: Number(rawMapId), brawlerId: Number(rawBrawlerId), trophyBucket, day: Number(rawDay), delta };
    });
    const existingRows = await Promise.all(
      parsed.map((item) =>
        ctx.db
          .query("dailyMapBrawlerStats")
          .withIndex("by_map_brawler_bucket_and_day", (q) =>
            q.eq("mapId", item.mapId).eq("brawlerId", item.brawlerId).eq("trophyBucket", item.trophyBucket).eq("day", item.day),
          )
          .unique(),
      ),
    );
    await Promise.all(
      parsed.map((item, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            picks: existing.picks + item.delta.picks,
            wins: existing.wins + item.delta.wins,
            losses: existing.losses + item.delta.losses,
            starPlayer: existing.starPlayer + item.delta.starPlayer,
            firstBattleAt: Math.min(existing.firstBattleAt, item.delta.firstBattleAt ?? existing.firstBattleAt),
            lastBattleAt: Math.max(existing.lastBattleAt, item.delta.lastBattleAt ?? existing.lastBattleAt),
          });
        }
        return ctx.db.insert("dailyMapBrawlerStats", {
          day: item.day,
          mapId: item.mapId,
          brawlerId: item.brawlerId,
          trophyBucket: item.trophyBucket,
          picks: item.delta.picks,
          wins: item.delta.wins,
          losses: item.delta.losses,
          starPlayer: item.delta.starPlayer,
          firstBattleAt: item.delta.firstBattleAt ?? 0,
          lastBattleAt: item.delta.lastBattleAt ?? 0,
        });
      }),
    );
  });
}

export async function flushTeamStats(ctx: MutationCtx, deltas: Map<string, TeamStatDelta>): Promise<void> {
  await inChunks([...deltas.entries()], FLUSH_BATCH_SIZE, async (batch) => {
    const parsed = batch.map(([key, delta]) => {
      const [rawMapId, trophyBucket, teamHash] = key.split("|");
      return { mapId: Number(rawMapId), trophyBucket, teamHash, delta };
    });
    const existingRows = await Promise.all(
      parsed.map((item) =>
        ctx.db
          .query("mapTeamStats")
          .withIndex("by_map_bucket_hash", (q) =>
            q.eq("mapId", item.mapId).eq("trophyBucket", item.trophyBucket).eq("teamHash", item.teamHash),
          )
          .unique(),
      ),
    );
    await Promise.all(
      parsed.map(({ mapId, trophyBucket, teamHash, delta }, idx) => {
        const existing = existingRows[idx];
        const lastSeenAt =
          delta.lastBattleAt !== undefined
            ? Math.max(existing?.lastSeenAt ?? 0, delta.lastBattleAt)
            : existing?.lastSeenAt;
        if (existing) {
          return ctx.db.patch(existing._id, {
            picks: existing.picks + delta.picks,
            wins: existing.wins + delta.wins,
            losses: existing.losses + delta.losses,
            ...(lastSeenAt !== undefined ? { lastSeenAt } : {}),
          });
        }
        return ctx.db.insert("mapTeamStats", {
          mapId,
          teamHash,
          brawlerIds: delta.brawlerIds,
          trophyBucket,
          picks: delta.picks,
          wins: delta.wins,
          losses: delta.losses,
          ...(lastSeenAt !== undefined ? { lastSeenAt } : {}),
        });
      }),
    );
  });
}

export async function flushMatchupStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  await inChunks([...deltas.entries()], FLUSH_BATCH_SIZE, async (batch) => {
    const parsed = batch.map(([key, delta]) => {
      const [rawMapId, trophyBucket, rawBrawlerId, rawOpponentId] = key.split("|");
      return {
        mapId: Number(rawMapId),
        trophyBucket,
        brawlerId: Number(rawBrawlerId),
        opponentBrawlerId: Number(rawOpponentId),
        delta,
      };
    });
    const existingRows = await Promise.all(
      parsed.map((item) =>
        ctx.db
          .query("mapBrawlerMatchups")
          .withIndex("by_map_bucket_brawler_opponent", (q) =>
            q
              .eq("mapId", item.mapId)
              .eq("trophyBucket", item.trophyBucket)
              .eq("brawlerId", item.brawlerId)
              .eq("opponentBrawlerId", item.opponentBrawlerId),
          )
          .unique(),
      ),
    );
    await Promise.all(
      parsed.map((item, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            picks: existing.picks + item.delta.picks,
            wins: existing.wins + item.delta.wins,
            losses: existing.losses + item.delta.losses,
          });
        }
        return ctx.db.insert("mapBrawlerMatchups", {
          mapId: item.mapId,
          trophyBucket: item.trophyBucket,
          brawlerId: item.brawlerId,
          opponentBrawlerId: item.opponentBrawlerId,
          picks: item.delta.picks,
          wins: item.delta.wins,
          losses: item.delta.losses,
        });
      }),
    );
  });
}

export async function flushDailyMatchupStats(ctx: MutationCtx, deltas: Map<string, StatDelta>): Promise<void> {
  await inChunks([...deltas.entries()], FLUSH_BATCH_SIZE, async (batch) => {
    const parsed = batch.map(([key, delta]) => {
      const [rawMapId, trophyBucket, rawBrawlerId, rawOpponentId, rawDay] = key.split("|");
      return {
        mapId: Number(rawMapId),
        trophyBucket,
        brawlerId: Number(rawBrawlerId),
        opponentBrawlerId: Number(rawOpponentId),
        day: Number(rawDay),
        delta,
      };
    });
    const existingRows = await Promise.all(
      parsed.map((item) =>
        ctx.db
          .query("dailyBrawlerMatchups")
          .withIndex("by_map_bucket_brawler_opponent_and_day", (q) =>
            q
              .eq("mapId", item.mapId)
              .eq("trophyBucket", item.trophyBucket)
              .eq("brawlerId", item.brawlerId)
              .eq("opponentBrawlerId", item.opponentBrawlerId)
              .eq("day", item.day),
          )
          .unique(),
      ),
    );
    await Promise.all(
      parsed.map((item, idx) => {
        const existing = existingRows[idx];
        if (existing) {
          return ctx.db.patch(existing._id, {
            picks: existing.picks + item.delta.picks,
            wins: existing.wins + item.delta.wins,
            losses: existing.losses + item.delta.losses,
            firstBattleAt: Math.min(existing.firstBattleAt, item.delta.firstBattleAt ?? existing.firstBattleAt),
            lastBattleAt: Math.max(existing.lastBattleAt, item.delta.lastBattleAt ?? existing.lastBattleAt),
          });
        }
        return ctx.db.insert("dailyBrawlerMatchups", {
          day: item.day,
          mapId: item.mapId,
          trophyBucket: item.trophyBucket,
          brawlerId: item.brawlerId,
          opponentBrawlerId: item.opponentBrawlerId,
          picks: item.delta.picks,
          wins: item.delta.wins,
          losses: item.delta.losses,
          firstBattleAt: item.delta.firstBattleAt ?? 0,
          lastBattleAt: item.delta.lastBattleAt ?? 0,
        });
      }),
    );
  });
}

