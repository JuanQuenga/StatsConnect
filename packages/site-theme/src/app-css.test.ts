// Guards the stylesheets that consume the skins: app CSS and the Site Navigation.
// 1. Text on a game accent fill is always the on-accent ink token, never a literal.
// 2. The declarations a seasonal refresh used to edit derive from --game-* tokens.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gameIds } from "./games.ts";
import { season as season202612 } from "./seasons/2026-12/season.ts";
import type { SeasonGameEntry } from "./seasons/types.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));

function cssFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return cssFiles(file);
    return name.endsWith(".css") ? [file] : [];
  });
}

const stylesheets = [
  ...readdirSync(path.join(repo, "apps"))
    .map((app) => path.join(repo, "apps", app, "src"))
    .filter((directory) => {
      try {
        return statSync(directory).isDirectory();
      } catch {
        return false;
      }
    })
    .flatMap(cssFiles),
  ...cssFiles(path.join(repo, "packages/site-nav/src")),
];

type Rule = { file: string; selector: string; declarations: Map<string, string> };

function rules(file: string): Rule[] {
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return css.split("}").flatMap((chunk) => {
    const open = chunk.lastIndexOf("{");
    if (open === -1) return [];
    const selector = chunk.slice(0, open).split("{").pop()!.trim();
    const declarations = new Map<string, string>();
    for (const declaration of chunk.slice(open + 1).split(";")) {
      const colon = declaration.indexOf(":");
      if (colon === -1) continue;
      declarations.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
    }
    return [{ file: path.relative(repo, file), selector, declarations }];
  });
}

const allRules = stylesheets.flatMap(rules);
// A token, or a fill, whose value is exactly a game accent.
const accentValue = /^var\(--(game-accent|game-accent-2|sc-nav-accent)(,[^)]*)?\)$/;
const onAccent = "var(--game-on-accent)";

test("the scan covers every app stylesheet and the Site Navigation", () => {
  const files = new Set(allRules.map((rule) => rule.file));
  for (const expected of [
    "apps/statsconnect/src/index.css",
    "apps/brawlstats/src/index.css",
    "apps/clashcrown/src/styles/globals.css",
    "apps/clashcrown/src/styles/arena.css",
    "packages/site-nav/src/site-navigation.css",
  ]) {
    assert.ok(files.has(expected), `${expected} was not scanned`);
  }
});

