import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const distDirectory = path.join(repositoryRoot, "dist");
const hasUnifiedBuild = existsSync(path.join(distDirectory, "application-shell-manifest.json"));

type ViteManifestEntry = Readonly<{
  css?: readonly string[];
  file: string;
  imports?: readonly string[];
}>;

type ViteManifest = Readonly<Record<string, ViteManifestEntry>>;

const KIB = 1024;

/**
 * Per-app bundle and hero asset budgets. Kept tight enough to catch accidental
 * regressions (e.g. re-coupling Hub into Game Sites, bundling all locales, or
 * shipping unoptimized source art) with ~15% headroom for normal feature work.
 */
const BUDGETS = {
  hubShellJsGzip: 10 * KIB,
  hubShellCssGzip: 0,
  hubAppJsGzip: 210 * KIB,
  hubAppCssGzip: 28 * KIB,
  hubHeroMobileAvif: 80 * KIB,
  hubHeroWideAvif: 85 * KIB,
  brawlEntryJsGzip: 220 * KIB,
  brawlEntryCssGzip: 32 * KIB,
  brawlHero800Avif: 40 * KIB,
  brawlHero1280Avif: 68 * KIB,
  // Clash Royale is mid-migration; tighten once vendor-charts is split and CR scopes site-theme.
  clashEntryJsGzip: 330 * KIB,
  clashEntryCssGzip: 68 * KIB,
} as const;

function gzipSize(filePath: string): number {
  return zlib.gzipSync(readFileSync(filePath), { level: 6 }).length;
}

function formatKiB(bytes: number): string {
  return `${(bytes / KIB).toFixed(2)} KiB`;
}

function assertUnderBudget(label: string, actualBytes: number, budgetBytes: number): void {
  assert.ok(
    actualBytes <= budgetBytes,
    `${label} exceeded budget: ${formatKiB(actualBytes)} > ${formatKiB(budgetBytes)} (+${formatKiB(actualBytes - budgetBytes)})`,
  );
}

