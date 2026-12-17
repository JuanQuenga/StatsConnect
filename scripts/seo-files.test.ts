import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildRobotsTxt, buildSitemapIndex, buildSitemapXml, seoDirectory, siteSitemapUrl, writeSeoFiles } from "./seo-files.ts";
import { staticPageDestination } from "./static-site-pages.ts";
import { hubDocumentPaths, hubRoutes, robotsExcludedPaths, siteOrigin, siteRoutes, siteShellRoutes, type SiteId } from "../shared/site-routes.ts";
import { gameSites, hubGame } from "../packages/site-theme/src/games.ts";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

type VercelRewrite = {
  destination: string;
  has?: Array<{ type: string; key?: string; value?: string }>;
  source: string;
};

type VercelHeaderRule = {
  has?: Array<{ type: string; key?: string; value?: string }>;
  headers: Array<{ key: string; value: string }>;
  source: string;
};

type VercelConfiguration = {
  cleanUrls: boolean;
  headers: VercelHeaderRule[];
  redirects: Array<{ destination?: string; source: string; has?: Array<{ type: string; value?: string }>; permanent?: boolean }>;
  rewrites: VercelRewrite[];
};

const onHost = (rule: { has?: Array<{ type: string; value?: string }> }, host: string): boolean =>
  rule.has?.some((condition) => condition.type === "host" && condition.value === host) === true;

async function readVercelConfiguration(): Promise<VercelConfiguration> {
  return JSON.parse(await readFile(path.join(repositoryRoot, "vercel.json"), "utf8")) as VercelConfiguration;
}

/** Minimal escaping matching the head tags hand-written into the document pages. */
const asHtmlText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

test("robots.txt allows crawling except each site's exclusions and advertises the sitemap index", () => {
  const robots = buildRobotsTxt();
  assert.equal(robots.startsWith("User-agent: *\nAllow: /\n"), true);
  for (const prefix of ["", ...gameSites.map((game) => game.routePrefix)]) {
    for (const excluded of robotsExcludedPaths) {
      assert.equal(robots.includes(`Disallow: ${prefix}${excluded}\n`), true, `${prefix}${excluded}`);
    }
  }
  assert.equal(robots.includes("Allow: /clash-royale/clans/search\n"), true);
  assert.equal(robots.includes("Disallow: /clash-royale/players/\n"), true);
  assert.equal(robots.includes("Disallow: /clash-royale/clans/\n"), true);
  assert.equal(robots.includes("Disallow: /brawl-stars/players?\n"), true);
  assert.equal(robots.includes("Disallow: /brawl-stars/clubs?\n"), true);
  assert.equal(robots.includes(`\nSitemap: ${hubGame.origin}/sitemap.xml\n`), true);
});

test("the sitemap index lists each site's sitemap inside that site's own path", () => {
  const index = buildSitemapIndex();
  const locations = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
  assert.deepEqual(locations, [
    `${hubGame.origin}/sitemap-hub.xml`,
    `${hubGame.origin}/brawl-stars/sitemap.xml`,
    `${hubGame.origin}/brawl-stars/sitemap-brawlers.xml`,
    `${hubGame.origin}/clash-royale/sitemap.xml`,
  ]);
  for (const site of ["bs", "cr"] as const) assert.ok(siteSitemapUrl(site).startsWith(`${siteOrigin(site)}/`), site);
});

