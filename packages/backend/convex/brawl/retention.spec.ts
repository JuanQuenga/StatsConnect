import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.modules";
import { RETENTION_BATCH_ROWS, drainRetention } from "./pipelinePolicy";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1);

afterEach(() => {
  vi.useRealTimers();
});

describe("retainPipelineData", () => {
  test("oversized cache payloads no longer block every other category", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    const stale = NOW - 400 * DAY;
    // ~110 KB per row, as in production: 40 of them in one read is what used
    // to push the single shared transaction past the 16 MiB read limit.
    const payload = "x".repeat(110_000);
    const runId = await t.run(async (ctx) => {
      for (let index = 0; index < 40; index += 1) {
        await ctx.db.insert("brawlPlayerCache", { tag: `#C${index}`, profileJson: payload, updatedAt: stale });
      }
      await ctx.db.insert("brawlPlayerCache", { tag: "#FRESH", profileJson: payload, updatedAt: NOW });
      for (let index = 0; index < 1_200; index += 1) {
        await ctx.db.insert("brawlSeenBattles", {
          dedupeKey: `old-${index}`,
          mapId: 1,
          mode: "gemGrab",
          trophyBucket: "1000+",
          brawlerIds: [1, 2],
          battleTime: "20250101T000000.000Z",
          ingestedAt: stale,
        });
      }
      await ctx.db.insert("brawlSeenBattles", {
        dedupeKey: "fresh",
        mapId: 1,
        mode: "gemGrab",
        trophyBucket: "1000+",
        brawlerIds: [1, 2],
        battleTime: "20261201T000000.000Z",
        ingestedAt: NOW,
      });
      return await ctx.db.insert("brawlPipelineRuns", { job: "prune", startedAt: NOW, ok: false, state: "running" });
    });

    const first = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "playerCache" });
    expect(first).toEqual({ status: "deleted", deleted: RETENTION_BATCH_ROWS.playerCache, more: true });

    const result = await drainRetention(async (category) => {
      const batch = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category });
      return { deleted: batch.deleted, more: batch.more };
    });
    expect(result.drained).toBe(true);
    expect(result.deleted).toBe(40 - RETENTION_BATCH_ROWS.playerCache + 1_200);

    const left = await t.run(async (ctx) => ({
      cache: (await ctx.db.query("brawlPlayerCache").collect()).map((row) => row.tag),
      battles: (await ctx.db.query("brawlSeenBattles").collect()).map((row) => row.dedupeKey),
    }));
    expect(left).toEqual({ cache: ["#FRESH"], battles: ["fresh"] });
  });

  test("a finished run deletes nothing", async () => {
    const t = convexTest(schema, modules);
    const runId = await t.run((ctx) =>
      ctx.db.insert("brawlPipelineRuns", { job: "prune", startedAt: 1, finishedAt: 2, ok: true, state: "succeeded" }),
    );
    const result = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "battles" });
    expect(result).toEqual({ status: "run_inactive", deleted: 0, more: false });
  });
});
