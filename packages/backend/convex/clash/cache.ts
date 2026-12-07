import { v, type Infer } from "convex/values";
import { internalMutation, internalQuery, query, type MutationCtx } from "../_generated/server";
import { cacheKind } from "./schema";

const profileInput = v.object({
  kind: v.union(v.literal("player"), v.literal("clan")),
  tag: v.string(),
  name: v.string(),
  value: v.number()
});

const putEntryInput = {
  key: v.string(),
  kind: cacheKind,
  payload: v.string(),
  fetchedAt: v.number(),
  expiresAt: v.number(),
  profile: v.optional(profileInput)
};

const fetchLogInput = {
  endpoint: v.string(),
  operation: v.string(),
  status: v.number(),
  ok: v.boolean(),
  fetchedAt: v.number(),
  durationMs: v.number(),
  errorKind: v.optional(v.union(
    v.literal("configuration"),
    v.literal("network"),
    v.literal("http"),
    v.literal("invalid_response")
  ))
};

async function writeCacheEntry(
  ctx: MutationCtx,
  args: {
    key: string;
    kind: Infer<typeof cacheKind>;
    payload: string;
    fetchedAt: number;
    expiresAt: number;
    profile?: { kind: "player" | "clan"; tag: string; name: string; value: number };
  }
) {
  const existing = await ctx.db
    .query("apiCache")
    .withIndex("by_key", (q) => q.eq("key", args.key))
    .unique();

  const value = {
    key: args.key,
    kind: args.kind,
    payload: args.payload,
    fetchedAt: args.fetchedAt,
    expiresAt: args.expiresAt,
    sourceVersion: "clash-royale-v1"
  };

  if (existing) await ctx.db.patch(existing._id, value);
  else await ctx.db.insert("apiCache", value);

  if (args.profile) {
    // Only record a snapshot when the tracked value actually moved, so the
    // history table doesn't fill with duplicate rows on every cache refresh.
    const latest = await ctx.db
      .query("profileHistory")
      .withIndex("by_profile", (q) => q.eq("kind", args.profile!.kind).eq("tag", args.profile!.tag))
      .order("desc")
      .first();

    if (!latest || latest.value !== args.profile.value) {
      await ctx.db.insert("profileHistory", {
        ...args.profile,
        recordedAt: args.fetchedAt
      });
    }
  }
}

export const get = internalQuery({
  args: { key: v.string() },
  handler: async (ctx, args) => {
    return ctx.db
      .query("apiCache")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .unique();
  }
});

export const getMany = internalQuery({
  args: { keys: v.array(v.string()) },
  handler: async (ctx, args) => {
    return Promise.all(
      args.keys.map((key) =>
        ctx.db
          .query("apiCache")
          .withIndex("by_key", (q) => q.eq("key", key))
          .unique()
      )
    );
  }
});

export const put = internalMutation({
  args: putEntryInput,
  handler: async (ctx, args) => {
    await writeCacheEntry(ctx, args);
  }
});

export const putMany = internalMutation({
  args: { entries: v.array(v.object(putEntryInput)) },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const entry of args.entries) {
      await writeCacheEntry(ctx, entry);
    }
    return null;
  }
});

export const logFetch = internalMutation({
  args: fetchLogInput,
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.insert("clashApiFetchLogs", args);
    return null;
  }
});

export const logFetchBatch = internalMutation({
  args: { logs: v.array(v.object(fetchLogInput)) },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const entry of args.logs) {
      await ctx.db.insert("clashApiFetchLogs", entry);
    }
    return null;
  }
});

export const history = query({
  args: {
    kind: v.union(v.literal("player"), v.literal("clan")),
    tag: v.string()
  },
  handler: async (ctx, args) => {
    // by_profile is [kind, tag, recordedAt], so this walks the index backwards
    // instead of scanning the whole table the way the old .filter() did.
    const rows = await ctx.db
      .query("profileHistory")
      .withIndex("by_profile", (query) => query.eq("kind", args.kind).eq("tag", args.tag))
      .order("desc")
      .take(60);

    return rows.reverse();
  }
});
