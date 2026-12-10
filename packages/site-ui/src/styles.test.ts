// Guards the blueprint rules site-ui must keep to render inside a legacy site.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL(".", import.meta.url));

function files(directory: string, extensions: readonly string[]): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return files(file, extensions);
    return extensions.some((extension) => name.endsWith(extension)) ? [file] : [];
  });
}

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
const cssFiles = files(src, [".css"]);
const sourceFiles = files(src, [".tsx", ".ts"]).filter((file) => !file.endsWith(".test.ts"));
const css = cssFiles.map((file) => ({ file: path.relative(src, file), text: stripComments(readFileSync(file, "utf8")) }));
const code = sourceFiles.map((file) => ({ file: path.relative(src, file), text: stripComments(readFileSync(file, "utf8")) }));

function offenders(entries: readonly { file: string; text: string }[], pattern: RegExp): string[] {
  return entries.flatMap(({ file, text }) => [...text.matchAll(pattern)].map((match) => `${file}: ${match[0]}`));
}

test("the scan covers the stylesheet and every component", () => {
  assert.ok(css.some((entry) => entry.file === "styles.css"));
  for (const expected of ["primitives/DataTable.tsx", "patterns/GameHero.tsx", "templates/HubHome.tsx"]) {
    assert.ok(code.some((entry) => entry.file === expected), `${expected} was not scanned`);
  }
});

