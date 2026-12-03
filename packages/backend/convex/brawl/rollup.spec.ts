import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.modules";
import { decodeFoldInput, foldBattle, foldEntries, newFoldMaps } from "./foldPolicy";
import { applyFoldMaps } from "./foldStore";
import { FOLD_CHUNK_ENTRIES } from "./foldPolicy";

const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const MINUTE = 60_000;
const AGGREGATES = [
  "mapBrawlerStats",
  "dailyMapBrawlerStats",
  "mapTeamStats",
  "mapBrawlerMatchups",
  "dailyBrawlerMatchups",
] as const;

afterEach(() => {
  vi.useRealTimers();
});

// Brawl Stars tags only use these characters; anything else is rejected at ingest.
const TAG_ALPHABET = "0289PYLQGRJCUV";
const FOCUS = "#PPP0";

function player(tag: string, brawlerId: number, trophies = 1_200) {
  return { tag, name: `Player ${tag}`, brawler: { id: brawlerId, name: `B${brawlerId}`, power: 11, trophies } };
}

/** A 3v3 battle as the upstream battle log returns it, from the focus player's log. */
function battle(second: number, mapId: number, left: number[], right: number[], result = "victory") {
  const time = new Date(NOW - 3_600_000 + second * 1_000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, ".000Z");
  return {
    battleTime: time,
    event: { id: mapId, mode: "gemGrab", map: "Hard Rock Mine" },
    battle: {
      mode: "gemGrab",
      type: "ranked",
      result,
      starPlayer: { tag: FOCUS, brawler: { id: left[0] } },
      teams: [
        left.map((id, index) => player(`#PPP${TAG_ALPHABET[index]}`, id)),
        // Different opponents every battle, as in a real log.
        right.map((id, index) => player(`#QQ${TAG_ALPHABET[index]}${TAG_ALPHABET[second % 14]}${TAG_ALPHABET[Math.floor(second / 14) % 14]}`, id, 700)),
      ],
    },
  };
}

type Tables = Record<(typeof AGGREGATES)[number], string[]>;

async function aggregates(t: ReturnType<typeof convexTest>): Promise<Tables> {
  return await t.run(async (ctx) => {
    const out = {} as Tables;
    for (const table of AGGREGATES) {
      const rows = await ctx.db.query(table).collect();
      out[table] = rows
        .map(({ _id, _creationTime, ...rest }) => JSON.stringify(rest, Object.keys(rest).sort()))
        .sort();
    }
    return out;
  });
}

const BATTLES = [
  battle(1, 15000001, [16000001, 16000002, 16000003], [16000004, 16000005, 16000006]),
  battle(2, 15000001, [16000001, 16000002, 16000003], [16000004, 16000005, 16000006], "defeat"),
  battle(3, 15000001, [16000001, 16000007, 16000003], [16000004, 16000005, 16000008], "draw"),
  battle(4, 15000002, [16000001, 16000002, 16000003], [16000004, 16000005, 16000006]),
];

