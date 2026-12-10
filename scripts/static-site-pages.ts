import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gameByShortId, type GameSiteShellId } from "../packages/site-theme/src/games.ts";
import { escapeHtml, injectDocumentHead, injectStaticBody, sitePageParts } from "../shared/site-page-html.ts";
import { siteShellRoutes, type SiteId } from "../shared/site-routes.ts";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

export const staticPagesDirectory = "pages";

type ShellManifestApp = Readonly<{
  entry: string;
  styles: readonly string[];
  themeColor: string;
  title: string;
}>;

type ShellManifest = Readonly<{
  version: 1;
  applications: Record<GameSiteShellId, ShellManifestApp>;
}>;

type ViteManifestEntry = Readonly<{
  css?: readonly string[];
  file: string;
  imports?: readonly string[];
}>;

/** Maps a site + canonical route path to its on-disk HTML file path relative to dist/. */
export function staticPageFilePath(site: SiteId, routePath: string): string {
  const suffix = routePath === "/" ? "/index.html" : `${routePath}.html`;
  return `${staticPagesDirectory}/${site}${suffix}`;
}

/** Maps a site + canonical route path to its Vercel cleanUrls route destination. */
export function staticPageDestination(site: SiteId, routePath: string): string {
  const suffix = routePath === "/" ? "" : routePath;
  return `/${staticPagesDirectory}/${site}${suffix}`;
}

function readJsonIfExists<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function collectAssets(assetsDirectory: string, urlPrefix: string, pattern: RegExp): Array<{ width: number; url: string }> {
  if (!existsSync(assetsDirectory)) return [];
  const matches: Array<{ width: number; url: string }> = [];
  for (const name of readdirSync(assetsDirectory)) {
    const match = pattern.exec(name);
    if (!match?.[1]) continue;
    matches.push({ width: Number(match[1]), url: `${urlPrefix}/${name}` });
  }
  return matches.sort((a, b) => a.width - b.width);
}

function imagePreloadTag(
  variants: readonly { width: number; url: string }[],
  options: { media?: string; sizes: string; type: string },
): string | null {
  if (!variants.length) return null;
  const srcSet = variants.map((v) => `${v.url} ${v.width}w`).join(", ");
  const mediaAttr = options.media ? ` media="${escapeHtml(options.media)}"` : "";
  return `<link rel="preload" as="image" type="${escapeHtml(options.type)}"${mediaAttr} imagesrcset="${escapeHtml(srcSet)}" imagesizes="${escapeHtml(options.sizes)}" fetchpriority="high" />`;
}

