import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildRobotsTxt, buildSitemapXml, seoDirectory, writeSeoFiles } from "./seo-files.ts";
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

const onHost = (rule: { has?: Array<{ type: string; value?: string }> }, host: string) =>
  rule.has?.some((condition) => condition.type === "host" && condition.value === host) === true;

async function readVercelConfiguration(): Promise<VercelConfiguration> {
  return JSON.parse(await readFile(path.join(repositoryRoot, "vercel.json"), "utf8")) as VercelConfiguration;
}

/** Minimal escaping matching the head tags hand-written into the document pages. */
const asHtmlText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

test("robots files allow crawling except the shared exclusions and advertise the per-host sitemap", () => {
  for (const site of ["hub", "cr", "bs"] as const) {
    const robots = buildRobotsTxt(site);
    assert.equal(robots.startsWith("User-agent: *\nAllow: /\n"), true, site);
    for (const excluded of robotsExcludedPaths) {
      assert.equal(robots.includes(`Disallow: ${excluded}\n`), true, `${site} ${excluded}`);
    }
    assert.equal(robots.includes(`\nSitemap: ${siteOrigin(site)}/sitemap.xml\n`), true, site);
  }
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
  for (const site of ["hub", "cr", "bs"] as const) {
    const host = new URL(siteOrigin(site)).host;
    const redirectSources = new Set(
      redirects
        .filter((redirect) => !redirect.has || redirect.has.some((condition) => condition.type === "host" && condition.value === host))
        .map((redirect) => redirect.source),
    );
    for (const { path: routePath } of siteRoutes(site)) {
      assert.equal(routePath !== "/" && routePath.endsWith("/"), false, `${site}${routePath} trailing slash`);
      assert.equal(routePath.endsWith(".html"), false, `${site}${routePath} .html`);
      assert.equal(/^\/(?:games|launch|cr|bs)(?:\/|$)/.test(routePath), false, `${site}${routePath} redirects`);
      assert.equal(redirectSources.has(routePath), false, `${site}${routePath} is a redirect source`);
    }
  }
});

test("the unified build writes one robots and sitemap variant per host and no shadowing files", async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "statsconnect-seo-"));
  context.after(() => rm(root, { force: true, recursive: true }));
  writeSeoFiles(root);
  for (const site of ["hub", "cr", "bs"] as const) {
    assert.equal(
      await readFile(path.join(root, "dist", seoDirectory, `robots-${site}.txt`), "utf8"),
      buildRobotsTxt(site),
    );
    assert.equal(
      await readFile(path.join(root, "dist", seoDirectory, `sitemap-${site}.xml`), "utf8"),
      buildSitemapXml(site),
    );
  }
  // A static file at either path would shadow the host-conditioned rewrites.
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
    for (const route of siteShellRoutes(site)) {
      const match = vercel.rewrites.find((rewrite) =>
        rewrite.source === route.path
        && rewrite.destination === staticPageDestination(site, route.path)
        && rewrite.has?.some((condition) => condition.type === "host" && condition.value === new URL(siteOrigin(site)).host),
      );
      assert.ok(match, `${site}${route.path} is missing its static page rewrite`);
    }
  }
  // The bot-gated Brawl profile rewrite must precede the static /players rewrite for the same path.
  const indexOfTaggedProfiles = vercel.rewrites.findIndex((rewrite) =>
    rewrite.destination === "/api/profile-preview?game=bs&tag=:playerTag"
    && rewrite.has?.some((condition) => condition.type === "host"));
  const indexOfShellProfiles = vercel.rewrites.findIndex((rewrite) =>
    rewrite.source === "/players" && rewrite.destination === staticPageDestination("bs", "/players"));
  assert.ok(indexOfTaggedProfiles >= 0 && indexOfShellProfiles > indexOfTaggedProfiles);
});

