import assert from "node:assert/strict";
import test from "node:test";
import {
  createOmnisearchCache,
  detectTag,
  entityLabel,
  flattenSections,
  isOmnisearchShortcut,
  nextActiveIndex,
  omnisearchCacheKey,
  omnisearchDestination,
  omnisearchMinQuery,
  omnisearchSections,
  rankedGameSites,
  shouldRunOmnisearchProviders,
  tagItems,
  type OmnisearchItem,
  type ShortcutEvent,
} from "./omnisearch-model.ts";
import { gameEntityHref, gameEntityPath, gameSiteHref } from "./navigation-targets.ts";

test("tags match the Supercell alphabet, case-insensitive, and normalise like the Game Sites", () => {
  assert.equal(detectTag("#2PP0LYQ"), "2PP0LYQ");
  assert.equal(detectTag("  2pp0lyq "), "2PP0LYQ");
  assert.equal(detectTag("#2PP 0LYQ"), "2PP0LYQ");
  assert.equal(detectTag("#2P"), null, "shorter than three characters");
  assert.equal(detectTag("#2PP0LYQ2PP0LYQ22"), null, "longer than fifteen characters");
  assert.equal(detectTag("Harmiox"), null, "H, A, M, I, O and X are not in the alphabet");
  assert.equal(detectTag("##2PP"), null);
  assert.equal(detectTag(""), null);
});

test("entity labels come from the Game Skin", () => {
  assert.equal(entityLabel("clash-royale", "group"), "Clan");
  assert.equal(entityLabel("brawl-stars", "group"), "Club");
  assert.equal(entityLabel("brawl-stars", "player"), "Player");
});

test("the current Game Site ranks first; the Hub keeps registry order", () => {
  assert.deepEqual(rankedGameSites("statsconnect"), ["brawl-stars", "clash-royale"]);
  assert.deepEqual(rankedGameSites("clash-royale"), ["clash-royale", "brawl-stars"]);
  assert.deepEqual(rankedGameSites("brawl-stars"), ["brawl-stars", "clash-royale"]);
});

test("open-tag rows list player then group per game, current game first", () => {
  assert.deepEqual(
    tagItems("2PP0LYQ", "clash-royale").map((item) => `${item.game}:${item.entity}`),
    ["clash-royale:player", "clash-royale:group", "brawl-stars:player", "brawl-stars:group"],
  );
});

const tracked: OmnisearchItem[] = [
  { game: "brawl-stars", entity: "player", tag: "#2YGY", name: "Harmiox" },
  { game: "clash-royale", entity: "player", tag: "abc", name: "juanq" },
];
const recent: OmnisearchItem[] = [
  { game: "clash-royale", entity: "player", tag: "ABC", name: "juanq" },
  { game: "clash-royale", entity: "group", tag: "Q9", name: "Toy Soldiers" },
];

test("the empty state shows TRACKED then RECENT, without repeating tracked profiles", () => {
  const sections = omnisearchSections({ query: " ", currentSite: "clash-royale", tracked, recent });
  assert.deepEqual(sections.map((section) => section.id), ["tracked", "recent"]);
  assert.deepEqual(sections[0]!.results.map((result) => result.name), ["juanq", "Harmiox"], "current game first");
  assert.deepEqual(sections[1]!.results.map((result) => result.name), ["Toy Soldiers"]);
  assert.equal(sections[1]!.results[0]!.entityLabel, "Clan");
});

test("a tag leads with OPEN TAG rows, then name results; empty sections drop out", () => {
  const results: OmnisearchItem[] = [
    { game: "brawl-stars", entity: "player", tag: "PY", name: "Brawl match" },
    { game: "clash-royale", entity: "player", tag: "PY", name: "Clash match" },
  ];
  const sections = omnisearchSections({ query: "#2pp0lyq", currentSite: "brawl-stars", results });
  assert.deepEqual(sections.map((section) => section.id), ["tag", "results"]);
  assert.equal(sections[0]!.results[0]!.game, "brawl-stars");
  assert.deepEqual(sections[1]!.results.map((result) => result.name), ["Brawl match", "Clash match"]);
  assert.deepEqual(omnisearchSections({ query: "zz", currentSite: "statsconnect" }), []);
  const keys = flattenSections(sections).map((result) => result.key);
  assert.equal(new Set(keys).size, keys.length, "keys are unique");
});

