import assert from "node:assert/strict";
import { test } from "node:test";
import { brawlerName, mapBattle as mapBrawl, modeName, withoutPlaceholders, type ApiBrawlBattle } from "../src/brawl.ts";
import { mapBattle as mapClash, type ApiCard, type ApiClashBattle } from "../src/clash.ts";
import { isLookup, isScraper, redirectFor } from "../src/routing.ts";
import { count, deckKey, observeBrawl, observeClash, parseDeckKey, pickSample, SAMPLE_INTERVAL_MS, topBrawlersByMap, topUsage } from "../src/stats.ts";
import { cached, rememberPlayers, searchPlayers } from "../src/store.ts";
import { cleanName, normalizeTag, readQuery } from "../src/tags.ts";
import { NotFoundError, UpstreamError } from "../src/upstream.ts";
import { testEnv } from "./d1.ts";

const now = Date.now();
const stamp = (time: number) => new Date(time).toISOString().replace(/[-:]/g, "");
const cards = (first: number): ApiCard[] => Array.from({ length: 8 }, (_, i) => ({ id: first + i, name: `Card ${i}` }));

const clashBattle = (over: Partial<ApiClashBattle> = {}): ApiClashBattle => ({
  type: "pathOfLegend", battleTime: stamp(now - 60_000), deckSelection: "collection",
  team: [{ tag: "#PPP", name: "A", crowns: 2, cards: cards(100) }],
  opponent: [{ tag: "#QQQ", name: "B", crowns: 1, cards: cards(200) }],
  ...over,
});
const brawlBattle = (over: Partial<ApiBrawlBattle["battle"]> = {}): ApiBrawlBattle => {
  const team = (tags: string[], id: number) => tags.map((tag, i) => ({ tag, name: tag, brawler: { id: id + i, name: "X" } }));
  return {
    battleTime: stamp(now - 60_000), event: { id: 15, mode: "brawlBall", modeId: 5, map: "Pitch" },
    battle: { type: "ranked", result: "defeat", teams: [team(["#P", "#Y"], 1), team(["#L", "#Q"], 11)], ...over },
  };
};

test("tags are normalized and told apart from names", () => {
  assert.equal(normalizeTag(" #2pp "), "2PP");
  assert.equal(normalizeTag("%23P0LYQ"), "P0LYQ");
  assert.equal(normalizeTag("POLYQ"), "P0LYQ");
  assert.equal(normalizeTag("Mikee"), null);
  assert.deepEqual(readQuery("#PYQ"), { tag: "PYQ", certain: true });
  assert.equal(readQuery("QQCP8YQ9J").certain, true);
  assert.equal(readQuery("Lucy").certain, false);
  assert.equal(cleanName("<c5>Mikee</c>"), "Mikee");
});

test("old addresses reach their replacement in one hop", () => {
  const go = (url: string) => redirectFor(new URL(url));
  assert.equal(go("https://bs.statsconnect.app/meta?x=1"), "https://statsconnect.app/brawl-stars/brawlers?x=1");
  assert.equal(go("https://cr.statsconnect.app/"), "https://statsconnect.app/clash-royale");
  assert.equal(go("http://statsconnect.app/bs/meta"), "https://statsconnect.app/brawl-stars/brawlers");
  assert.equal(go("http://localhost:8787/about"), null);
  assert.equal(go("https://www.statsconnect.app/about"), "https://statsconnect.app/about");
  assert.equal(go("https://statsconnect.app/cr/players/2PP"), "https://statsconnect.app/clash-royale/players/2PP");
  assert.equal(go("https://statsconnect.app/clash-royale/players/2PP/history"), "https://statsconnect.app/clash-royale/players/2PP");
  assert.equal(go("https://statsconnect.app/brawl-stars/players/?tag=2PP"), "https://statsconnect.app/brawl-stars/players?tag=2PP");
  for (const path of ["/", "/brawl-stars", "/brawl-stars/players?tag=2PP", "/clash-royale/clans/2PP", "/clash-royale/decks", "/about"]) {
    assert.equal(go(`https://statsconnect.app${path}`), null, path);
  }
});

