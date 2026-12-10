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

test("pinned columns stay visible on mobile whatever their role", () => {
  const columns = [
    { key: "metric", role: "entity" as const },
    { key: "first", role: "metric" as const, primary: true },
    { key: "second", role: "metric" as const, pinned: true },
    { key: "note", role: "text" as const },
  ];
  const result = partitionColumns(columns);
  assert.deepEqual(result.pinned.map((c) => c.key), ["metric", "first", "second"]);
  assert.deepEqual(result.collapsed.map((c) => c.key), ["note"]);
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

test("statValueEm estimates formatted numbers, CJK and unknown nodes", async () => {
  const { statValueEm } = await import("./stat-grid.ts");
  assert.ok(statValueEm("8,249,369") > statValueEm("14,000"));
  assert.ok(statValueEm("超级") > statValueEm("ab"));
  assert.equal(statValueEm(null), 5);
});

test("statGridColumns: two columns at phone widths, never more than fit, even splits preferred", async () => {
  const { statGridColumns, statGridOrphanSpan } = await import("./stat-grid.ts");
  // Six profile stats in a 324px phone card.
  assert.equal(statGridColumns({ count: 6, max: 6, cardWidth: 120, width: 320 }), 2);
  // Six stats at tablet width: 3 + 3, not 4 + 2.
  assert.equal(statGridColumns({ count: 6, max: 6, cardWidth: 120, width: 560 }), 3);
  assert.equal(statGridColumns({ count: 6, max: 6, cardWidth: 120, width: 1120 }), 6);
  // `max` caps the count; one card is one column.
  assert.equal(statGridColumns({ count: 6, max: 4, cardWidth: 100, width: 1120 }), 3);
  assert.equal(statGridColumns({ count: 1, cardWidth: 100, width: 1120 }), 1);
  // Three wide values at phone width: 2 + a full-width third.
  assert.equal(statGridColumns({ count: 3, max: 3, cardWidth: 150, width: 320 }), 2);
  assert.equal(statGridOrphanSpan(3, 2), 2);
  assert.equal(statGridOrphanSpan(6, 3), null);
});

test("statGridPlan never plans more columns than the widest value fits", async () => {
  const { statGridBreakpoints, statGridGap, statGridPlan } = await import("./stat-grid.ts");
  const plan = statGridPlan(
    [
      { label: "Trophies", value: "14,000", delta: "1,204" },
      { label: "3-crown wins", value: "12,345" },
      { label: "Cards found", value: "121/121" },
      { label: "Total donations", value: "1,204,511" },
      { label: "Win rate", value: "54.2%" },
      { label: "Challenge max wins", value: "20" },
    ],
    6,
  );
  plan.columns.forEach((columns, index) => {
    const width = Math.max(statGridBreakpoints[index]!, 240);
    assert.ok(columns * plan.cardWidth + (columns - 1) * statGridGap <= width || columns === 1, `breakpoint ${width}px: ${columns} columns of ${plan.cardWidth}px`);
  });
  assert.equal(plan.columns[2], 2, "320px container: two columns");
  assert.equal(plan.columns.at(-1), 6);
});

test("statGridPlan: the owner's six-stat Clash profile is two across on a phone, three on a tablet, six on desktop", async () => {
  const { statGridBreakpoints, statGridPlan } = await import("./stat-grid.ts");
  const at = (plan: { columns: number[] }, width: number) => plan.columns[statGridBreakpoints.filter((breakpoint: number) => breakpoint <= width).length - 1]!;
  const plan = statGridPlan(
    [
      { label: "Trophies", value: "14,000" },
      { label: "Best", value: "14,000" },
      { label: "Win rate", value: "59.9%" },
      { label: "Wins", value: "40,657" },
      { label: "3-crown wins", value: "12,155" },
      { label: "Cards found", value: "123" },
    ],
    6,
  );
  // 390px viewport: 358px card minus 2 x 16px padding.
  assert.equal(at(plan, 326), 2);
  assert.equal(at(plan, 672), 3);
  assert.equal(at(plan, 1166), 6);
  assert.ok(plan.cardWidth >= 132, "never narrower than the unplanned grid's 132px floor");
});

test("statGridPlan: compact density fits three short stats in a 360px card; an xl value needs a wider card", async () => {
  const { statCardMinWidth, statGridBreakpoints, statGridPlan } = await import("./stat-grid.ts");
  const items = [
    { label: "Trophies", value: "7,412" },
    { label: "Win rate", value: "54.2%" },
    { label: "Best", value: "7,650" },
  ];
  const at = (plan: { columns: number[] }, width: number) => plan.columns[statGridBreakpoints.filter((breakpoint: number) => breakpoint <= width).length - 1]!;
  assert.equal(at(statGridPlan(items, 3, "compact"), 360), 3);
  assert.equal(at(statGridPlan(items, 3), 360), 2);
  assert.ok(statCardMinWidth(9, 0, 0, { xl: true }) > statCardMinWidth(9));
});

test("tableCollapseWidth: ranking tables keep the 640px collapse; wide fixed-column tables collapse earlier", async () => {
  const { tableCollapseWidth } = await import("./columns.ts");
  const ranking = [
    { key: "rank", role: "rank" as const, width: "56px" },
    { key: "name", role: "entity" as const },
    { key: "trophies", role: "metric" as const, width: "112px" },
    { key: "rate", role: "metric" as const, width: "112px" },
    { key: "clan", role: "text" as const, width: "160px" },
  ];
  assert.equal(tableCollapseWidth(ranking), 640);
  // Clash battle log: result, opponent, two 236px deck strips, crowns, trophies.
  const battles = [
    { key: "result", role: "text" as const, width: "52px" },
    { key: "opponent", role: "entity" as const },
    { key: "deck", role: "text" as const, width: "236px" },
    { key: "crowns", role: "metric" as const, width: "72px" },
    { key: "opponentDeck", role: "text" as const, width: "236px" },
    { key: "trophies", role: "metric" as const, primary: true, width: "80px" },
  ];
  assert.equal(tableCollapseWidth(battles), 800);
  // Nothing collapsible: nothing to gain from collapsing.
  assert.equal(tableCollapseWidth([{ key: "name", role: "entity" }, { key: "v", role: "metric", width: "900px" }]), 640);
});
