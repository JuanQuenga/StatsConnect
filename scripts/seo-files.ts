import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dynamicSitemapPaths, robotsExcludedPaths, siteOrigin, siteRoutes, type SiteId } from "../shared/site-routes.ts";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

export const seoDirectory = "seo";

const sites: readonly SiteId[] = ["hub", "bs", "cr"];

/** Path of a site's own sitemap: `/sitemap-hub.xml` for the Hub, `/<game>/sitemap.xml` for a Game Site. */
export function siteSitemapUrl(site: SiteId): string {
  return site === "hub" ? `${siteOrigin("hub")}/sitemap-hub.xml` : `${siteOrigin(site)}/sitemap.xml`;
}

/**
 * Crawl-control files for the one public origin. Every site lives under
 * statsconnect.app, so there is one robots.txt and one sitemap index; each
 * site's sitemap sits inside its own path so it may list that path's URLs.
 * The files live under dist/seo and vercel.json maps the public paths to them
 * — no static file may exist at dist/robots.txt or dist/sitemap.xml.
 */
export function buildRobotsTxt(): string {
  const disallow = sites.flatMap((site) => {
    const prefix = siteOrigin(site).slice(siteOrigin("hub").length);
    return robotsExcludedPaths.map((excluded) => `Disallow: ${prefix}${excluded}`);
  });
  // Dynamic per-player and per-clan URLs are noindex and have unbounded tag
  // graphs (25 battle opponents + 50 clan members per page). Keep the static
  // lookup/search entrypoints crawlable while blocking per-tag spidering.
  const dynamicProfileRules = [
    "Allow: /clash-royale/clans/search",
    "Disallow: /clash-royale/players/",
    "Disallow: /clash-royale/clans/",
    "Disallow: /brawl-stars/players?",
    "Disallow: /brawl-stars/clubs?",
  ];
  const lines = ["User-agent: *", "Allow: /", ...disallow, ...dynamicProfileRules, "", `Sitemap: ${siteOrigin("hub")}/sitemap.xml`, ""];
  return lines.join("\n");
}

export function buildSitemapIndex(): string {
  const sitemaps = sites.flatMap((site) => [siteSitemapUrl(site), ...dynamicSitemapPaths[site].map((entry) => `${siteOrigin(site)}${entry}`)]);
  const entries = sitemaps.map((loc) => `  <sitemap><loc>${loc}</loc></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</sitemapindex>\n`;
}

export function buildSitemapXml(site: SiteId): string {
  const origin = siteOrigin(site);
  const entries = siteRoutes(site)
    .map((route) => `  <url><loc>${origin}${route.path}</loc></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

export function writeSeoFiles(rootDirectory = repositoryRoot): void {
  const target = path.join(rootDirectory, "dist", seoDirectory);
  mkdirSync(target, { recursive: true });
  writeFileSync(path.join(target, "robots.txt"), buildRobotsTxt(), "utf8");
  writeFileSync(path.join(target, "sitemap-index.xml"), buildSitemapIndex(), "utf8");
  for (const site of sites) {
    writeFileSync(path.join(target, `sitemap-${site}.xml`), buildSitemapXml(site), "utf8");
  }
}
