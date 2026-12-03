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
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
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
      await ctx.db.insert("clashSeenBattles", { fingerprint: "old", battleTime: NOW - 10 * DAY });
      await ctx.db.insert("clashSeenBattles", { fingerprint: "new", battleTime: NOW });
    });

    const payloads = await t.mutation(internal.clash.meta.pruneBatch, { phase: "payloads" });
    expect(payloads).toEqual({ deleted: 8, more: true });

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
    expect(deleted).toBe(20 + 1_100 + 1);

    const left = await t.run(async (ctx) => ({
      cache: (await ctx.db.query("apiCache").collect()).map((row) => row.key),
      matchups: (await ctx.db.query("matchupStats").collect()).length,
      seen: (await ctx.db.query("clashSeenBattles").collect()).map((row) => row.fingerprint),
    }));
    expect(left).toEqual({ cache: ["player:fresh"], matchups: 3, seen: ["new"] });
  });
});
