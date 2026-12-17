import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.modules";
import { dayKey, type DeckObservation } from "./lib/battles";

const CARDS = [26000000, 26000001, 26000002, 26000003, 26000004, 26000005, 26000006, 26000007];
const OPPONENT = [26000010, 26000011, 26000012, 26000013, 26000014, 26000015, 26000016, 26000017];
const MINUTE = 60_000;
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);

function side(fingerprint: string, battleTime: number, cardIds: number[], won: boolean): DeckObservation {
  return {
    fingerprint,
    battleTime,
    mode: "ladder",
    gameMode: "Ladder",
    deckHash: cardIds.join("-"),
    cardIds,
    evolutionIds: [],
    towerCardId: 159000000,
    won,
    crowns: won ? 2 : 1,
    opponentCrowns: won ? 1 : 2,
    trophies: 9_000,
    arenaId: 54000020,
    arenaName: "Legendary Arena",
  };
}

function battle(fingerprint: string, battleTime: number) {
  return [side(fingerprint, battleTime, CARDS, true), side(fingerprint, battleTime, OPPONENT, false)];
}

async function collectAggregates(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const [decks, cards, towers, matchups] = await Promise.all([
      ctx.db.query("deckStats").collect(),
      ctx.db.query("cardStats").collect(),
      ctx.db.query("towerStats").collect(),
      ctx.db.query("matchupStats").collect(),
    ]);
    const clean = <T extends Record<string, unknown>>(rows: T[]) =>
      rows
        .map(({ _id: _, _creationTime: __, ...rest }) => rest)
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
      decks: clean(decks),
      cards: clean(cards),
      towers: clean(towers),
      matchups: clean(matchups),
    };
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("clash deferred folding", () => {
  test("commitCrawlBatch + foldPending matches synchronous ingestBattles across all aggregates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    const reference = convexTest(schema, modules);

    const targetId = await t.run((ctx) =>
      ctx.db.insert("clashCrawlTargets", {
        tag: "2PP",
        source: "ladder",
        priority: 1,
        nextDueAt: NOW,
        consecutiveFailures: 0,
        disabled: false,
      })
    );

    const observations = [
      ...battle("b1", NOW - 3 * MINUTE),
      ...battle("b2", NOW - 2 * MINUTE),
    ];

    await t.mutation(internal.clash.meta.commitCrawlBatch, {
      entries: [{ targetId, failed: false, revisitSeconds: 60, newestBattleTime: NOW - 2 * MINUTE, observations }],
      playerActivityBatches: [],
    });
    // Crawl commits leave aggregates untouched until the scheduled fold runs.
    expect((await collectAggregates(t)).decks).toEqual([]);

    await reference.mutation(internal.clash.meta.ingestBattles, {
      observations,
      revisitSeconds: 60,
    });

    vi.setSystemTime(NOW + 2 * MINUTE);
    const folded = await t.action(internal.clash.fold.foldPending, {});
    expect(folded).toMatchObject({ battles: 2, finished: true });
    expect(await collectAggregates(t)).toEqual(await collectAggregates(reference));
  });

  test("materializeMetaSnapshot serves cached card, deck, and tower reports and cardDetail skips live fallback on summarized 0-use days", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    const day = dayKey(NOW);

    await t.mutation(internal.clash.meta.ingestBattles, {
      observations: battle("m1", NOW - 2 * MINUTE),
      revisitSeconds: 60,
    });
    for (const kind of ["cardReport", "deckReport", "towerReport"] as const) {
      await t.mutation(internal.clash.fold.materializeMetaSnapshot, { kind, mode: "ladder", windowDays: 7 });
    }
    // Materializing card summaries creates cardSummaryRuns markers across the day.
    await t.mutation(internal.clash.summaries.materializeCardDay, { mode: "ladder", day, now: NOW });

    const snapshots = await t.run((ctx) => ctx.db.query("clashMetaSnapshots").collect());
    expect(snapshots.map((row) => row.key).sort()).toEqual([
      "cardReport:ladder:7",
      "deckReport:ladder:7",
      "towerReport:ladder:7",
    ]);

    const cardReport = await t.query(api.clash.analytics.cardReport, { mode: "ladder", windowDays: 7 });
    expect(cardReport.recentDecks).toBe(2);

    // An unused card on a single summarized day should read cleanly as 0 uses.
    await t.run(async (ctx) => {
      for (let offset = 1; offset < 7; offset += 1) {
        await ctx.db.insert("cardSummaryRuns", {
          mode: "ladder",
          day: dayKey(NOW - offset * DAY_MS),
          computedAt: NOW,
          policyVersion: 2,
        });
      }
      // Remove direct raw cardStats on day to prove cardDetail relies on markers/summaries, not cardDetailLive.
      for (const row of await ctx.db.query("cardStats").collect()) {
        await ctx.db.delete(row._id);
      }
    });

    const unusedCardDetail = await t.query(api.clash.analytics.cardDetail, {
      cardId: 26000099,
      mode: "ladder",
      windowDays: 7,
    });
    expect(unusedCardDetail.trend).toHaveLength(7);
    expect(unusedCardDetail.trend.every((point: { uses: number }) => point.uses === 0)).toBe(true);
  });

  test("beginFold recovers cleanly from a wedged legacy v1 open range", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = convexTest(schema, modules);

    // Seed a legacy wedged v1 clashFoldState from 10 days ago (no version field).
    vi.setSystemTime(NOW - 10 * DAY_MS);
    await t.run((ctx) =>
      ctx.db.insert("clashFoldState", {
        cursor: NOW - 10 * DAY_MS,
        rangeEnd: NOW - 10 * DAY_MS + 6 * 3_600_000,
        nextChunk: 12,
        updatedAt: NOW - 10 * DAY_MS,
      }),
    );

    // Insert a recent battle 1 day ago (inside the 7-day recovery lookback).
    vi.setSystemTime(NOW - DAY_MS);
    const targetId = await t.run((ctx) =>
      ctx.db.insert("clashCrawlTargets", {
        tag: "2PP",
        source: "ladder",
        priority: 1,
        nextDueAt: NOW,
        consecutiveFailures: 0,
        disabled: false,
      }),
    );
    await t.mutation(internal.clash.meta.commitCrawlBatch, {
      entries: [{
        targetId,
        failed: false,
        revisitSeconds: 60,
        newestBattleTime: NOW - DAY_MS,
        observations: battle("recovered-1", NOW - DAY_MS),
      }],
      playerActivityBatches: [],
    });

    vi.setSystemTime(NOW);
    const result = await t.action(internal.clash.foldNode.foldPending, {});
    expect(result).toMatchObject({ battles: 1, finished: true });

    const state = await t.run((ctx) => ctx.db.query("clashFoldState").first());
    expect(state?.version).toBe(2);
    expect(state?.rangeEnd).toBeUndefined();
    expect(state?.cursor).toBeGreaterThanOrEqual(NOW - 2 * MINUTE);

    const aggs = await collectAggregates(t);
    expect(aggs.decks).toHaveLength(2);
  });
});