function hubDynamicPreloadTags(rootDirectory: string): string[] {
  const manifest = readJsonIfExists<Record<string, ViteManifestEntry>>(
    path.join(rootDirectory, "dist/.vite/manifest.json"),
  );
  if (!manifest) return [];
  const appEntryKey = Object.keys(manifest).find((key) => /(?:^|\/)src\/application\.tsx$/.test(key));
  if (!appEntryKey) return [];

  const jsFiles = new Set<string>();
  const cssFiles = new Set<string>();
  const visited = new Set<string>();

  const visit = (key: string) => {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = manifest[key];
    if (!entry) return;
    if (entry.file) jsFiles.add(`/${entry.file.replace(/^\/+/, "")}`);
    for (const css of entry.css ?? []) cssFiles.add(`/${css.replace(/^\/+/, "")}`);
    for (const imported of entry.imports ?? []) visit(imported);
  };
  visit(appEntryKey);

  return [
    ...[...jsFiles].map((href) => `<link rel="modulepreload" crossorigin href="${escapeHtml(href)}" />`),
    ...[...cssFiles].map((href) => `<link rel="preload" as="style" crossorigin href="${escapeHtml(href)}" />`),
  ];
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function enhanceSiteShellHtml(
  html: string,
  site: SiteId,
  routePath: string,
  rootDirectory: string,
  shellManifest: ShellManifest | null,
  hubPreloads: readonly string[],
): string {
  const extraTags: string[] = [];
  let output = html;

  if (site === "hub") {
    const assetsDir = path.join(rootDirectory, "dist/assets");
    extraTags.push(...hubPreloads);
    if (routePath === "/") {
      const mobileAvif = collectAssets(assetsDir, "/assets", /^hub-hero-mobile-(\d+)w-[^.]+-[^.]+\.avif$/);
      const wideAvif = collectAssets(assetsDir, "/assets", /^hub-hero-wide-(\d+)w-[^.]+-[^.]+\.avif$/);
      const mobileTag = imagePreloadTag(mobileAvif, {
        media: "(max-width: 639px)",
        sizes: "100vw",
        type: "image/avif",
      });
      const wideTag = imagePreloadTag(wideAvif, {
        media: "(min-width: 640px)",
        sizes: "(min-width: 1280px) 1280px, 100vw",
        type: "image/avif",
      });
      if (mobileTag) extraTags.push(mobileTag);
      if (wideTag) extraTags.push(wideTag);
    }
  } else if (shellManifest) {
    const game = gameByShortId(site);
    const appManifest = shellManifest.applications[game.shellId as GameSiteShellId];
    if (appManifest) {
      output = output
        .replace(/data-game="hub"/, `data-game="${escapeHtml(game.id)}"`)
        .replace(/<meta name="theme-color" content="[^"]*"\s*\/>/, `<meta name="theme-color" content="${escapeHtml(appManifest.themeColor)}" />`);
      if (site === "cr") {
        // Clash Royale migration is in progress; keep its Google Fonts link intact until it imports @statsconnect/site-theme/fonts.css.
        extraTags.push(
          '<link rel="preconnect" href="https://fonts.googleapis.com" />',
          '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
          '<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&amp;family=Inter:wght@400;500;600;700&amp;display=swap" rel="stylesheet" />',
        );
      }
      extraTags.push(
        `<script>window.__statsConnectShellManifest=${safeInlineJson(shellManifest)};</script>`,
        `<link rel="modulepreload" crossorigin href="${escapeHtml(appManifest.entry)}" />`,
        ...appManifest.styles.map(
          (href) => `<link rel="preload" as="style" crossorigin href="${escapeHtml(href)}" />`,
        ),
      );
      if (site === "bs" && routePath === "/") {
        const brawlPrefix = gameByShortId("bs").routePrefix;
        const bsAssetsDir = path.join(rootDirectory, `dist${brawlPrefix}/assets`);
        const heroAvif = collectAssets(bsAssetsDir, `${brawlPrefix}/assets`, /^brawl-stars-hero-(\d+)w-[^.]+-[^.]+\.avif$/);
        const heroTag = imagePreloadTag(heroAvif, {
          sizes: "(min-width: 1280px) 900px, 70vw",
          type: "image/avif",
        });
        if (heroTag) extraTags.push(heroTag);
      }
    }
  }

  if (!extraTags.length) return output;
  return output.replace(/<\/head>/i, () => `    ${extraTags.join("\n    ")}\n  </head>`);
}

/**
 * Pre-renders every static site-shell route (Hub, CR, BS) from the built
 * root shell into `dist/pages/{site}/...` so Vercel Edge CDN serves them
 * directly without invoking `/api/site-shell` or routing middleware.
 */
export function writeStaticSitePages(rootDirectory = repositoryRoot): void {
  const shell = readFileSync(path.join(rootDirectory, "dist/index.html"), "utf8");
  const shellManifest = readJsonIfExists<ShellManifest>(
    path.join(rootDirectory, "dist/application-shell-manifest.json"),
  );
  const hubPreloads = hubDynamicPreloadTags(rootDirectory);

  const writePage = (filePathRelativeToDist: string, html: string) => {
    const filePath = path.join(rootDirectory, "dist", filePathRelativeToDist.replace(/^\/+/, ""));
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, html, "utf8");
  };

  writePage(
    staticPageFilePath("hub", "/"),
    enhanceSiteShellHtml(shell, "hub", "/", rootDirectory, shellManifest, hubPreloads),
  );

  for (const site of ["cr", "bs", "hub"] as const) {
    for (const route of siteShellRoutes(site)) {
      const parts = sitePageParts(site, route.path);
      if (!parts) throw new Error(`Missing static site page parts for ${site}:${route.path}`);
      const withHead = injectDocumentHead(shell, parts.tags);
      const enhanced = enhanceSiteShellHtml(withHead, site, route.path, rootDirectory, shellManifest, hubPreloads);
      const html = parts.body ? injectStaticBody(enhanced, parts.body) : enhanced;
      writePage(staticPageFilePath(site, route.path), html);
    }
  }
}
