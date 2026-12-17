"use node";

import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { backgroundCronEnabled } from "../cronPolicy";
import { FOLD_CHUNK_ENTRIES, decodeFoldInput, foldBattle, foldEntries, newFoldMaps } from "./foldPolicy";
import { BRAWL_SNAPSHOT_KEYS } from "./stats";

declare const process: { env: Record<string, string | undefined> };

const BACKLOG_CONTINUATION_GAP_MS = 2 * 60 * 60 * 1_000;
const MAX_FOLD_RUN_MS = 4 * 60 * 1_000;

/**
 * Folds every Brawl battle ingested since the last run into the meta aggregates. See
 * brawl/rollup.ts for the exactly-once protocol. This lives in the Node runtime (512 MB)
 * because a once-a-day fold holds a full day of battles in memory, which can pass the
 * default runtime's 64 MB.
 */
export const foldPending = internalAction({
  args: {},
  returns: v.object({ battles: v.number(), entries: v.number(), chunks: v.number(), finished: v.boolean() }),
  handler: async (ctx): Promise<{ battles: number; entries: number; chunks: number; finished: boolean }> => {
    if (!backgroundCronEnabled(process.env)) return { battles: 0, entries: 0, chunks: 0, finished: false };
    const startedAt = Date.now();
    let totalBattles = 0;
    let totalEntries = 0;
    let totalChunks = 0;

    for (;;) {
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
        if (!result.applied) {
          return {
            battles: totalBattles + battles,
            entries: totalEntries + entries.length,
            chunks: totalChunks + chunks,
            finished: false,
          };
        }
      }
      const done: { finished: boolean } = await ctx.runMutation(internal.brawl.rollup.finishFold, {
        rangeEnd: range.rangeEnd,
        chunks,
      });
      if (!done.finished) {
        return {
          battles: totalBattles + battles,
          entries: totalEntries + entries.length,
          chunks: totalChunks + chunks,
          finished: false,
        };
      }

      totalBattles += battles;
      totalEntries += entries.length;
      totalChunks += chunks;

      const hasBacklog = Date.now() - range.rangeEnd > BACKLOG_CONTINUATION_GAP_MS;
      if (!hasBacklog) break;
      if (Date.now() - startedAt >= MAX_FOLD_RUN_MS) {
        await ctx.scheduler.runAfter(0, internal.brawl.rollupNode.foldPending, {});
        break;
      }
    }

    if (totalBattles > 0) {
      for (const key of BRAWL_SNAPSHOT_KEYS) {
        await ctx.runMutation(internal.brawl.stats.materializeSnapshot, { key });
      }
    }
    return { battles: totalBattles, entries: totalEntries, chunks: totalChunks, finished: true };
  },
});
