import assert from "node:assert/strict";
import { test } from "node:test";
import { partitionColumns, primaryMetricKey } from "./columns.ts";
import { bem, cx } from "./cx.ts";
import { podiumTone } from "./podium.ts";
import { rateFill, rateScale, rateTone, rateWidth } from "./rate.ts";
import { ariaSort, nextSort, sortRows } from "./sort.ts";
import { sparklinePoints } from "./sparkline.ts";
import { assignTiersByScore, groupByTier, isTier } from "./tiers.ts";

test("cx drops falsy values and trims", () => {
  assert.equal(cx("a", false, null, undefined, 0, " b ", ""), "a b");
  assert.equal(cx(), "");
});

test("bem builds block modifiers from booleans and strings", () => {
  assert.equal(bem("sc-btn", { primary: true, sm: false }), "sc-btn sc-btn--primary");
  assert.equal(bem("sc-badge", { tone: "positive", pill: true, none: null }), "sc-badge sc-badge--positive sc-badge--pill");
});

test("sortRows is stable and keeps missing values last in both directions", () => {
  const rows = [
    { id: "a", v: 3 },
    { id: "b", v: null },
    { id: "c", v: 10 },
    { id: "d", v: 3 },
    { id: "e", v: Number.NaN },
  ];
  assert.deepEqual(sortRows(rows, (r) => r.v, "descending").map((r) => r.id), ["c", "a", "d", "b", "e"]);
  assert.deepEqual(sortRows(rows, (r) => r.v, "ascending").map((r) => r.id), ["a", "d", "c", "b", "e"]);
});

test("sortRows compares strings numerically and case-insensitively", () => {
  const rows = ["item10", "Item2", "item1"];
  assert.deepEqual(sortRows(rows, (r) => r, "ascending"), ["item1", "Item2", "item10"]);
});

test("nextSort opens a new column in its default direction and flips the same column", () => {
  assert.deepEqual(nextSort(null, "trophies"), { key: "trophies", direction: "descending" });
  assert.deepEqual(nextSort({ key: "trophies", direction: "descending" }, "trophies"), { key: "trophies", direction: "ascending" });
  assert.deepEqual(nextSort({ key: "trophies", direction: "ascending" }, "name", "ascending"), { key: "name", direction: "ascending" });
  assert.equal(ariaSort({ key: "a", direction: "ascending" }, "a"), "ascending");
  assert.equal(ariaSort({ key: "a", direction: "ascending" }, "b"), "none");
  assert.equal(ariaSort(null, "a"), "none");
});

test("partitionColumns keeps rank, entity and one primary metric on mobile", () => {
  const columns = [
    { key: "rank", role: "rank" as const },
    { key: "player", role: "entity" as const },
    { key: "trophies", role: "metric" as const },
    { key: "winRate", role: "metric" as const },
    { key: "clan", role: "text" as const },
  ];
  const result = partitionColumns(columns);
  assert.deepEqual(result.pinned.map((c) => c.key), ["rank", "player", "trophies"]);
  assert.deepEqual(result.collapsed.map((c) => c.key), ["winRate", "clan"]);
  assert.equal(result.primaryKey, "trophies");
});

test("an explicitly primary metric wins over the first metric", () => {
  const columns = [
    { key: "player", role: "entity" as const },
    { key: "usage", role: "metric" as const },
    { key: "winRate", role: "metric" as const, primary: true },
  ];
  assert.equal(primaryMetricKey(columns), "winRate");
  assert.deepEqual(partitionColumns(columns).collapsed.map((c) => c.key), ["usage"]);
});

test("a table without an entity column keeps its first text column", () => {
  const columns = [{ key: "map" }, { key: "mode" }, { key: "wr", role: "metric" as const }];
  assert.deepEqual(partitionColumns(columns).pinned.map((c) => c.key), ["map", "wr"]);
});

test("groupByTier returns S–D in order, keeping input order and empty rows", () => {
  const items = [
    { n: "a", t: "B" },
    { n: "b", t: "S" },
    { n: "c", t: "X" },
    { n: "d", t: "S" },
  ];
  const groups = groupByTier(items, (i) => i.t);
  assert.deepEqual(groups.map((g) => g.tier), ["S", "A", "B", "C", "D"]);
  assert.deepEqual(groups[0]!.items.map((i) => i.n), ["b", "d"]);
  assert.equal(groups[1]!.items.length, 0);
  assert.deepEqual(groupByTier(items, (i) => i.t, { includeEmpty: false }).map((g) => g.tier), ["S", "B"]);
  assert.ok(isTier("A"));
  assert.ok(!isTier("a"));
});

test("assignTiersByScore follows the distribution and lets ties share the better tier", () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ id: index, score: 100 - index }));
  const tiers = assignTiersByScore(items, (i) => i.score);
  assert.deepEqual(items.map((i) => tiers.get(i)), ["S", "A", "A", "B", "B", "B", "C", "C", "C", "D"]);
  const tied = [{ s: 5 }, { s: 5 }, { s: 1 }, { s: null }];
  const tiedTiers = assignTiersByScore(tied, (i) => i.s, [0.25, 0.25, 0.25, 0.15, 0.1]);
  assert.equal(tiedTiers.get(tied[0]!), "S");
  assert.equal(tiedTiers.get(tied[1]!), "S");
  assert.equal(tiedTiers.has(tied[3]!), false);
  assert.throws(() => assignTiersByScore(items, (i) => i.score, [1]));
});

test("rate bar maths clamps, rescales and picks a tone", () => {
  assert.equal(rateFill(0.542), 0.542);
  assert.equal(rateFill(1.4), 1);
  assert.equal(rateFill(-0.1), 0);
  assert.equal(rateFill(null), 0);
  assert.equal(rateFill(0.06, 0.12), 0.5);
  assert.equal(rateFill(0.5, 0), 0);
  assert.equal(rateWidth(0.54219), "54.2%");
  assert.equal(rateTone(0.55), "positive");
  assert.equal(rateTone(0.5), "neutral");
  assert.equal(rateTone(0.7, "usage"), "neutral");
  assert.equal(rateScale([0.02, null, 0.12, Number.NaN]), 0.12);
  assert.equal(rateScale([]), 1);
});

test("podium tones cover ranks 1–3 only", () => {
  assert.deepEqual([1, 2, 3, 4, 0, null].map(podiumTone), ["rank-1", "rank-2", "rank-3", null, null, null]);
});

test("sparkline points span the box and handle flat series", () => {
  assert.equal(sparklinePoints([0, 10], 100, 20, 0), "0,20 100,0");
  assert.equal(sparklinePoints([5, 5, 5], 60, 20), "0,10 30,10 60,10");
  assert.equal(sparklinePoints([7], 60, 20), "0,10 60,10");
  assert.equal(sparklinePoints([], 60, 20), "");
});
