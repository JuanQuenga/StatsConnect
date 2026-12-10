import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Phase 3 ratchet (docs/unified-network-architecture.md): the legacy
 * stylesheets may only shrink. When a route moves to the Network Shell, its
 * legacy rules are deleted in the same change; lower these ceilings to the new
 * counts then. Phase 3 is done when every legacy stylesheet is gone.
 */
const ceilings = {
  "styles/globals.css": 2930,
  "styles/arena.css": 687,
  "styles/legacy-unlayered.css": 15,
  "styles/activity.css": 0,
  cssModules: 673,
} as const;

const src = fileURLToPath(new URL("../", import.meta.url));

function lines(file: string): number {
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").length : 0;
}

function files(directory: string, match: (name: string) => boolean): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return files(file, match);
    return match(name) ? [file] : [];
  });
}

test("legacy stylesheets only shrink", () => {
  for (const [file, ceiling] of Object.entries(ceilings)) {
    if (file === "cssModules") continue;
    const count = lines(path.join(src, file));
    assert.ok(count <= ceiling, `${file} grew to ${count} lines (ceiling ${ceiling}). Put new styles in network.css on --sc-*/--game-* tokens.`);
  }
  const modules = files(src, (name) => name.endsWith(".module.css")).reduce((total, file) => total + lines(file), 0);
  assert.ok(modules <= ceilings.cssModules, `CSS modules grew to ${modules} lines (ceiling ${ceilings.cssModules}).`);
});

// Network Shell code (migrated routes) stays on tokens: no colour literals and
// no game font outside the wordmark token.
const shellSources = [
  ...files(path.join(src, "features"), (name) => /\.(tsx?|css)$/.test(name)),
  ...files(path.join(src, "components/network"), (name) => /\.(tsx?|css)$/.test(name)),
  path.join(src, "styles/network.css"),
];

test("Network Shell routes use tokens, not colour literals", () => {
  const offenders: string[] = [];
  for (const file of shellSources) {
    const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of text.match(/#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?)\(/gi) ?? []) {
      offenders.push(`${path.relative(src, file)}: ${match}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("Network Shell routes never set the Supercell font or a text shadow", () => {
  for (const file of shellSources) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /Supercell Magic|--font-display\b|text-shadow:(?!\s*none)|text-stroke/, path.relative(src, file));
  }
});