test("per-host robots and sitemap rewrites point at the generated variants with a hub fallback", async () => {
  const vercel = await readVercelConfiguration();
  const rewriteFor = (source: string, site: SiteId) => {
    const file = source.slice(1).replace(".", `-${site}.`);
    const match = vercel.rewrites.find((rewrite) => rewrite.source === source && rewrite.destination === `/seo/${file}`);
    assert.ok(match, `${source} → /seo/${file}`);
    if (site === "hub") {
      assert.equal(match.has, undefined, `${source} hub variant must be the unconditional fallback`);
    } else {
      assert.equal(
        match.has?.some((condition) => condition.type === "host" && condition.value === `${site}.statsconnect.app`),
        true,
        `${source} ${site}`,
      );
    }
  };
  for (const source of ["/robots.txt", "/sitemap.xml"]) {
    for (const site of ["hub", "cr", "bs"] as const) rewriteFor(source, site);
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

test("vercel.json has the host-qualified rules for every registered Game Site", async () => {
  // vercel.json cannot import the game registry, so this test is what keeps it in step with games.ts.
  const vercel = await readVercelConfiguration();
  const lastHostedRewrite = (host: string) =>
    vercel.rewrites.reduce((last, rewrite, index) => (onHost(rewrite, host) ? index : last), -1);
  for (const game of gameSites) {
    const { host, origin, routePrefix, shortId } = game;
    const label = `${game.id} (${host})`;

    // The Hub host sends the legacy path prefix to the Game Site's own host.
    const prefixRedirect = vercel.redirects.find((redirect) => redirect.source === routePrefix && onHost(redirect, hubGame.host));
    assert.equal(prefixRedirect?.destination, `${origin}/`, `${label}: ${hubGame.host}${routePrefix} redirect`);
    assert.equal(prefixRedirect?.permanent, true, `${label}: ${hubGame.host}${routePrefix} redirect is permanent`);
    const pathRedirect = vercel.redirects.find((redirect) =>
      redirect.source.startsWith(`${routePrefix}/:path(`) && onHost(redirect, hubGame.host));
    assert.equal(pathRedirect?.destination, `${origin}/:path`, `${label}: ${hubGame.host}${routePrefix}/* redirect`);
    assert.match(pathRedirect?.source ?? "", /\(\?!assets\//, `${label}: ${routePrefix}/* redirect must leave built assets alone`);

    // The Game Site host serves its own crawl files, home page and SPA fallback.
    const rewriteTo = (source: string, destination: string) =>
      vercel.rewrites.findIndex((rewrite) => rewrite.source === source && rewrite.destination === destination && onHost(rewrite, host));
    assert.ok(rewriteTo("/robots.txt", `/seo/robots-${shortId}.txt`) >= 0, `${label}: robots.txt rewrite`);
    assert.ok(rewriteTo("/sitemap.xml", `/seo/sitemap-${shortId}.xml`) >= 0, `${label}: sitemap.xml rewrite`);
    assert.ok(rewriteTo("/", `/pages/${shortId}`) >= 0, `${label}: home rewrite`);
    const fallback = rewriteTo("/:path*", `/pages/${shortId}`);
    assert.ok(fallback >= 0, `${label}: catch-all rewrite`);
    assert.equal(fallback, lastHostedRewrite(host), `${label}: catch-all must be the host's last rewrite`);

    // Path-prefixed fallbacks keep preview deployments (one host) working.
    for (const source of [routePrefix, `${routePrefix}/:path*`]) {
      assert.ok(
        vercel.rewrites.some((rewrite) => !rewrite.has && rewrite.source === source && rewrite.destination === `/pages/${shortId}`),
        `${label}: ${source} preview rewrite`,
      );
    }
    assert.ok(
      vercel.rewrites.findIndex((rewrite) => !rewrite.has && rewrite.source === "/:path*")
        > vercel.rewrites.findIndex((rewrite) => !rewrite.has && rewrite.source === `${routePrefix}/:path*`),
      `${label}: ${routePrefix}/:path* preview rewrite must precede the Hub catch-all`,
    );

    // The beta area stays out of search indexes on the host and under the prefix.
    for (const rule of [
      vercel.headers.find((header) => header.source === "/beta" && onHost(header, host)),
      vercel.headers.find((header) => header.source === `${routePrefix}/beta` && !header.has),
    ]) {
      assert.ok(
        rule?.headers.some((header) => header.key === "X-Robots-Tag" && header.value === "noindex, nofollow"),
        `${label}: beta noindex header`,
      );
    }
  }

  // Every host-conditioned rule names the Hub, a registered Game Site, or a legacy host redirected to the Hub.
  const registeredHosts = new Set<string>([hubGame.host, ...gameSites.map((game) => game.host)]);
  const legacyHosts = new Set(
    vercel.redirects
      .filter((redirect) => redirect.destination?.startsWith(`${hubGame.origin}/`))
      .flatMap((redirect) => redirect.has?.filter((condition) => condition.type === "host").map((condition) => condition.value) ?? []),
  );
  for (const rule of [...vercel.redirects, ...vercel.rewrites, ...vercel.headers]) {
    for (const condition of rule.has ?? []) {
      if (condition.type !== "host" || !condition.value) continue;
      assert.ok(
        registeredHosts.has(condition.value) || legacyHosts.has(condition.value),
        `${rule.source} is conditioned on unregistered host ${condition.value}`,
      );
    }
  }
});