test("redirects never point at another redirect", () => {
  for (const path of ["/bs/maps/1", "/cr/meta", "/faq", "/connect/brawl-stars", "/clash-royale/clans/search", "/clash-royale/decks/build", "/terms.html"]) {
    const first = redirectFor(new URL(`https://statsconnect.app${path}`));
    assert.ok(first, path);
    assert.equal(redirectFor(new URL(first)), null, `${path} -> ${first}`);
  }
});

test("crawlers are kept off lookups but link previews are not", () => {
  assert.equal(isScraper("Mozilla/5.0 (compatible; GPTBot/1.2)"), true);
  assert.equal(isScraper("meta-externalagent/1.1"), true);
  assert.equal(isScraper("Mozilla/5.0 (compatible; Discordbot/2.0)"), false);
  assert.equal(isScraper("Mozilla/5.0 (iPhone) Safari/605"), false);
  assert.equal(isLookup(new URL("https://x/clash-royale/players/2PP")), true);
  assert.equal(isLookup(new URL("https://x/clash-royale/decks")), false);
});

test("names and modes read naturally", () => {
  assert.equal(brawlerName("EL PRIMO"), "El Primo");
  assert.equal(brawlerName("8-BIT"), "8-Bit");
  assert.equal(modeName("knockout5V5"), "Knockout 5v5");
  assert.equal(withoutPlaceholders("Slows enemies. Heals for x health. Lasts x% longer."), "Slows enemies.");
  assert.equal(withoutPlaceholders("Max explodes."), "Max explodes.");
});

test("battles are read from the player's side", () => {
  assert.equal(mapClash(clashBattle())?.outcome, "win");
  assert.equal(mapClash(clashBattle({ type: "boatBattle" })), null);
  assert.equal(mapBrawl(brawlBattle(), "L").outcome, "loss");
  assert.equal(mapBrawl(brawlBattle(), "L").brawler, 11);
  const players = Array.from({ length: 10 }, (_, i) => ({ tag: `#P${i}`, name: "x", brawler: { id: 1, name: "X" } }));
  assert.equal(mapBrawl(brawlBattle({ result: undefined, teams: undefined, players, rank: 3 }), "P1").outcome, "win");
});

test("only fair 1v1 battles count toward deck stats", () => {
  assert.equal(observeClash(clashBattle())?.entries.length, 18);
  assert.equal(observeClash(clashBattle({ type: "clanMate" })), null);
  assert.equal(observeClash(clashBattle({ deckSelection: "draft" })), null);
  assert.equal(observeClash(clashBattle({ gameMode: { name: "TripleElixir_Ladder" } })), null);
  assert.equal(observeClash(clashBattle({ opponent: [{ tag: "#Q", crowns: 2, cards: cards(1) }] })), null);
  assert.equal(observeBrawl(brawlBattle({ type: "friendly" }), "P"), null);
});

test("deck keys ignore card order and keep variants", () => {
  const deck = [{ id: 2 }, { id: 1, evolutionLevel: 1 }, { id: 3, evolutionLevel: 2 }];
  assert.equal(deckKey(deck), deckKey([...deck].reverse()));
  assert.deepEqual(parseDeckKey(deckKey(deck)), [{ id: 1, variant: "evolution" }, { id: 2, variant: "base" }, { id: 3, variant: "hero" }]);
});

