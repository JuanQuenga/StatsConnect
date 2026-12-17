import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.modules";

const MINUTE = 60_000;
const START = Date.UTC(2026, 8, 1, 1, 0, 0);

function brawler(id: number, trophies: number) {
  return {
    id,
    name: `Brawler ${id}`,
    power: 11,
    rank: 30,
    trophies,
    highestTrophies: trophies,
    gadgets: [{ id: 1, name: "Gadget" }],
    starPowers: [],
    gears: [],
    hypercharges: [],
  };
}

function profile(trophies: number, brawlers?: ReturnType<typeof brawler>[]) {
  return {
    tag: "#2PP",
    name: "Player",
    trophies,
    highestTrophies: trophies,
    expLevel: 100,
    victory3v3: 10,
    soloVictories: 1,
    duoVictories: 1,
    brawlerCount: brawlers?.length ?? 0,
    power11Count: brawlers?.length ?? 0,
    ...(brawlers ? { brawlers } : {}),
  };
}

async function stored(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => ({
    snapshots: await ctx.db.query("playerSnapshots").collect(),
    rosters: await ctx.db.query("playerSnapshotRosters").collect(),
  }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("recordProfile", () => {
  test("keeps one scalar snapshot per day and stores no roster", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = convexTest(schema, modules);

    vi.setSystemTime(START);
    expect(
      await t.mutation(internal.brawl.players.recordProfile, profile(500, [brawler(16_000_000, 500)])),
    ).toEqual({ createdSnapshot: true });

    vi.setSystemTime(START + MINUTE);
    expect(
      await t.mutation(internal.brawl.players.recordProfile, profile(510, [brawler(16_000_000, 510)])),
    ).toEqual({ createdSnapshot: false });

    const state = await stored(t);
    expect(state.rosters).toEqual([]);
    expect(state.snapshots).toHaveLength(1);
    expect(state.snapshots[0].trophies).toBe(510);
    expect(state.snapshots[0].brawlerCount).toBe(1);
    expect(state.snapshots[0].brawlers).toBeUndefined();
    expect(state.snapshots[0].rosterFingerprint).toBeUndefined();
  });

  test("history returns the daily scalars without a roster", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = convexTest(schema, modules);
    vi.setSystemTime(START);
    await t.mutation(internal.brawl.players.recordProfile, profile(500, [brawler(16_000_000, 500)]));
    // A legacy row from before the change still has its roster row.
    await t.run(async (ctx) => {
      await ctx.db.insert("playerSnapshotRosters", {
        tag: "2PP",
        day: 20260901,
        recordedAt: START,
        fingerprint: "legacy",
        brawlers: [brawler(16_000_000, 500)],
      });
    });
    const history = await t.query(api.brawl.players.history, { tag: "#2PP" });
    expect(history).toHaveLength(1);
    expect(history[0].trophies).toBe(500);
    expect(history[0].brawlerCount).toBe(1);
    expect("brawlers" in history[0]).toBe(false);
  });

  test("getPlayerPreview returns compact directory metadata", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t = convexTest(schema, modules);
    vi.setSystemTime(START);
    expect(await t.query(internal.brawl.players.getPlayerPreview, { tag: "#2PP" })).toBeNull();
    await t.mutation(internal.brawl.players.recordProfile, profile(55000));
    const preview = await t.query(internal.brawl.players.getPlayerPreview, { tag: "#2pp" });
    expect(preview).toMatchObject({ tag: "2PP", name: "Player", trophies: 55000 });
  });
});