test("no colour literal in site-ui CSS or TSX: tokens only", () => {
  const hex = /#[0-9a-fA-F]{3,8}\b(?![-\w])/g;
  const functional = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]/g;
  const named = /:\s*(?:white|black)\b/g;
  assert.deepEqual(offenders(css, hex), []);
  assert.deepEqual(offenders(css, functional), []);
  assert.deepEqual(offenders(css, named), []);
  // In TSX, a colour hex would appear inside a string or style object.
  assert.deepEqual(offenders(code, /["'`]#[0-9a-fA-F]{3,8}["'`]/g), []);
  assert.deepEqual(offenders(code, functional), []);
});

test("site-ui never reads shadcn token names or app theme utilities", () => {
  const shadcn = /var\(--(?:background|foreground|card|card-foreground|popover|popover-foreground|primary|primary-foreground|secondary|secondary-foreground|muted|muted-foreground|accent|accent-foreground|destructive|border|input|ring|radius|ambient)\b/g;
  assert.deepEqual(offenders(css, shadcn), []);
  assert.deepEqual(offenders(code, shadcn), []);
});

test("every custom property site-ui reads is an --sc-*, --game-*, Base UI or private --_ property", () => {
  const reads = offenders(css, /var\(\s*(--[\w-]+)/g).filter(
    (entry) => !/var\(\s*--(?:sc-|game-|_|anchor-width|available-height|transform-origin)/.test(entry),
  );
  assert.deepEqual(reads, []);
});

test("CSS is unlayered, has no !important and no text-shadow or text-stroke", () => {
  assert.deepEqual(offenders(css, /!important/g), []);
  assert.deepEqual(offenders(css, /@layer\b/g), []);
  assert.deepEqual(offenders(css, /text-shadow:\s*(?!\s|none\b)[^;]+/g), []);
  assert.deepEqual(offenders(css, /-webkit-text-stroke/g), []);
});

test("selectors stay low-specificity: no ids and no element-qualified classes", () => {
  const selectors = css.flatMap(({ file, text }) =>
    // Lookbehind, so the "}" closing one rule doesn't hide the next selector.
    [...text.matchAll(/(?<=^|\})\s*([^{}@][^{}]*?)\s*\{/g)].map((match) => ({ file, selector: match[1]!.trim() })),
  );
  const bad = selectors
    .filter(({ selector }) => !selector.startsWith("@") && !/^(from|to|\d+%)$/.test(selector))
    .filter(({ selector }) => /#[a-z]/i.test(selector.replace(/\[[^\]]*\]/g, "")) || /(^|[\s>+~,(])[a-z]+\.sc-/.test(selector))
    .map(({ file, selector }) => `${file}: ${selector}`);
  assert.deepEqual(bad, []);
});

test("every class site-ui defines is sc- prefixed and avoids the site-nav namespaces", () => {
  const classes = new Set(css.flatMap(({ text }) => [...text.replace(/"[^"]*"/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]!)));
  const states = new Set(["is-sorted", "is-expanded"]);
  const bad = [...classes].filter((name) => !states.has(name) && (!name.startsWith("sc-") || /^sc-(nav|search|omni)/.test(name)));
  assert.deepEqual(bad, []);
});

test("game fonts appear only in the hero wordmark slot", () => {
  const uses = css.flatMap(({ text }) => [...text.matchAll(/([^{}]+)\{[^{}]*var\(--(?:sc-font-wordmark|game-wordmark-font)/g)].map((match) => match[1]!.trim()));
  assert.deepEqual(uses, [".sc-hero__wordmark"]);
});

test("components carry no game conditionals", () => {
  assert.deepEqual(offenders(code, /===?\s*["'](?:clash-royale|brawl-stars|hub|cr|bs)["']/g), []);
});

/** Declarations of every rule whose selector list matches `selector`. */
function rulesFor(selector: RegExp): string[] {
  const text = css.find((entry) => entry.file === "styles.css")!.text;
  return [...text.matchAll(/(?<=^|\})\s*([^{}@][^{}]*?)\s*\{([^{}]*)\}/g)].filter((match) => selector.test(match[1]!.trim())).map((match) => match[2]!);
}

test("disabled controls stay legible: no opacity trick and never an accent fill", () => {
  const disabled = rulesFor(/^(?!.*:not\().*(:disabled|\[aria-disabled="true"\]|\[data-disabled\])/s);
  assert.ok(disabled.length >= 6, "expected disabled rules for buttons, inputs, selects, tabs, menu items and chips");
  for (const body of disabled) {
    assert.ok(!/\bopacity\s*:/.test(body), `disabled rule uses opacity: ${body.trim()}`);
    assert.ok(!/background[^;]*--game-accent/.test(body), `disabled rule keeps an accent fill: ${body.trim()}`);
  }
  const button = rulesFor(/^\.sc-btn:disabled,\s*\.sc-btn\[aria-disabled="true"\]$/).join("");
  assert.match(button, /background:\s*var\(--sc-bg-2\)/);
  assert.match(button, /color:\s*var\(--sc-fg-3\)/);
});

test("cards carry no one-sided accent stripes", () => {
  for (const block of ["sc-player", "sc-hero", "sc-tile"]) {
    assert.deepEqual(rulesFor(new RegExp(`^\\.${block}::before$`)), [], `${block} has no accent stripe pseudo-element`);
    const card = rulesFor(new RegExp(`^\\.${block}$`)).join("");
    assert.match(card, /border:\s*1px solid var\(--sc-line-1\)/, `${block} keeps an even hairline border`);
    // clip-path on the border box cuts the border's own anti-aliased corner pixels
    // (the ragged corners the owner saw); overflow: hidden clips inside the border.
    assert.ok(!/clip-path/.test(card), `${block} must not clip its border with clip-path`);
    assert.match(card, /overflow:\s*hidden/, `${block} clips its art inside the border`);
  }
  for (const entry of css) {
    assert.ok(!/inset\s+[1-9]px\s+0\s+0\s+var\(--(game-accent|sc-rank|sc-info|sc-positive|sc-negative|sc-warning)/.test(entry.text), `${entry.file}: coloured inset edge stripe`);
    assert.ok(!/border-(left|right|top|inline-start|block-start):\s*[2-9]px solid/.test(entry.text), `${entry.file}: thick one-sided border`);
  }
});

test("stat labels and values never truncate with an ellipsis", () => {
  for (const body of rulesFor(/^\.sc-stat__(label|value)$/)) {
    assert.ok(!/text-overflow:\s*ellipsis/.test(body));
    assert.ok(!/overflow:\s*hidden/.test(body));
  }
});

test("StatGrid container breakpoints match statGridBreakpoints", async () => {
  const { statGridBreakpoints } = await import("./lib/stat-grid.ts");
  const text = css.find((entry) => entry.file === "styles.css")!.text;
  const widths = [...text.matchAll(/@container sc-stats \(min-width: (\d+)px\)\s*\{\s*\.sc-stat-grid--planned\s*\{\s*--_cols: var\(--sc-stat-c(\d+)\)/g)].map((match) => [Number(match[1]), Number(match[2])]);
  assert.deepEqual(widths, statGridBreakpoints.slice(1).map((width, index) => [width, index + 1]));
});

test("components rendered as links keep their colour under an app link reset (`.app :where(a) { color: inherit }`)", () => {
  const guard = (selector: string) => rulesFor(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)).join("");
  assert.match(guard(".sc-btn--primary:any-link"), /color:\s*var\(--game-on-accent\)/, "primary link button keeps ink on the accent");
  assert.match(guard(".sc-btn:any-link"), /color:\s*var\(--sc-fg-1\)/);
  assert.match(guard(".sc-link:any-link"), /color:\s*var\(--game-accent\)/);
  assert.match(guard(".sc-tab:any-link"), /color:\s*var\(--sc-fg-2\)/);
  // Guards set colour only, so they never override an app's layout tweaks.
  for (const body of rulesFor(/^\.sc-[\w-]+:any-link$/)) {
    const properties = [...body.matchAll(/([\w-]+)\s*:/g)].map((match) => match[1]);
    assert.deepEqual(properties.filter((name) => name !== "color" && name !== "pointer-events"), [], body);
  }
});
