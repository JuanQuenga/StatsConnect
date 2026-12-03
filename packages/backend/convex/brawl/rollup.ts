import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { backgroundCronEnabled } from "../cronPolicy";
import {
  decodeFoldInput,
  entriesToMaps,
  foldBattle,
  foldEntries,
  newFoldMaps,
  type FoldEntry,
} from "./foldPolicy";
import { applyFoldMaps } from "./foldStore";

declare const process: { env: Record<string, string | undefined> };

/**
 * Deferred battle folding.
 *
 * Ingest writes one ledger row per new battle and nothing else. This rollup
 * folds every battle ingested since the last run in memory and applies the
 * result in chunks. Updating the aggregate tables battle by battle cost about
 * 36 row reads and writes per 3v3 battle and was most of the deployment's
 * database I/O; folding first means a row touched by many battles in the same
 * run is read and written once.
 *
 * Exactly-once: `beginFold` fixes the range [cursor, rangeEnd] in the state
 * row before anything is applied. The fold of a fixed range is deterministic,
 * so an interrupted run that restarts recomputes the same chunks, and
 * `applyFoldChunk` only applies chunk N when the state row says N is next,
 * advancing it in the same transaction.
 */

/** Ledger rows read per page. Rows are ~0.8 KB, so a page is about 1.5 MB. */
const FOLD_PAGE_ROWS = 2_000;
/** Aggregate rows read and written per apply transaction. */
export const FOLD_CHUNK_ENTRIES = 1_000;
/** Rows newer than this are left for the next run so in-flight ingests settle. */
const FOLD_SETTLE_MS = 60_000;
/**
 * First run only: how far back to look for rows that carry a fold input.
 * Covers the time between deploying deferred folding and the first run.
 */
const FOLD_FIRST_RUN_LOOKBACK_MS = 24 * 60 * 60 * 1_000;

const foldEntry = v.object({
  table: v.union(
    v.literal("brawler"),
    v.literal("dailyBrawler"),
    v.literal("team"),
    v.literal("matchup"),
    v.literal("dailyMatchup"),
  ),
  key: v.string(),
  picks: v.number(),
  wins: v.number(),
  losses: v.number(),
  starPlayer: v.number(),
  firstBattleAt: v.optional(v.number()),
  lastBattleAt: v.optional(v.number()),
  brawlerIds: v.optional(v.array(v.number())),
});

const foldRange = v.object({
  rangeStart: v.number(),
  rangeEnd: v.number(),
  nextChunk: v.number(),
});

/** Opens a fold range, or returns the one an interrupted run left open. */
export const beginFold = internalMutation({
  args: {},
  returns: foldRange,
  handler: async (ctx) => {
    const now = Date.now();
    const state = await ctx.db.query("brawlFoldState").first();
    if (state?.rangeEnd !== undefined) {
      return { rangeStart: state.cursor, rangeEnd: state.rangeEnd, nextChunk: state.nextChunk ?? 0 };
    }
    const rangeEnd = now - FOLD_SETTLE_MS;
    if (state) {
      const end = Math.max(rangeEnd, state.cursor);
      await ctx.db.patch(state._id, { rangeEnd: end, nextChunk: 0, updatedAt: now });
      return { rangeStart: state.cursor, rangeEnd: end, nextChunk: 0 };
    }
    const cursor = now - FOLD_FIRST_RUN_LOOKBACK_MS;
    await ctx.db.insert("brawlFoldState", { cursor, rangeEnd, nextChunk: 0, updatedAt: now });
    return { rangeStart: cursor, rangeEnd, nextChunk: 0 };
  },
});

/** One page of fold inputs for ledger rows created in (rangeStart, rangeEnd]. */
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
      .query("brawlSeenBattles")
      .withIndex("by_creation_time", (q) =>
        q.gt("_creationTime", args.rangeStart).lte("_creationTime", args.rangeEnd),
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

/** Applies chunk `index` of the open range if, and only if, it is the next one. */
export const applyFoldChunk = internalMutation({
  args: { rangeEnd: v.number(), index: v.number(), entries: v.array(foldEntry) },
  returns: v.object({ applied: v.boolean() }),
  handler: async (ctx, args) => {
    const state = await ctx.db.query("brawlFoldState").first();
    if (!state || state.rangeEnd !== args.rangeEnd || (state.nextChunk ?? 0) !== args.index) {
      return { applied: false };
    }
    await applyFoldMaps(ctx, entriesToMaps(args.entries as FoldEntry[]));
    await ctx.db.patch(state._id, { nextChunk: args.index + 1, updatedAt: Date.now() });
    return { applied: true };
  },
});

/** Closes the open range once every chunk is applied and advances the cursor. */
export const finishFold = internalMutation({
  args: { rangeEnd: v.number(), chunks: v.number() },
  returns: v.object({ finished: v.boolean() }),
  handler: async (ctx, args) => {
    const state = await ctx.db.query("brawlFoldState").first();
    if (!state || state.rangeEnd !== args.rangeEnd || (state.nextChunk ?? 0) !== args.chunks) {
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
  returns: v.object({ battles: v.number(), entries: v.number(), chunks: v.number(), finished: v.boolean() }),
  handler: async (ctx): Promise<{ battles: number; entries: number; chunks: number; finished: boolean }> => {
    if (!backgroundCronEnabled(process.env)) return { battles: 0, entries: 0, chunks: 0, finished: false };
    const range: { rangeStart: number; rangeEnd: number; nextChunk: number } = await ctx.runMutation(
      internal.brawl.rollup.beginFold,
      {},
    );

    const maps = newFoldMaps();
    let battles = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: { folds: string[]; rows: number; isDone: boolean; continueCursor: string } =
        await ctx.runQuery(internal.brawl.rollup.foldPage, {
          rangeStart: range.rangeStart,
          rangeEnd: range.rangeEnd,
          cursor,
        });
      for (const text of page.folds) {
        const input = decodeFoldInput(text);
        if (!input) continue;
        foldBattle(maps, input);
        battles += 1;
      }
      if (page.isDone) break;
      cursor = page.continueCursor;
    }

    const entries = foldEntries(maps);
    const chunks = Math.ceil(entries.length / FOLD_CHUNK_ENTRIES);
    for (let index = range.nextChunk; index < chunks; index += 1) {
      const result: { applied: boolean } = await ctx.runMutation(internal.brawl.rollup.applyFoldChunk, {
        rangeEnd: range.rangeEnd,
        index,
        entries: entries.slice(index * FOLD_CHUNK_ENTRIES, (index + 1) * FOLD_CHUNK_ENTRIES),
      });
      // Another run owns this range (overlapping cron ticks); let it finish.
      if (!result.applied) return { battles, entries: entries.length, chunks, finished: false };
    }
    const done: { finished: boolean } = await ctx.runMutation(internal.brawl.rollup.finishFold, {
      rangeEnd: range.rangeEnd,
      chunks,
    });
    return { battles, entries: entries.length, chunks, finished: done.finished };
  },
});
