import assert from "node:assert/strict";
import { test } from "node:test";
import { AA_TEXT_CONTRAST, contrastRatio, meetsAaText, relativeLuminance } from "./contrast.ts";
import { gameIds } from "./games.ts";
import { season as season202612 } from "./seasons/2026-12/season.ts";
import { currentSeason } from "./seasons/current.ts";
import type { Season } from "./seasons/types.ts";
import { skins } from "./skins/index.ts";
import { accentSurfaces, onAccentInk, shellColors } from "./tokens.ts";

const round = (value: number) => Math.round(value * 100) / 100;

test("WCAG luminance maths matches known reference values", () => {
  assert.equal(relativeLuminance("#000000"), 0);
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.equal(round(contrastRatio("#ffffff", "#000000")), 21);
  assert.equal(round(contrastRatio("#777777", "#ffffff")), 4.48);
  assert.equal(contrastRatio("#fff", "#000"), contrastRatio("#000000", "#ffffff"));
  assert.throws(() => relativeLuminance("red"));
});

test("documents the audit bug: white on the Toyland pink is 3.07:1 and is rejected", () => {
  assert.equal(round(contrastRatio("#ffffff", "#ff4f9a")), 3.07);
  assert.equal(meetsAaText("#ffffff", "#ff4f9a"), false);
  // which is why text on an accent fill is always ink
  assert.equal(meetsAaText(onAccentInk, "#ff4f9a"), true);
});

test("shell text tokens clear AA on every accent surface", () => {
  for (const text of ["--sc-fg-1", "--sc-fg-2", "--sc-fg-3"] as const) {
    for (const surface of accentSurfaces) {
      const ratio = contrastRatio(shellColors[text], shellColors[surface]);
      assert.ok(ratio >= AA_TEXT_CONTRAST, `${text} on ${surface} is ${round(ratio)}:1`);
    }
  }
});

function assertAccent(context: string, accent: string) {
  for (const surface of accentSurfaces) {
    const ratio = contrastRatio(accent, shellColors[surface]);
    assert.ok(ratio >= AA_TEXT_CONTRAST, `${context} ${accent} on ${surface} is ${round(ratio)}:1, below 4.5:1`);
  }
  const ink = contrastRatio(onAccentInk, accent);
  assert.ok(ink >= AA_TEXT_CONTRAST, `ink on ${context} ${accent} is ${round(ink)}:1, below 4.5:1`);
}

test("every skin accent and accent2 clears 4.5:1 on bg-0/1/2 and under ink", () => {
  for (const id of gameIds) {
    assertAccent(`${id} skin accent`, skins[id].accent);
    assertAccent(`${id} skin accent2`, skins[id].accent2);
  }
});

const seasons: readonly Season[] = [season202612, currentSeason];

test("every season accent and accent2 clears 4.5:1 on bg-0/1/2 and under ink", () => {
  for (const season of seasons) {
    for (const id of gameIds) {
      const entry = season.games[id];
      if (entry.accent) assertAccent(`${season.id} ${id} accent`, entry.accent);
      if (entry.accent2) assertAccent(`${season.id} ${id} accent2`, entry.accent2);
    }
  }
});