test("sitemaps list every inventory route exactly once and omit retired guides", () => {
  for (const site of ["hub", "cr", "bs"] as const) {
    const sitemap = buildSitemapXml(site);
    assert.equal(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset'), true, site);
    const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
    assert.deepEqual(locations, siteRoutes(site).map((route) => `${siteOrigin(site)}${route.path}`), site);
    assert.equal(new Set(locations).size, locations.length, site);
  }
  assert.equal(buildSitemapXml("cr").includes("/guides"), false);
});

test("sitemap URLs are final URLs: no trailing slash, .html, client launcher, or vercel.json redirect", async () => {
  const redirects = (await readVercelConfiguration()).redirects;
  const redirectSources = new Set(redirects.filter((redirect) => !redirect.has).map((redirect) => redirect.source));
  for (const site of ["hub", "cr", "bs"] as const) {
    const prefix = siteOrigin(site).slice(hubGame.origin.length);
    for (const { path: routePath } of siteRoutes(site)) {
      assert.equal(routePath !== "/" && routePath.endsWith("/"), false, `${site}${routePath} trailing slash`);
      assert.equal(routePath.endsWith(".html"), false, `${site}${routePath} .html`);
      assert.equal(/^\/(?:games|launch|cr|bs|brawlstars|clashroyale)(?:\/|$)/.test(routePath), false, `${site}${routePath} redirects`);
      const publicPath = `${prefix}${routePath === "/" && prefix ? "" : routePath}`;
      assert.equal(redirectSources.has(publicPath), false, `${publicPath} is a redirect source`);
    }
  }
});

test("the unified build writes robots.txt, the sitemap index and one sitemap per site, and no shadowing files", async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "statsconnect-seo-"));
  context.after(() => rm(root, { force: true, recursive: true }));
  writeSeoFiles(root);
  assert.equal(await readFile(path.join(root, "dist", seoDirectory, "robots.txt"), "utf8"), buildRobotsTxt());
  assert.equal(await readFile(path.join(root, "dist", seoDirectory, "sitemap-index.xml"), "utf8"), buildSitemapIndex());
  for (const site of ["hub", "cr", "bs"] as const) {
    assert.equal(await readFile(path.join(root, "dist", seoDirectory, `sitemap-${site}.xml`), "utf8"), buildSitemapXml(site));
  }
  // A static file at either path would shadow the vercel.json rewrites.
  await assert.rejects(access(path.join(root, "dist", "robots.txt")));
  await assert.rejects(access(path.join(root, "dist", "sitemap.xml")));
});

test("vercel.json serves every inventory route through its pre-rendered static page per host", async () => {
  const vercel = await readVercelConfiguration();
  assert.equal(vercel.cleanUrls, true);
  // Every Hub route is the shell home, a static document page, or a site-shell route.
  assert.deepEqual(
    hubRoutes.map((route) => route.path).filter((routePath) => routePath !== "/" && !hubDocumentPaths.includes(routePath)),
    siteShellRoutes("hub").map((route) => route.path),
  );
  for (const site of ["cr", "bs", "hub"] as const) {
    const prefix = siteOrigin(site).slice(hubGame.origin.length);
    for (const route of siteShellRoutes(site)) {
      const source = `${prefix}${route.path === "/" && prefix ? "" : route.path}`;
      const match = vercel.rewrites.find((rewrite) =>
        rewrite.source === source && rewrite.destination === staticPageDestination(site, route.path) && !rewrite.has,
      );
      assert.ok(match, `${source} is missing its static page rewrite`);
    }
  }
  // The bot-gated Brawl profile rewrite must precede the static players rewrite for the same path.
  const indexOfTaggedProfiles = vercel.rewrites.findIndex((rewrite) =>
    rewrite.destination === "/api/profile-preview?game=bs&tag=:playerTag");
  const indexOfShellProfiles = vercel.rewrites.findIndex((rewrite) =>
    rewrite.source === "/brawl-stars/players" && rewrite.destination === staticPageDestination("bs", "/players"));
  assert.ok(indexOfTaggedProfiles >= 0 && indexOfShellProfiles > indexOfTaggedProfiles);
});

test("robots.txt, the sitemap index and each site's sitemap are served from their public paths", async () => {
  const vercel = await readVercelConfiguration();
  const expected: Array<[string, string]> = [
    ["/robots.txt", "/seo/robots.txt"],
    ["/sitemap.xml", "/seo/sitemap-index.xml"],
    ["/sitemap-hub.xml", "/seo/sitemap-hub.xml"],
    ...gameSites.map((game): [string, string] => [`${game.routePrefix}/sitemap.xml`, `/seo/sitemap-${game.shortId}.xml`]),
  ];
  for (const [source, destination] of expected) {
    const match = vercel.rewrites.find((rewrite) => rewrite.source === source && rewrite.destination === destination);
    assert.ok(match, `${source} → ${destination}`);
    assert.equal(match.has, undefined, `${source} is unconditional`);
  }
});

const hubDocumentPages = hubDocumentPaths.map((documentPath) => ({ file: `${documentPath.slice(1)}.html`, path: documentPath }));

