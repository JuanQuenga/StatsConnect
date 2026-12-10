import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("./site-navigation.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Declarations of every top-level or nested rule whose selector list matches `selector`. */
function rulesFor(selector: RegExp): string[] {
  return [...css.matchAll(/(?<=^|[{}])\s*([^{}@][^{}]*?)\s*\{([^{}]*)\}/g)].filter((match) => selector.test(match[1]!.trim())).map((match) => match[2]!);
}

test("nav rows share the page container: 1280px box with the page gutters", () => {
  const inner = rulesFor(/^\.sc-nav__network-inner,\s*\.sc-nav__inner$/).join("");
  assert.match(inner, /max-width:\s*var\(--sc-page-width\)/);
  assert.match(inner, /padding-inline:\s*var\(--sc-nav-gutter\)/);
  const gutters = rulesFor(/^:root,\s*\.sc-nav$/).join("") + css;
  for (const token of ["--sc-gutter-mobile", "--sc-gutter-tablet", "--sc-gutter-desktop"]) {
    assert.match(gutters, new RegExp(`--sc-nav-gutter:\\s*var\\(${token}\\)`), `gutter follows ${token}`);
  }
  // Same breakpoints as .sc-page.
  assert.match(css, /@media \(min-width: 640px\) \{\s*:root,\s*\.sc-nav \{ --sc-nav-gutter: var\(--sc-gutter-tablet\); \}/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*:root,\s*\.sc-nav \{ --sc-nav-gutter: var\(--sc-gutter-desktop\); \}/);
});

test("nav links keep their colour under an app link reset", () => {
  assert.match(rulesFor(/^\.sc-nav__link:any-link$/).join(""), /color:\s*var\(--sc-fg-2\)/);
  assert.match(rulesFor(/^\.sc-nav__switcher-link:any-link$/).join(""), /color:\s*var\(--sc-fg-2\)/);
});
