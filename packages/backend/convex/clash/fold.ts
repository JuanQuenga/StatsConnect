import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { computeCardReport, computeDeckReport, computeTowerReport } from "./analytics";
import {
  accumulateObservations,
  decodeClashFoldInput,
  entriesToClashFoldDeltas,
  newClashFoldDeltas,
  type ClashFoldEntry,
} from "./foldPolicy";
import { applyClashDeltas } from "./foldStore";
import type { DeckObservation } from "./lib/battles";
import { metaMode } from "./schema";

const FOLD_PAGE_ROWS = 1_500;
const FOLD_SETTLE_MS = 60_000;
const FOLD_FIRST_RUN_LOOKBACK_MS = 48 * 60 * 60 * 1_000;
const MAX_FOLD_WINDOW_MS = 24 * 60 * 60 * 1_000;
const LEGACY_RECOVERY_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1_000;
const FOLD_PROTOCOL_VERSION = 2;

const clashFoldEntry = v.union(
  v.object({
    table: v.literal("deck"),
    day: v.number(),
    mode: metaMode,
    deckHash: v.string(),
    cardIds: v.array(v.number()),
    evolutionIds: v.array(v.number()),
    uses: v.number(),
    wins: v.number(),
    crowns: v.number(),
    trophySum: v.number(),
    trophySamples: v.number(),
    arenaIds: v.array(v.number()),
    arenaNames: v.array(v.string()),
  }),
  v.object({
    table: v.literal("card"),
    day: v.number(),
    mode: metaMode,
    cardId: v.number(),
    uses: v.number(),
    wins: v.number(),
  }),
  v.object({
    table: v.literal("tower"),
    day: v.number(),
    mode: metaMode,
    towerCardId: v.number(),
    uses: v.number(),
    wins: v.number(),
  }),
  v.object({
    table: v.literal("matchup"),
    day: v.number(),
    mode: metaMode,
    deckHash: v.string(),
    oppDeckHash: v.string(),
    cardIds: v.array(v.number()),
    oppCardIds: v.array(v.number()),
    uses: v.number(),
    wins: v.number(),
  }),
  v.object({
    table: v.literal("touched"),
    mode: metaMode,
    day: v.number(),
  }),
);

export const beginFold = internalMutation({
  args: {},
  returns: v.object({
    rangeStart: v.number(),
    rangeEnd: v.number(),
    nextChunk: v.number(),
  }),
  handler: async (ctx) => {
    const now = Date.now();
    const state = await ctx.db.query("clashFoldState").first();
    // Resume an open v2 range. If a legacy v1 range was wedged on an oversized
    // battle chunk, recover cleanly from the recent 7-day window so folding
    // and retention both unblock automatically on the next run.
    if (state?.rangeEnd !== undefined && state.version === FOLD_PROTOCOL_VERSION) {
      return { rangeStart: state.cursor, rangeEnd: state.rangeEnd, nextChunk: state.nextChunk ?? 0 };
    }
    const rawEnd = now - FOLD_SETTLE_MS;
    let start = state
      ? state.rangeEnd !== undefined && state.version !== FOLD_PROTOCOL_VERSION
        ? Math.max(state.cursor, now - LEGACY_RECOVERY_LOOKBACK_MS)
        : state.cursor
      : now - FOLD_FIRST_RUN_LOOKBACK_MS;
    let end = Math.min(rawEnd, start + MAX_FOLD_WINDOW_MS);
    if (end < rawEnd) {
      const firstInWindow = await ctx.db
        .query("clashSeenBattles")
        .withIndex("by_creation_time", (q) => q.gt("_creationTime", start).lte("_creationTime", end))
        .first();
      if (!firstInWindow) {
        const nextRow = await ctx.db
          .query("clashSeenBattles")
          .withIndex("by_creation_time", (q) => q.gt("_creationTime", end).lte("_creationTime", rawEnd))
          .first();
        if (nextRow) {
          start = Math.max(start, nextRow._creationTime - 1);
          end = Math.min(rawEnd, start + MAX_FOLD_WINDOW_MS);
        } else {
          end = rawEnd;
        }
      }
    }
    end = Math.max(end, start);
    if (state) {
      await ctx.db.patch(state._id, {
        cursor: start,
        rangeEnd: end,
        nextChunk: 0,
        version: FOLD_PROTOCOL_VERSION,
        updatedAt: now,
      });
      return { rangeStart: start, rangeEnd: end, nextChunk: 0 };
    }
    await ctx.db.insert("clashFoldState", {
      cursor: start,
      rangeEnd: end,
      nextChunk: 0,
      version: FOLD_PROTOCOL_VERSION,
      updatedAt: now,
    });
    return { rangeStart: start, rangeEnd: end, nextChunk: 0 };
  },
});