test("same-game results stay in the app router; other games link to their path", () => {
  const clan: OmnisearchItem = { game: "clash-royale", entity: "group", tag: "#q9", name: "Toy Soldiers" };
  assert.deepEqual(omnisearchDestination(clan, "clash-royale"), { kind: "app", href: "/clans/Q9" });
  assert.deepEqual(omnisearchDestination(clan, "brawl-stars"), { kind: "site", href: "https://statsconnect.app/clash-royale/clans/Q9" });
  assert.deepEqual(
    omnisearchDestination(clan, "statsconnect", "https://preview.example.test/"),
    { kind: "site", href: "https://preview.example.test/clash-royale/clans/Q9" },
  );
  const club: OmnisearchItem = { game: "brawl-stars", entity: "group", tag: "2PP", name: "#2PP" };
  assert.deepEqual(omnisearchDestination(club, "brawl-stars"), { kind: "app", href: "/clubs?tag=2PP" });
  const search: OmnisearchItem = { game: "clash-royale", entity: "group", tag: "", name: "royal", path: "/clans/search?name=royal" };
  assert.deepEqual(omnisearchDestination(search, "clash-royale"), { kind: "app", href: "/clans/search?name=royal" });
  assert.deepEqual(omnisearchDestination(search, "brawl-stars"), { kind: "site", href: "https://statsconnect.app/clash-royale/clans/search?name=royal" });
});

test("entity URLs reuse the Game Switcher's path rules", () => {
  assert.equal(gameEntityPath("brawl-stars", "player", "#2ygy"), "/players?tag=2YGY");
  assert.equal(gameEntityHref("brawl-stars", "group", "2PP"), "https://statsconnect.app/brawl-stars/clubs?tag=2PP");
  assert.equal(gameEntityHref("brawl-stars", "group", "2PP", "https://bs.statsconnect.app"), "https://statsconnect.app/brawl-stars/clubs?tag=2PP");
  assert.equal(gameSiteHref("clash-royale", "/cards", "http://localhost:5173"), "http://localhost:5173/clash-royale/cards");
});

test("arrow, Home and End keys move the active option and wrap", () => {
  assert.equal(nextActiveIndex(-1, 3, "ArrowDown"), 0);
  assert.equal(nextActiveIndex(2, 3, "ArrowDown"), 0);
  assert.equal(nextActiveIndex(0, 3, "ArrowUp"), 2);
  assert.equal(nextActiveIndex(-1, 3, "ArrowUp"), 2);
  assert.equal(nextActiveIndex(1, 3, "Home"), 0);
  assert.equal(nextActiveIndex(0, 3, "End"), 2);
  assert.equal(nextActiveIndex(0, 12, "PageDown"), 5);
  assert.equal(nextActiveIndex(3, 12, "PageUp"), 0);
  assert.equal(nextActiveIndex(0, 0, "ArrowDown"), -1);
});

const key = (overrides: Partial<ShortcutEvent>): ShortcutEvent => ({
  key: "k", metaKey: false, ctrlKey: false, altKey: false, typing: false, ...overrides,
});

test("⌘K and Ctrl+K open anywhere; / opens only when not typing", () => {
  assert.equal(isOmnisearchShortcut(key({ metaKey: true })), true);
  assert.equal(isOmnisearchShortcut(key({ ctrlKey: true, key: "K", typing: true })), true);
  assert.equal(isOmnisearchShortcut(key({ key: "/" })), true);
  assert.equal(isOmnisearchShortcut(key({ key: "/", typing: true })), false);
  assert.equal(isOmnisearchShortcut(key({})), false);
  assert.equal(isOmnisearchShortcut(key({ metaKey: true, altKey: true })), false);
  assert.equal(isOmnisearchShortcut(key({ metaKey: true, defaultPrevented: true })), false);
});

test("provider search enforces minimum length, skips explicit #tags and empty provider lists", () => {
  assert.equal(omnisearchMinQuery, 3);
  assert.equal(shouldRunOmnisearchProviders("ab", 1), false);
  assert.equal(shouldRunOmnisearchProviders("abc", 0), false);
  assert.equal(shouldRunOmnisearchProviders("#2PP0LYQ", 1), false);
  assert.equal(shouldRunOmnisearchProviders("  #2pp  ", 1), false);
  assert.equal(shouldRunOmnisearchProviders("roy", 1), true);
});

test("omnisearch cache normalises keys, expires entries by TTL, and evicts oldest entries", () => {
  assert.equal(omnisearchCacheKey("brawl-stars", "  Toy   Soldiers "), "brawl-stars::toy soldiers");
  const cache = createOmnisearchCache({ maxEntries: 2, ttlMs: 1000 });
  const a: OmnisearchItem[] = [{ game: "brawl-stars", entity: "player", tag: "2PP", name: "Alpha" }];
  const b: OmnisearchItem[] = [{ game: "brawl-stars", entity: "player", tag: "9QP", name: "Beta" }];
  const c: OmnisearchItem[] = [{ game: "brawl-stars", entity: "player", tag: "8YR", name: "Gamma" }];
  cache.set("k1", a, 100);
  cache.set("k2", b, 100);
  assert.deepEqual(cache.get("k1", 500), a);
  cache.set("k3", c, 500);
  assert.equal(cache.get("k2", 600), null, "least-recently-used entry evicted");
  assert.deepEqual(cache.get("k1", 600), a);
  assert.equal(cache.get("k1", 1100), null, "expired entry returns null");
});
