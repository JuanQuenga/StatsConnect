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
    vi.setSystemTime(stale);
    await t.run(async (ctx) => {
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
    });
    vi.setSystemTime(NOW);
    const runId = await t.run(async (ctx) => {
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

  test("each table keeps only the window its readers use", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    // Ledger and matchup rows expire by creation time, so create them then.
    const at = async (ageDays: number, insert: (ctx: Parameters<Parameters<typeof t.run>[0]>[0]) => Promise<unknown>) => {
      vi.setSystemTime(NOW - ageDays * DAY);
      await t.run(async (ctx) => {
        await insert(ctx);
      });
      vi.setSystemTime(NOW);
    };
    const seenRow = (dedupeKey: string, ageDays: number) =>
      at(ageDays, (ctx) =>
        ctx.db.insert("brawlSeenBattles", {
          dedupeKey,
          mapId: 1,
          mode: "gemGrab",
          trophyBucket: "1000+",
          brawlerIds: [1, 2],
          battleTime: "20261101T000000.000Z",
          ingestedAt: NOW - ageDays * DAY,
        }));
    const matchupRow = (day: number, ageDays: number) =>
      at(ageDays, (ctx) =>
        ctx.db.insert("dailyBrawlerMatchups", {
          day,
          mapId: 1,
          trophyBucket: "1000+",
          brawlerId: 1,
          opponentBrawlerId: 2,
          wins: 1,
          losses: 0,
          picks: 1,
          firstBattleAt: NOW - ageDays * DAY,
          lastBattleAt: NOW - ageDays * DAY,
        }));
    // Oldest first: creation times only move forward.
    await matchupRow(31, 31);
    await matchupRow(29, 29);
    await seenRow("ledger-8d", 8);
    await seenRow("ledger-6d", 6);
    const runId = await t.run(async (ctx) => {
      const directory = (tag: string, ageDays: number) =>
        ctx.db.insert("brawlPlayerDirectory", {
          tag,
          name: tag,
          nameLower: tag.toLowerCase(),
          sightings: 1,
          updatedAt: NOW - ageDays * DAY,
        });
      await directory("STALE", 31);
      await directory("RECENT", 29);
      return await ctx.db.insert("brawlPipelineRuns", { job: "prune", startedAt: NOW, ok: false, state: "running" });
    });

    await drainRetention(async (category) => {
      const batch = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category });
      return { deleted: batch.deleted, more: batch.more };
    });

    const left = await t.run(async (ctx) => ({
      ledger: (await ctx.db.query("brawlSeenBattles").collect()).map((row) => row.dedupeKey),
      matchups: (await ctx.db.query("dailyBrawlerMatchups").collect()).map((row) => row.day),
      directory: (await ctx.db.query("brawlPlayerDirectory").collect()).map((row) => row.tag),
    }));
    expect(left).toEqual({ ledger: ["ledger-6d"], matchups: [29], directory: ["RECENT"] });
  });

  test("legacy roster rows drain completely", async () => {
    const t = convexTest(schema, modules);
    const runId = await t.run(async (ctx) => {
      for (let index = 0; index < RETENTION_BATCH_ROWS.rosters + 5; index += 1) {
        await ctx.db.insert("playerSnapshotRosters", {
          tag: `P${index}`,
          day: 20261201,
          recordedAt: NOW,
          fingerprint: "f",
          brawlers: [],
        });
      }
      return await ctx.db.insert("brawlPipelineRuns", { job: "prune", startedAt: NOW, ok: false, state: "running" });
    });
    const first = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "rosters" });
    expect(first).toEqual({ status: "deleted", deleted: RETENTION_BATCH_ROWS.rosters, more: true });
    const second = await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "rosters" });
    expect(second).toEqual({ status: "deleted", deleted: 5, more: false });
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