export const foldPage = internalQuery({
  args: { rangeStart: v.number(), rangeEnd: v.number(), cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    folds: v.array(v.string()),
    rows: v.number(),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("clashSeenBattles")
      .withIndex("by_creation_time", (q) =>
        q.gt("_creationTime", args.rangeStart).lte("_creationTime", args.rangeEnd)
      )
      .paginate({ cursor: args.cursor, numItems: FOLD_PAGE_ROWS });
    return {
      folds: page.page.flatMap((row) => (row.fold ? [row.fold] : [])),
      rows: page.page.length,
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});

export const applyFoldEntriesChunk = internalMutation({
  args: {
    rangeEnd: v.number(),
    index: v.number(),
    entries: v.array(clashFoldEntry),
  },
  returns: v.object({ applied: v.boolean() }),
  handler: async (ctx, args) => {
    const state = await ctx.db.query("clashFoldState").first();
    if (
      !state ||
      state.version !== FOLD_PROTOCOL_VERSION ||
      state.rangeEnd !== args.rangeEnd ||
      (state.nextChunk ?? 0) !== args.index
    ) {
      return { applied: false };
    }
    if (args.entries.length > 0) {
      await applyClashDeltas(ctx, entriesToClashFoldDeltas(args.entries as ClashFoldEntry[]), Date.now());
    }
    await ctx.db.patch(state._id, { nextChunk: args.index + 1, updatedAt: Date.now() });
    return { applied: true };
  },
});

export const applyFoldChunk = internalMutation({
  args: {
    rangeEnd: v.number(),
    index: v.number(),
    folds: v.array(v.string()),
  },
  returns: v.object({ applied: v.boolean() }),
  handler: async (ctx, args) => {
    const state = await ctx.db.query("clashFoldState").first();
    if (!state || state.rangeEnd !== args.rangeEnd || (state.nextChunk ?? 0) !== args.index) {
      return { applied: false };
    }
    const observations: DeckObservation[] = [];
    for (const payload of args.folds) {
      observations.push(...decodeClashFoldInput(payload));
    }
    if (observations.length > 0) {
      const deltas = newClashFoldDeltas();
      accumulateObservations(deltas, observations);
      await applyClashDeltas(ctx, deltas, Date.now());
    }
    await ctx.db.patch(state._id, { nextChunk: args.index + 1, updatedAt: Date.now() });
    return { applied: true };
  },
});

export const finishFold = internalMutation({
  args: { rangeEnd: v.number(), chunks: v.number() },
  returns: v.object({ finished: v.boolean() }),
  handler: async (ctx, args) => {
    const state = await ctx.db.query("clashFoldState").first();
    if (!state || state.rangeEnd !== args.rangeEnd || (state.nextChunk ?? 0) < args.chunks) {
      return { finished: false };
    }
    await ctx.db.patch(state._id, {
      cursor: args.rangeEnd,
      rangeEnd: undefined,
      nextChunk: undefined,
      version: FOLD_PROTOCOL_VERSION,
      updatedAt: Date.now(),
    });
    return { finished: true };
  },
});

export const foldPending = internalAction({
  args: {},
  returns: v.object({ battles: v.number(), chunks: v.number(), finished: v.boolean() }),
  handler: async (ctx): Promise<{ battles: number; chunks: number; finished: boolean }> => {
    const result = await ctx.runAction(internal.clash.foldNode.foldPending, {});
    return { battles: result.battles, chunks: result.chunks, finished: result.finished };
  },
});

export const materializeMetaSnapshot = internalMutation({
  args: {
    kind: v.union(v.literal("cardReport"), v.literal("deckReport"), v.literal("towerReport")),
    mode: metaMode,
    windowDays: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const key = `${args.kind}:${args.mode}:${args.windowDays}`;
    const data =
      args.kind === "cardReport"
        ? await computeCardReport(ctx, args.mode, args.windowDays)
        : args.kind === "deckReport"
          ? await computeDeckReport(ctx, args.mode, args.windowDays)
          : await computeTowerReport(ctx, args.mode, args.windowDays);
    const now = Date.now();
    const payload = JSON.stringify(data);
    const existing = await ctx.db
      .query("clashMetaSnapshots")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { payload, computedAt: now });
    } else {
      await ctx.db.insert("clashMetaSnapshots", { key, payload, computedAt: now });
    }
    return null;
  },
});