test("a battle seen in both players' logs counts once, with one winner", async () => {
  const { env } = testEnv();
  const mirrored = clashBattle({ team: clashBattle().opponent, opponent: clashBattle().team });
  const seen = [clashBattle(), mirrored].map(observeClash).filter((o) => o !== null);
  assert.equal(await count(env, "clash-royale", seen, now), 1);
  assert.equal(await count(env, "clash-royale", seen, now), 0);
  const decks = await topUsage(env, "clash-royale", "deck");
  assert.deepEqual(decks.map((d) => [d.uses, d.wins]), [[1, 1], [1, 0]]);

  const fromLoser = observeBrawl(brawlBattle({ result: "defeat" }), "P")!;
  const fromWinner = observeBrawl(brawlBattle({ result: "victory" }), "L")!;
  assert.deepEqual(fromLoser, fromWinner);
  assert.equal(await count(env, "brawl-stars", [fromLoser, fromWinner], now), 1);
  const brawlers = await topUsage(env, "brawl-stars", "brawler");
  assert.deepEqual(brawlers.filter((b) => b.wins).map((b) => b.key).sort(), ["11", "12"]);
});

test("old battles are not counted again after their record is pruned", async () => {
  const { env } = testEnv();
  const old = observeClash(clashBattle({ battleTime: stamp(now - 3 * 86_400_000) }))!;
  assert.equal(await count(env, "clash-royale", [old], now), 0);
});

test("map picks need five battles and list three brawlers", async () => {
  const { env } = testEnv();
  const battles = Array.from({ length: 5 }, (_, i) => observeBrawl({ ...brawlBattle(), battleTime: stamp(now - (i + 1) * 60_000) }, "P")!);
  await count(env, "brawl-stars", battles.slice(0, 4), now);
  assert.equal((await topBrawlersByMap(env, [15])).size, 0);
  await count(env, "brawl-stars", battles, now);
  const best = (await topBrawlersByMap(env, [15, 99])).get(15)!;
  assert.deepEqual(best.map((b) => b.key).slice(0, 2).sort(), ["11", "12"]);
  assert.equal(best.length, 3);
});

test("samples walk the whole leaderboard", () => {
  const players = Array.from({ length: 200 }, (_, i) => i);
  const seen = new Set(Array.from({ length: 20 }, (_, run) => pickSample(players, run * SAMPLE_INTERVAL_MS)).flat());
  assert.equal(seen.size, 200);
});

test("the cache serves old data when the game API fails", async () => {
  const { env, sql } = testEnv();
  const fail = async (): Promise<number> => { throw new UpstreamError("down"); };
  await assert.rejects(cached(env, "k", 60, fail), UpstreamError);
  assert.deepEqual((await cached(env, "k", 60, async () => 7)).data, 7);
  assert.equal((await cached(env, "k", 60, fail)).stale, false);
  sql.exec("UPDATE cache SET expires_at = 0");
  const old = await cached(env, "k", 60, fail);
  assert.deepEqual([old.data, old.stale], [7, true]);
});

test("missing players are remembered briefly instead of asked for again", async () => {
  const { env } = testEnv();
  let calls = 0;
  const load = async (): Promise<number> => { calls += 1; throw new NotFoundError("no"); };
  await assert.rejects(cached(env, "k", 60, load), NotFoundError);
  await assert.rejects(cached(env, "k", 60, load), NotFoundError);
  assert.equal(calls, 1);
});

test("name search ignores case, accents and symbols", async () => {
  const { env } = testEnv();
  await rememberPlayers(env, "clash-royale", [{ tag: "2PP", name: "★ Élan King", trophies: 9000 }, { tag: "8YQ", name: "Elan", trophies: 100 }]);
  // A leaderboard row without a trophy count must not erase a known one.
  await rememberPlayers(env, "clash-royale", [{ tag: "2PP", name: "Élan King", trophies: 0 }]);
  assert.deepEqual((await searchPlayers(env, "clash-royale", "elan")).map((p) => [p.name, p.trophies]), [["Élan King", 9000], ["Elan", 100]]);
  assert.deepEqual(await searchPlayers(env, "brawl-stars", "elan"), []);
  assert.deepEqual(await searchPlayers(env, "clash-royale", "★"), []);
});