test("a *-foreground paired with a game accent token is the on-accent ink", () => {
  const offenders: string[] = [];
  for (const rule of allRules) {
    for (const [name, value] of rule.declarations) {
      if (!name.startsWith("--") || !accentValue.test(value)) continue;
      const foreground = rule.declarations.get(`${name}-foreground`);
      if (foreground !== undefined && foreground !== onAccent) {
        offenders.push(`${rule.file} ${rule.selector}: ${name}: ${value} with ${name}-foreground: ${foreground}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `text on an accent must be ${onAccent} (white on #ff4f9a is 3.07:1)`);
});

test("a rule that fills with a game accent sets its text to the on-accent ink", () => {
  const offenders: string[] = [];
  for (const rule of allRules) {
    const fill = rule.declarations.get("background") ?? rule.declarations.get("background-color");
    const color = rule.declarations.get("color");
    if (fill && accentValue.test(fill) && color !== undefined && color !== onAccent) {
      offenders.push(`${rule.file} ${rule.selector}: color: ${color} on ${fill}`);
    }
  }
  assert.deepEqual(offenders, []);
});

// The declarations a seasonal refresh used to hand-edit (d238ecc). Each must now
// be driven by the --game-* tokens, so a new Season needs no CSS edit.
type SeasonDriven = { file: string; selector: RegExp; properties: readonly string[] };
const seasonDriven: readonly SeasonDriven[] = [
  {
    file: "apps/brawlstats/src/index.css",
    selector: /^:root$/,
    properties: [
      "--background", "--card", "--primary", "--secondary", "--muted", "--muted-foreground", "--accent",
      "--border", "--input", "--ring", "--ink", "--panel-top", "--chart-1", "--chart-2", "--chart-3",
    ],
  },
  { file: "apps/brawlstats/src/index.css", selector: /\.brawl-site-frame$/, properties: ["--brawl-arena-image"] },
  {
    file: "apps/clashcrown/src/styles/globals.css",
    selector: /^:root$/,
    properties: [
      "--background", "--foreground", "--primary", "--secondary", "--muted-foreground", "--border", "--input", "--ring",
      "--blue", "--bright-blue", "--ink", "--copy",
    ],
  },
  {
    file: "apps/clashcrown/src/styles/arena.css",
    selector: /^:root$/,
    properties: [
      "--cr-ink-soft", "--cr-bar-top", "--cr-bar-bottom", "--cr-body", "--cr-body-inset", "--cr-rule",
      "--cr-blue-top", "--cr-blue-bottom", "--cr-blue-lip",
    ],
  },
  { file: "apps/statsconnect/src/index.css", selector: /^:root$/, properties: ["--accent", "--ring"] },
  { file: "apps/statsconnect/src/index.css", selector: /\[data-game/, properties: ["--ambient"] },
  { file: "packages/site-nav/src/site-navigation.css", selector: /^\.sc-nav$/, properties: ["--sc-nav-accent"] },
];

const seasonDrivenExceptions: readonly string[] = [];

test("season-driven declarations derive from the --game-* tokens", () => {
  const offenders: string[] = [];
  for (const { file, selector, properties } of seasonDriven) {
    const scoped = allRules.filter((rule) => rule.file === file && selector.test(rule.selector));
    for (const property of properties) {
      const values = scoped.flatMap((rule) => {
        const value = rule.declarations.get(property);
        return value === undefined ? [] : [`${rule.selector}: ${value}`];
      });
      if (!values.length) offenders.push(`${file} ${selector}: ${property} is not declared`);
      for (const value of values) {
        if (seasonDrivenExceptions.includes(`${file} ${value}`)) continue;
        if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(value) || !value.includes("var(--")) offenders.push(`${file} ${value}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

// Literals that equal a 2026-12 colour by coincidence and are not driven by it.
const allowed: Record<string, readonly string[]> = {
  // The Hub's own brand gold ("GAME.", Hub links and CTA). Clash Royale's
  // Season 90 accent2 was sampled from it; it does not change with the Season.
  "apps/statsconnect/src/index.css": ["#efd67d"],
};

// The December 2026 values were hand-written into these stylesheets before the
// Season pipeline existed; none may come back. Frozen to that Season on purpose:
// a later Season's colour may coincide with an unrelated legacy literal.
test("app and nav stylesheets contain no hand-written 2026-12 Season hex value", () => {
  const colours = new Set<string>();
  for (const id of gameIds) {
    const entry: SeasonGameEntry = season202612.games[id];
    for (const colour of [entry.accent, entry.accent2, entry.glow, entry.ground]) if (colour) colours.add(colour.toLowerCase());
  }
  const offenders: string[] = [];
  for (const file of stylesheets) {
    const relative = path.relative(repo, file);
    const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const hex of css.match(/#[0-9a-f]{6}\b/gi) ?? []) {
      const colour = hex.toLowerCase();
      if (colours.has(colour) && !allowed[relative]?.includes(colour)) offenders.push(`${relative}: ${colour}`);
    }
  }
  assert.deepEqual(offenders, [], "use var(--game-accent) / color-mix() from the --game-* tokens");
});

// The Site Navigation looks identical on every host apart from the Game Skin
// (accent, wordmark) and Season art, so its stylesheet holds no per-site colour
// blocks and no colour literal of any kind: only --sc-* and --game-* tokens.
test("the Site Navigation stylesheet has no per-site colour blocks and no colour literals", () => {
  const file = path.join(repo, "packages/site-nav/src/site-navigation.css");
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /\[data-site=/, "style the nav from --game-* tokens, not [data-site] blocks");
  const literals = [
    ...(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []),
    ...(css.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi) ?? []),
    ...(css.match(/:\s*[^;{}]*\b(?:white|black)\b/gi) ?? []),
  ].filter((match) => !/in oklab/i.test(match));
  assert.deepEqual(literals, [], "use var(--sc-*) and var(--game-*); floating shadows use --sc-elevation-3-shadow");
  assert.doesNotMatch(css, /text-shadow:(?!\s*none)|text-stroke/, "no text-shadow or text-stroke in the shell");
});
