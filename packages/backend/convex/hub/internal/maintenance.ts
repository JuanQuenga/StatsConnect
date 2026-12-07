import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { backgroundCronEnabled } from "../../cronPolicy";
import { pruneExpiredConnectThrottles } from "./connectThrottle";
import { pruneExpiredProfileCache } from "./profileCache";
import { pruneOldRefreshBudgets } from "./watchTargets";

const DAY_MS = 24 * 60 * 60_000;
const RETENTION_MS = 30 * DAY_MS;

declare const process: { env: Record<string, string | undefined> };

/** Single bounded maintenance pass pruning expired Hub caches and retired watches. */
export const pruneAll = internalMutation({
  args: {},
  returns: v.object({
    profileCacheRows: v.number(),
    connectThrottleRows: v.number(),
    refreshBudgetRows: v.number(),
    idleWatchTargets: v.number(),
    expiredWatchDemands: v.number(),
  }),
  handler: async (ctx) => {
    if (!backgroundCronEnabled(process.env)) {
      return {
        profileCacheRows: 0,
        connectThrottleRows: 0,
        refreshBudgetRows: 0,
        idleWatchTargets: 0,
        expiredWatchDemands: 0,
      };
    }

    const now = Date.now();
    const cutoff = now - RETENTION_MS;

    const profileCacheRows = await pruneExpiredProfileCache(ctx, now, 200);
    const connectThrottleRows = await pruneExpiredConnectThrottles(ctx, now, 200);
    const refreshBudgetRows = await pruneOldRefreshBudgets(ctx, now, 32);

    let idleWatchTargets = 0;
    for (const entity of ["player", "club"] as const) {
      const candidates = await ctx.db
        .query("watchTargets")
        .withIndex("by_status_and_entity_and_next_due_at", (query) =>
          query.eq("status", "idle").eq("entity", entity),
        )
        .take(50);
      for (const row of candidates) {
        if (row.idleAt !== undefined && row.idleAt < cutoff) {
          await ctx.db.delete(row._id);
          idleWatchTargets += 1;
        }
      }
    }

    const expiredDemands = await ctx.db
      .query("watchDemands")
      .withIndex("by_status_and_expires_at", (query) =>
        query
          .eq("status", "expired")
          .gt("expiresAt", 0)
          .lte("expiresAt", cutoff),
      )
      .take(50);
    for (const demand of expiredDemands) {
      await ctx.db.delete(demand._id);
    }

    return {
      profileCacheRows,
      connectThrottleRows,
      refreshBudgetRows,
      idleWatchTargets,
      expiredWatchDemands: expiredDemands.length,
    };
  },
});