describe("deferred battle folding", () => {
  test("ingest records each battle once and leaves the aggregates to the rollup", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    const first = await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES, focusTag: FOCUS });
    expect(first).toEqual({ inserted: 4 });
    // The same log again is entirely deduplicated by the ledger.
    expect(await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES, focusTag: FOCUS })).toEqual({
      inserted: 0,
    });
    const state = await t.run(async (ctx) => ({
      ledger: await ctx.db.query("brawlSeenBattles").collect(),
      playerBattles: (await ctx.db.query("playerBattles").collect()).length,
    }));
    expect(state.ledger).toHaveLength(4);
    expect(state.ledger.every((row) => decodeFoldInput(row.fold) !== null)).toBe(true);
    expect(state.playerBattles).toBe(4);
    for (const rows of Object.values(await aggregates(t))) expect(rows).toEqual([]);
  });

  test("one rollup produces exactly what folding battle by battle produced", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES.slice(0, 2), focusTag: FOCUS });
    await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES.slice(2), focusTag: FOCUS });

    // Reference: the previous behaviour, one fold and flush per battle.
    const reference = convexTest(schema, modules);
    const ledger = await t.run((ctx) => ctx.db.query("brawlSeenBattles").collect());
    for (const row of ledger) {
      await reference.run(async (ctx) => {
        const maps = newFoldMaps();
        foldBattle(maps, decodeFoldInput(row.fold)!);
        await applyFoldMaps(ctx, maps);
      });
    }

    vi.setSystemTime(NOW + 2 * MINUTE);
    const run = await t.action(internal.brawl.rollupNode.foldPending, {});
    expect(run).toMatchObject({ battles: 4, finished: true });
    expect(run.entries).toBeGreaterThan(0);

    const folded = await aggregates(t);
    expect(folded).toEqual(await aggregates(reference));
    // Four battles on two maps share rows: brawler 16000001 was picked three
    // times on the first map in the 1000+ bracket and is stored as one row.
    const hero = await t.run((ctx) =>
      ctx.db
        .query("mapBrawlerStats")
        .withIndex("by_map_brawler_bucket", (q) =>
          q.eq("mapId", 15000001).eq("brawlerId", 16000001).eq("trophyBucket", "1000+"),
        )
        .collect(),
    );
    expect(hero).toHaveLength(1);
    expect(hero[0]).toMatchObject({ picks: 3, wins: 1, losses: 1, starPlayer: 3 });

    // A second run has nothing new and changes nothing.
    vi.setSystemTime(NOW + 10 * MINUTE);
    expect(await t.action(internal.brawl.rollupNode.foldPending, {})).toMatchObject({ battles: 0, entries: 0, finished: true });
    expect(await aggregates(t)).toEqual(folded);
  });

  test("an interrupted run resumes without applying any chunk twice", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES, focusTag: FOCUS });
    vi.setSystemTime(NOW + 2 * MINUTE);

    // Simulate a run that applied its first chunk and then died.
    const range = await t.mutation(internal.brawl.rollup.beginFold, {});
    const maps = newFoldMaps();
    for (const row of await t.run((ctx) => ctx.db.query("brawlSeenBattles").collect())) {
      foldBattle(maps, decodeFoldInput(row.fold)!);
    }
    const entries = foldEntries(maps);
    const half = entries.slice(0, FOLD_CHUNK_ENTRIES);
    expect(await t.mutation(internal.brawl.rollup.applyFoldChunk, { rangeEnd: range.rangeEnd, index: 0, entries: half }))
      .toEqual({ applied: true });
    // A replay of the same chunk, or a chunk for another range, is refused.
    expect(await t.mutation(internal.brawl.rollup.applyFoldChunk, { rangeEnd: range.rangeEnd, index: 0, entries: half }))
      .toEqual({ applied: false });
    expect(await t.mutation(internal.brawl.rollup.applyFoldChunk, { rangeEnd: range.rangeEnd + 1, index: 1, entries: half }))
      .toEqual({ applied: false });

    // Battles that arrive while the range is open belong to the next run.
    vi.setSystemTime(NOW + 5 * MINUTE);
    await t.mutation(internal.brawl.ingest.ingestBattleLogItems, {
      items: [battle(900, 15000003, [16000001, 16000002, 16000003], [16000004, 16000005, 16000006])],
      focusTag: FOCUS,
    });

    vi.setSystemTime(NOW + 6 * MINUTE);
    const resumed = await t.action(internal.brawl.rollupNode.foldPending, {});
    expect(resumed).toMatchObject({ battles: 4, finished: true });

    const reference = convexTest(schema, modules);
    await reference.run(async (ctx) => {
      await applyFoldMaps(ctx, maps);
    });
    expect(await aggregates(t)).toEqual(await aggregates(reference));

    vi.setSystemTime(NOW + 9 * MINUTE);
    expect(await t.action(internal.brawl.rollupNode.foldPending, {})).toMatchObject({ battles: 1, finished: true });
    const late = await t.run((ctx) =>
      ctx.db.query("mapBrawlerStats").withIndex("by_map_bucket", (q) => q.eq("mapId", 15000003)).collect(),
    );
    expect(late.length).toBeGreaterThan(0);
  });

  test("retention keeps ledger rows the rollup has not folded yet", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const t = convexTest(schema, modules);
    await t.mutation(internal.brawl.ingest.ingestBattleLogItems, { items: BATTLES, focusTag: FOCUS });
    // The fold has consumed nothing since before these rows were written.
    await t.run((ctx) => ctx.db.insert("brawlFoldState", { cursor: NOW - MINUTE, updatedAt: NOW }));
    vi.setSystemTime(NOW + 30 * 86_400_000);
    const runId = await t.run((ctx) =>
      ctx.db.insert("brawlPipelineRuns", { job: "prune", startedAt: Date.now(), ok: false, state: "running" }),
    );
    expect(await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "battles" })).toMatchObject({
      deleted: 0,
    });
    await t.action(internal.brawl.rollupNode.foldPending, {});
    expect(await t.mutation(internal.brawl.pipeline.retainPipelineData, { runId, category: "battles" })).toMatchObject({
      deleted: 4,
    });
  });
});
