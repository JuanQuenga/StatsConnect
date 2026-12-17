import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.modules";
import { dayKey } from "./lib/battles";
import { PRUNE_PHASES } from "./meta";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1);
const CARDS = [26000000, 26000001, 26000002, 26000003, 26000004, 26000005, 26000006, 26000007];

afterEach(() => {
  vi.useRealTimers();
});

describe("pruneBatch", () => {
  test("large cached payloads cannot stop the other tables from pruning", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    for (const [fingerprint, ageDays] of [["battle-93d", 93], ["battle-91d", 91]] as const) {
      vi.setSystemTime(NOW - ageDays * DAY);
      await t.run(async (ctx) => {
        await ctx.db.insert("clashPlayerBattles", {
          tag: "P",
          fingerprint,
          battleTime: NOW - ageDays * DAY,
          result: "win",
          retentionAt: NOW - ageDays * DAY + 120 * DAY,
        });
      });
    }
    vi.setSystemTime(NOW - 10 * DAY);
    await t.run(async (ctx) => {
      await ctx.db.insert("clashSeenBattles", { fingerprint: "old", battleTime: NOW - 10 * DAY });
    });
    vi.setSystemTime(NOW);
    const oldDay = dayKey(NOW - 60 * DAY);
    const today = dayKey(NOW);
    // ~85 KB per row, as in production: 256 of them in the same transaction
    // as every other table is what made retention fail on every run.
    const payload = "x".repeat(85_000);
    await t.run(async (ctx) => {
      for (let index = 0; index < 20; index += 1) {
        await ctx.db.insert("apiCache", {
          key: `player:${index}`,
          kind: "player",
          payload,
          fetchedAt: NOW - 2 * DAY,
          expiresAt: NOW - DAY,
          sourceVersion: "test",
        });
      }
      await ctx.db.insert("apiCache", {
        key: "player:fresh",
        kind: "player",
        payload,
        fetchedAt: NOW,
        expiresAt: NOW + DAY,
        sourceVersion: "test",
      });
      // Matchup readers look back seven days, so a 20-day-old row is expired.
      await ctx.db.insert("matchupStats", {
        day: dayKey(NOW - 20 * DAY),
        mode: "ladder",
        deckHash: "twenty-days",
        oppDeckHash: "opp",
        cardIds: CARDS,
        oppCardIds: CARDS,
        uses: 1,
        wins: 0,
      });
      await ctx.db.insert("deckStats", {
        day: dayKey(NOW - 20 * DAY),
        mode: "ladder",
        deckHash: "twenty-days",
        cardIds: CARDS,
        evolutionIds: [],
        uses: 1,
        wins: 0,
        crowns: 0,
      });
      for (const [tag, ageDays] of [["STALE", 31], ["RECENT", 29]] as const) {
        await ctx.db.insert("clashPlayerDirectory", {
          tag,
          name: tag,
          nameLower: tag.toLowerCase(),
          sightings: 1,
          updatedAt: NOW - ageDays * DAY,
        });
      }
      for (const [day, count] of [[oldDay, 1_100], [today, 3]] as const) {
        for (let index = 0; index < count; index += 1) {
          await ctx.db.insert("matchupStats", {
            day,
            mode: "ladder",
            deckHash: `deck-${index}`,
            oppDeckHash: "opp",
            cardIds: CARDS,
            oppCardIds: CARDS,
            uses: 1,
            wins: 0,
          });
        }
      }
      await ctx.db.insert("clashSeenBattles", { fingerprint: "new", battleTime: NOW });
    });

    const payloads = await t.mutation(internal.clash.meta.pruneBatch, { phase: "payloads" });
    expect(payloads).toEqual({ deleted: 12, more: true });

    let deleted = payloads.deleted;
    let pending = [...PRUNE_PHASES];
    for (let pass = 0; pass < 10 && pending.length > 0; pass += 1) {
      const next: typeof pending = [];
      for (const phase of pending) {
        const result = await t.mutation(internal.clash.meta.pruneBatch, { phase });
        deleted += result.deleted;
        if (result.more) next.push(phase);
      }
      pending = next;
    }
    expect(pending).toEqual([]);
    expect(deleted).toBe(20 + 1_100 + 1 + 3);

    const left = await t.run(async (ctx) => ({
      cache: (await ctx.db.query("apiCache").collect()).map((row) => row.key),
      matchups: (await ctx.db.query("matchupStats").collect()).length,
      seen: (await ctx.db.query("clashSeenBattles").collect()).map((row) => row.fingerprint),
      decks: (await ctx.db.query("deckStats").collect()).map((row) => row.deckHash),
      directory: (await ctx.db.query("clashPlayerDirectory").collect()).map((row) => row.tag),
      activity: (await ctx.db.query("clashPlayerBattles").collect()).map((row) => row.fingerprint),
    }));
    expect(left).toEqual({
      cache: ["player:fresh"],
      matchups: 3,
      seen: ["new"],
      decks: ["twenty-days"],
      directory: ["RECENT"],
      activity: ["battle-91d"],
    });
  });

  test("ledger prune bounds by min(seenCutoff, foldCursor) and stops cleanly when fold is behind", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);

    // Folded row: older than both seenCutoff and foldCursor -> deleted.
    vi.setSystemTime(NOW - 10 * DAY);
    await t.run((ctx) => ctx.db.insert("clashSeenBattles", { fingerprint: "folded-old", battleTime: NOW - 10 * DAY }));

    // Unfolded row: older than seenCutoff (3d) but newer than foldCursor (8d) -> preserved.
    vi.setSystemTime(NOW - 5 * DAY);
    await t.run((ctx) => ctx.db.insert("clashSeenBattles", { fingerprint: "unfolded-old", battleTime: NOW - 5 * DAY }));

    vi.setSystemTime(NOW);
    await t.run((ctx) =>
      ctx.db.insert("clashFoldState", {
        cursor: NOW - 8 * DAY,
        updatedAt: NOW - 8 * DAY,
      }),
    );

    const first = await t.mutation(internal.clash.meta.pruneBatch, { phase: "ledger" });
    expect(first).toEqual({ deleted: 1, more: false });

    // Second pass does not spin or delete the unfolded row.
    const second = await t.mutation(internal.clash.meta.pruneBatch, { phase: "ledger" });
    expect(second).toEqual({ deleted: 0, more: false });

    const remaining = await t.run((ctx) => ctx.db.query("clashSeenBattles").collect());
    expect(remaining.map((row) => row.fingerprint)).toEqual(["unfolded-old"]);
  });
});
