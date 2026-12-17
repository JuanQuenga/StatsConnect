"use node";

import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import {
  CLASH_FOLD_CHUNK_ENTRIES,
  accumulateObservations,
  clashFoldEntries,
  decodeClashFoldInput,
  newClashFoldDeltas,
} from "./foldPolicy";

const BACKLOG_CONTINUATION_GAP_MS = 2 * 60 * 60 * 1_000;
const MAX_FOLD_RUN_MS = 4 * 60 * 1_000;

/**
 * Folds every Clash battle ingested since the last run in Node memory (512 MB),
 * then applies deduplicated aggregate entries in small chunks of 300 rows so
 * every mutation stays far under Convex's 1-second execution and 4,096-query
 * limits and each aggregate row is written at most once per fold window.
 */
export const foldPending = internalAction({
  args: {},
  returns: v.object({ battles: v.number(), entries: v.number(), chunks: v.number(), finished: v.boolean() }),
  handler: async (ctx): Promise<{ battles: number; entries: number; chunks: number; finished: boolean }> => {
    let totalBattles = 0;
    let totalEntries = 0;
    let totalChunks = 0;
    const startedAt = Date.now();

    for (;;) {
      const range: { rangeStart: number; rangeEnd: number; nextChunk: number } =
        await ctx.runMutation(internal.clash.fold.beginFold, {});

      const deltas = newClashFoldDeltas();
      let battles = 0;
      let cursor: string | null = null;
      for (;;) {
        const page: { folds: string[]; rows: number; isDone: boolean; continueCursor: string } =
          await ctx.runQuery(internal.clash.fold.foldPage, {
            rangeStart: range.rangeStart,
            rangeEnd: range.rangeEnd,
            cursor,
          });
        for (const payload of page.folds) {
          const observations = decodeClashFoldInput(payload);
          if (observations.length === 0) continue;
          accumulateObservations(deltas, observations);
          battles += 1;
        }
        if (page.isDone) break;
        cursor = page.continueCursor;
      }

      const entries = clashFoldEntries(deltas);
      const chunks = Math.ceil(entries.length / CLASH_FOLD_CHUNK_ENTRIES);
      for (let index = range.nextChunk; index < chunks; index += 1) {
        const applied: { applied: boolean } = await ctx.runMutation(
          internal.clash.fold.applyFoldEntriesChunk,
          {
            rangeEnd: range.rangeEnd,
            index,
            entries: entries.slice(
              index * CLASH_FOLD_CHUNK_ENTRIES,
              (index + 1) * CLASH_FOLD_CHUNK_ENTRIES,
            ),
          },
        );
        if (!applied.applied) {
          return {
            battles: totalBattles + battles,
            entries: totalEntries + entries.length,
            chunks: totalChunks + chunks,
            finished: false,
          };
        }
      }

      const done: { finished: boolean } = await ctx.runMutation(internal.clash.fold.finishFold, {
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
        await ctx.scheduler.runAfter(0, internal.clash.foldNode.foldPending, {});
        break;
      }
    }

    return { battles: totalBattles, entries: totalEntries, chunks: totalChunks, finished: true };
  },
});
