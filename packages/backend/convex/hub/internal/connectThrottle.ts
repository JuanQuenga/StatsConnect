import { ConvexError, v } from "convex/values";
import { internalMutation, type MutationCtx } from "../../_generated/server";

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 6;
const MAX_PRUNE_ROWS = 200;
const GLOBAL_KEY = "__global__";
const GLOBAL_MAX_PER_WINDOW = 120;
const GLOBAL_SHARDS = 8;
const GLOBAL_SHARD_MAX = Math.ceil(GLOBAL_MAX_PER_WINDOW / GLOBAL_SHARDS);

export const checkAndRecord = internalMutation({
  args: { ownerKey: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const cutoff = now - WINDOW_MS;
    const row = await ctx.db
      .query("connectThrottles")
      .withIndex("by_owner_key", (query) => query.eq("ownerKey", args.ownerKey))
      .unique();
    const attempts = (row?.attempts ?? []).filter((timestamp) => timestamp > cutoff);
    if (attempts.length >= MAX_ATTEMPTS) {
      throw new ConvexError({
        code: "RATE_LIMITED",
        message: "Too many connection attempts. Wait a minute and try again.",
      });
    }
    const next = [...attempts, now];
    if (row) await ctx.db.patch(row._id, { attempts: next, updatedAt: now });
    else await ctx.db.insert("connectThrottles", { ownerKey: args.ownerKey, attempts: next, updatedAt: now });
    return null;
  },
});

/**
 * Shared anonymous ceiling for preview lookups. Spoofable client keys cannot
 * evade the per-viewer limit, so this bounds aggregate unauthenticated
 * upstream proxy traffic per minute regardless of key rotation.
 */
export const checkAndRecordGlobal = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const cutoff = now - WINDOW_MS;
    const shardKey = `${GLOBAL_KEY}:${Math.floor(Math.random() * GLOBAL_SHARDS)}`;
    const row = await ctx.db
      .query("connectThrottles")
      .withIndex("by_owner_key", (query) => query.eq("ownerKey", shardKey))
      .unique();
    const attempts = (row?.attempts ?? []).filter((timestamp) => timestamp > cutoff);
    if (attempts.length >= GLOBAL_SHARD_MAX) {
      throw new ConvexError({
        code: "RATE_LIMITED",
        message: "Too many connection attempts right now. Try again shortly.",
      });
    }
    // Keep only a bounded tail; global shard rows never prune by age.
    const next = [...attempts.slice(-GLOBAL_SHARD_MAX), now];
    if (row) await ctx.db.patch(row._id, { attempts: next, updatedAt: now });
    else await ctx.db.insert("connectThrottles", { ownerKey: shardKey, attempts: next, updatedAt: now });
    return null;
  },
});

export async function pruneExpiredConnectThrottles(
  ctx: MutationCtx,
  now: number,
  limit: number,
): Promise<number> {
  const clamped = Math.max(0, Math.min(Math.floor(limit), MAX_PRUNE_ROWS));
  if (clamped === 0) return 0;

  // Global shard rows are long-lived; only stale per-key rows are collected.
  const rows = await ctx.db
    .query("connectThrottles")
    .withIndex("by_updated_at", (query) => query.lte("updatedAt", now - WINDOW_MS))
    .order("asc")
    .take(clamped);
  let deleted = 0;
  for (const row of rows) {
    if (row.ownerKey === GLOBAL_KEY || row.ownerKey.startsWith(`${GLOBAL_KEY}:`)) continue;
    await ctx.db.delete(row._id);
    deleted += 1;
  }
  return deleted;
}

export const pruneExpired = internalMutation({
  args: { now: v.number(), limit: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    return pruneExpiredConnectThrottles(ctx, args.now, args.limit);
  },
});