function collectEntryGraph(appDir: string, entryKey: string): { jsFiles: string[]; cssFiles: string[] } {
  const manifestPath = path.join(appDir, ".vite/manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as ViteManifest;
  assert.ok(manifest[entryKey], `Missing manifest entry "${entryKey}" in ${manifestPath}`);

  const visited = new Set<string>();
  const jsFiles = new Set<string>();
  const cssFiles = new Set<string>();

  const visit = (key: string) => {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = manifest[key];
    if (!entry) return;
    if (entry.file) jsFiles.add(entry.file);
    for (const css of entry.css ?? []) cssFiles.add(css);
    for (const imported of entry.imports ?? []) visit(imported);
  };

  visit(entryKey);
  return { jsFiles: [...jsFiles], cssFiles: [...cssFiles] };
}

function sumGzip(appDir: string, relativeFiles: readonly string[]): number {
  return relativeFiles.reduce((total, rel) => total + gzipSize(path.join(appDir, rel)), 0);
}

test("Hub bootstrap shell stays lightweight so Game Sites never download Hub bundles", (context) => {
  if (!hasUnifiedBuild) {
    context.skip("dist/ has not been built yet; run pnpm build to verify bundle budgets");
    return;
  }

  const shell = collectEntryGraph(distDirectory, "index.html");
  assertUnderBudget("Hub bootstrap shell entry JS (gzip)", sumGzip(distDirectory, shell.jsFiles), BUDGETS.hubShellJsGzip);
  assertUnderBudget("Hub bootstrap shell entry CSS (gzip)", sumGzip(distDirectory, shell.cssFiles), BUDGETS.hubShellCssGzip);

  const manifest = JSON.parse(readFileSync(path.join(distDirectory, ".vite/manifest.json"), "utf8")) as ViteManifest;
  const appKey = Object.keys(manifest).find((key) => /(?:^|\/)src\/application\.tsx$/.test(key));
  assert.ok(appKey, "Hub dynamic application entry missing from dist/.vite/manifest.json");
  const app = collectEntryGraph(distDirectory, appKey);
  assertUnderBudget("Hub application JS (gzip)", sumGzip(distDirectory, app.jsFiles), BUDGETS.hubAppJsGzip);
  assertUnderBudget("Hub application CSS (gzip)", sumGzip(distDirectory, app.cssFiles), BUDGETS.hubAppCssGzip);
});

test("Brawl Stars entry JS/CSS stay within budget and exclude Three.js", (context) => {
  if (!hasUnifiedBuild) {
    context.skip("dist/ has not been built yet; run pnpm build to verify bundle budgets");
    return;
  }

  const bsDir = path.join(distDirectory, "brawl-stars");
  const entry = collectEntryGraph(bsDir, "index.html");
  assertUnderBudget("Brawl Stars entry JS (gzip)", sumGzip(bsDir, entry.jsFiles), BUDGETS.brawlEntryJsGzip);
  assertUnderBudget("Brawl Stars entry CSS (gzip)", sumGzip(bsDir, entry.cssFiles), BUDGETS.brawlEntryCssGzip);
  assert.equal(
    entry.jsFiles.some((file) => file.includes("vendor-three")),
    false,
    "Three.js must stay dynamically imported on the 3D brawler viewer route, never in static entry",
  );
});

test("Clash Royale entry JS/CSS stay within migration budget", (context) => {
  if (!hasUnifiedBuild) {
    context.skip("dist/ has not been built yet; run pnpm build to verify bundle budgets");
    return;
  }

  const crDir = path.join(distDirectory, "clash-royale");
  const entry = collectEntryGraph(crDir, "index.html");
  assertUnderBudget("Clash Royale entry JS (gzip)", sumGzip(crDir, entry.jsFiles), BUDGETS.clashEntryJsGzip);
  assertUnderBudget("Clash Royale entry CSS (gzip)", sumGzip(crDir, entry.cssFiles), BUDGETS.clashEntryCssGzip);
});

test("Hero images stay within byte budgets and apps only emit scoped theme assets", (context) => {
  if (!hasUnifiedBuild) {
    context.skip("dist/ has not been built yet; run pnpm build to verify bundle budgets");
    return;
  }

  const hubAssets = readdirSync(path.join(distDirectory, "assets"));
  const bsAssets = readdirSync(path.join(distDirectory, "brawl-stars/assets"));

  const hubMobileAvifs = hubAssets.filter((name) => /^hub-hero-mobile-\d+w-.*\.avif$/.test(name));
  const hubWideAvifs = hubAssets.filter((name) => /^hub-hero-wide-\d+w-.*\.avif$/.test(name));
  assert.ok(hubMobileAvifs.length > 0, "Hub mobile hero AVIF variants must be emitted");
  assert.ok(hubWideAvifs.length > 0, "Hub wide hero AVIF variants must be emitted");
  for (const name of hubMobileAvifs) {
    assertUnderBudget(`Hub ${name}`, statSync(path.join(distDirectory, "assets", name)).size, BUDGETS.hubHeroMobileAvif);
  }
  for (const name of hubWideAvifs) {
    assertUnderBudget(`Hub ${name}`, statSync(path.join(distDirectory, "assets", name)).size, BUDGETS.hubHeroWideAvif);
  }

  const forbiddenInHub = hubAssets.filter((name) =>
    /^(?:brawl-stars-hero|clash-royale-hero|.*-bust-|TotalBlackVF|supercell-webfont)/.test(name),
  );
  assert.deepEqual(forbiddenInHub, [], `Hub emitted unreferenced game assets: ${forbiddenInHub.join(", ")}`);

  const bsHero800 = bsAssets.find((name) => /^brawl-stars-hero-800w-.*\.avif$/.test(name));
  const bsHero1280 = bsAssets.find((name) => /^brawl-stars-hero-1280w-.*\.avif$/.test(name));
  assert.ok(bsHero800, "Brawl Stars 800w hero AVIF must be emitted");
  assert.ok(bsHero1280, "Brawl Stars 1280w hero AVIF must be emitted");
  assertUnderBudget(`Brawl ${bsHero800}`, statSync(path.join(distDirectory, "brawl-stars/assets", bsHero800)).size, BUDGETS.brawlHero800Avif);
  assertUnderBudget(`Brawl ${bsHero1280}`, statSync(path.join(distDirectory, "brawl-stars/assets", bsHero1280)).size, BUDGETS.brawlHero1280Avif);

  const forbiddenInBs = bsAssets.filter((name) =>
    /^(?:hub-hero|clash-royale-|supercell-webfont)/.test(name),
  );
  assert.deepEqual(forbiddenInBs, [], `Brawl Stars emitted unreferenced cross-game assets: ${forbiddenInBs.join(", ")}`);

  const hubHtml = readFileSync(path.join(distDirectory, "pages/hub/index.html"), "utf8");
  const bsHtml = readFileSync(path.join(distDirectory, "pages/bs/index.html"), "utf8");
  assert.match(hubHtml, /<link rel="preload" as="image"[^>]+fetchpriority="high"/, "Hub landing HTML must preload LCP hero image");
  assert.match(bsHtml, /<link rel="preload" as="image"[^>]+fetchpriority="high"/, "Brawl landing HTML must preload LCP hero image");
});
