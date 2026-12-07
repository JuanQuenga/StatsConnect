import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { computeCardReport, computeDeckReport, computeTowerReport } from "./analytics";
import {
  accumulateObservations,
  decodeClashFoldInput,
  newClashFoldDeltas,
} from "./foldPolicy";
import { applyClashDeltas } from "./foldStore";
import type { DeckObservation } from "./lib/battles";
import { metaMode } from "./schema";

const FOLD_PAGE_ROWS = 500;
const FOLD_SETTLE_MS = 60_000;
const FOLD_FIRST_RUN_LOOKBACK_MS = 48 * 60 * 60 * 1_000;
const MAX_FOLD_WINDOW_MS = 6 * 60 * 60 * 1_000;
const CHUNK_ENTRIES = 500;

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
    if (state?.rangeEnd !== undefined) {
      return { rangeStart: state.cursor, rangeEnd: state.rangeEnd, nextChunk: state.nextChunk ?? 0 };
    }
    const rawEnd = now - FOLD_SETTLE_MS;
    let start = state ? state.cursor : now - FOLD_FIRST_RUN_LOOKBACK_MS;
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
      await ctx.db.patch(state._id, { cursor: start, rangeEnd: end, nextChunk: 0, updatedAt: now });
      return { rangeStart: start, rangeEnd: end, nextChunk: 0 };
    }
    await ctx.db.insert("clashFoldState", { cursor: start, rangeEnd: end, nextChunk: 0, updatedAt: now });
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
      updatedAt: Date.now(),
    });
    return { finished: true };
  },
});

export const foldPending = internalAction({
  args: {},
  returns: v.object({ battles: v.number(), chunks: v.number(), finished: v.boolean() }),
  handler: async (ctx): Promise<{ battles: number; chunks: number; finished: boolean }> => {
    let totalBattles = 0;
    let totalChunks = 0;
    const startedAt = Date.now();

    for (;;) {
      const range: { rangeStart: number; rangeEnd: number; nextChunk: number } =
        await ctx.runMutation(internal.clash.fold.beginFold, {});
      const foldPayloads: string[] = [];
      let cursor: string | null = null;
      for (;;) {
        const page: { folds: string[]; rows: number; isDone: boolean; continueCursor: string } =
          await ctx.runQuery(internal.clash.fold.foldPage, {
            rangeStart: range.rangeStart,
            rangeEnd: range.rangeEnd,
            cursor,
          });
        foldPayloads.push(...page.folds);
        if (page.isDone) break;
        cursor = page.continueCursor;
      }

      const chunks = Math.ceil(foldPayloads.length / CHUNK_ENTRIES);
      for (let index = range.nextChunk; index < chunks; index += 1) {
        const applied: { applied: boolean } = await ctx.runMutation(internal.clash.fold.applyFoldChunk, {
          rangeEnd: range.rangeEnd,
          index,
          folds: foldPayloads.slice(index * CHUNK_ENTRIES, (index + 1) * CHUNK_ENTRIES),
        });
        if (!applied.applied) {
          return { battles: totalBattles, chunks: totalChunks, finished: false };
        }
      }

      const done: { finished: boolean } = await ctx.runMutation(internal.clash.fold.finishFold, {
        rangeEnd: range.rangeEnd,
        chunks,
      });
      if (!done.finished) {
        return { battles: totalBattles, chunks: totalChunks, finished: false };
      }

      totalBattles += foldPayloads.length;
      totalChunks += chunks;

      const hasBacklog = Date.now() - range.rangeEnd > 2 * 60 * 60 * 1_000;
      if (!hasBacklog || Date.now() - startedAt >= 4 * 60 * 1_000) {
        break;
      }
    }

    return { battles: totalBattles, chunks: totalChunks, finished: true };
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