test("hub document pages carry the exact inventory titles, descriptions, and canonical URLs", async () => {
  for (const page of hubDocumentPages) {
    const route = hubRoutes.find((candidate) => candidate.path === page.path);
    assert.ok(route, page.file);
    const html = await readFile(path.join(repositoryRoot, "apps/statsconnect/public", page.file), "utf8");
    assert.equal(html.includes(`<title>${asHtmlText(route.title)}</title>`), true, `${page.file} title`);
    assert.equal(
      html.includes(`<meta name="description" content="${asHtmlText(route.description)}" />`),
      true,
      `${page.file} description`,
    );
    assert.equal(html.includes(`<link rel="canonical" href="${siteOrigin("hub")}${route.path}" />`), true, `${page.file} canonical`);
    for (const other of hubDocumentPages.filter((candidate) => candidate.path !== page.path)) {
      assert.equal(html.includes(`href="${other.path}"`), true, `${page.file} links to ${other.path}`);
    }
  }
});

test("vercel.json serves every registered Game Site under its path and retires its old homes", async () => {
  // vercel.json cannot import the game registry, so this test is what keeps it in step with games.ts.
  const vercel = await readVercelConfiguration();
  const catchAll = vercel.rewrites.findIndex((rewrite) => !rewrite.has && rewrite.source === "/:path*");
  for (const game of gameSites) {
    const { routePrefix, shortId, legacyHosts, legacyRoutePrefixes } = game;
    const label = game.id;

    // The Game Site's path serves its pages, ahead of the Hub catch-all.
    for (const source of [routePrefix, `${routePrefix}/:path*`]) {
      const index = vercel.rewrites.findIndex((rewrite) => !rewrite.has && rewrite.source === source && rewrite.destination === `/pages/${shortId}`);
      assert.ok(index >= 0, `${label}: ${source} rewrite`);
      assert.ok(index < catchAll, `${label}: ${source} must precede the Hub catch-all`);
    }

    // Each retired subdomain sends every page to the same page under the path.
    for (const host of legacyHosts) {
      const home = vercel.redirects.find((redirect) => redirect.source === "/" && onHost(redirect, host));
      assert.equal(home?.destination, `${hubGame.origin}${routePrefix}`, `${label}: ${host} home redirect`);
      assert.equal(home?.permanent, true);
      const pages = vercel.redirects.find((redirect) => redirect.source.startsWith("/:path(") && onHost(redirect, host));
      assert.equal(pages?.destination, `${hubGame.origin}${routePrefix}/:path`, `${label}: ${host} page redirect`);
      assert.equal(pages?.permanent, true);
    }

    // Each retired path prefix redirects permanently to the new one.
    for (const old of legacyRoutePrefixes) {
      assert.ok(vercel.redirects.some((redirect) => redirect.source === old && redirect.destination === routePrefix && redirect.permanent), `${label}: ${old} redirect`);
      assert.ok(vercel.redirects.some((redirect) => redirect.source === `${old}/:path*` && redirect.destination === `${routePrefix}/:path*` && redirect.permanent), `${label}: ${old}/* redirect`);
    }

    // The beta area stays out of search indexes.
    const beta = vercel.headers.find((header) => header.source === `${routePrefix}/beta` && !header.has);
    assert.ok(beta?.headers.some((header) => header.key === "X-Robots-Tag" && header.value === "noindex, nofollow"), `${label}: beta noindex header`);
  }

  // Host conditions only ever name a host that redirects to the one origin.
  const redirectedHosts = new Set(
    vercel.redirects
      .filter((redirect) => redirect.destination?.startsWith(`${hubGame.origin}/`))
      .flatMap((redirect) => redirect.has?.filter((condition) => condition.type === "host").map((condition) => condition.value) ?? []),
  );
  for (const rule of [...vercel.redirects, ...vercel.rewrites, ...vercel.headers]) {
    for (const condition of rule.has ?? []) {
      if (condition.type !== "host" || !condition.value) continue;
      assert.ok(redirectedHosts.has(condition.value), `${rule.source} is conditioned on ${condition.value}, which does not redirect to ${hubGame.origin}`);
    }
  }
});
