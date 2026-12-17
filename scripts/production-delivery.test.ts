import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  applicationShellManifestPath,
  deliveryApps,
  hasBackendChanges,
  planVercelRelease,
  publicAppOrigin,
  publicOrigin,
  removeStandaloneApplicationDocuments,
  standaloneApplicationDocumentPaths,
  unifiedPublicEnvironment,
  viteBasePath,
  viteOutputDirectory,
  writeApplicationShellManifest,
  writeProfilePreviewConfiguration,
} from "./production-delivery.ts";
import { games } from "../packages/site-theme/src/games.ts";
import { staticPageDestination, staticPageFilePath, writeStaticSitePages } from "./static-site-pages.ts";
import { profilePreviewConfigPath } from "../shared/profile-preview-config.ts";
import { siteOrigin, siteShellRoutes } from "../shared/site-routes.ts";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const botUserAgentPattern = "(?i).*(?:facebookexternalhit|facebot|discordbot|slackbot|twitterbot|whatsapp|telegrambot|linkedinbot|pinterest|embedly|quora|vkshare|skypeuripreview|redditbot|bluesky|mastodon|iframely|opengraph|unfurl).*";

type VercelConfiguration = {
  buildCommand: string;
  cleanUrls: boolean;
  functions: Record<string, { includeFiles: string }>;
  headers: Array<{ headers: Array<{ key: string; value: string }>; source: string }>;
  ignoreCommand?: string;
  outputDirectory: string;
  redirects: Array<{ destination: string; permanent: boolean; source: string }>;
  rewrites: Array<{ destination: string; source: string; has?: Array<{ type: string; key?: string; value?: string }> }>;
  trailingSlash: boolean;
};

test("Vercel command and function asset patterns fit Vercel's 256-character schema limit", async () => {
  const vercel = await readJson<VercelConfiguration>("vercel.json");
  assert.ok(vercel.buildCommand.length <= 256, "buildCommand");
  assert.ok(vercel.ignoreCommand && vercel.ignoreCommand.length <= 256, "ignoreCommand");
  assert.equal(vercel.ignoreCommand, "sh scripts/vercel-ignore.sh");
  await access(path.join(repositoryRoot, "scripts/vercel-ignore.sh"));
  for (const [handler, configuration] of Object.entries(vercel.functions)) {
    assert.ok(configuration.includeFiles.length <= 256, handler);
  }
});

test("social link-unfurler rewrite pattern matches social unfurlers but excludes search/SEO/AI crawlers", () => {
  const pattern = new RegExp(botUserAgentPattern.replace(/^\(\?i\)/, ""), "i");
  for (const social of [
    "Discordbot/2.0",
    "Slackbot-LinkExpanding 1.0",
    "Twitterbot/1.0",
    "facebookexternalhit/1.1",
    "WhatsApp/2.24",
    "TelegramBot",
    "LinkedInBot/1.0",
  ]) {
    assert.equal(pattern.test(social), true, `expected social unfurler to match: ${social}`);
  }
  for (const crawler of [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 (compatible; AhrefsBot/7.0)",
    "GPTBot/1.0",
    "ClaudeBot/1.0",
    "Bytespider",
    "curl/8.7.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
  ]) {
    assert.equal(pattern.test(crawler), false, `expected crawler/browser NOT to trigger dynamic preview: ${crawler}`);
  }
});

test("Brawl profile rewrites forward tags without hash encoding ambiguity", async () => {
  const vercel = await readJson<VercelConfiguration>("vercel.json");
  for (const rewrite of vercel.rewrites.filter((route) => route.destination.startsWith("/api/profile-preview?game=bs"))) {
    const capture = rewrite.has?.find((condition) => condition.type === "query" && condition.key === "tag")?.value;
    assert.ok(capture);
    for (const incoming of ["QVLRCJQ00", "#QVLRCJQ00", "%23QVLRCJQ00"]) {
      const tag: string | undefined = new RegExp(`^${capture}$`).exec(incoming)?.groups?.playerTag;
      assert.equal(tag, "QVLRCJQ00");
      assert.equal(rewrite.destination.replace(":playerTag", tag), "/api/profile-preview?game=bs&tag=QVLRCJQ00");
    }
  }
});

type RootPackage = {
  scripts: Record<string, string>;
};

async function readJson<T>(relativePath: string): Promise<T> {
  const contents = await readFile(path.join(repositoryRoot, relativePath), "utf8");
  return JSON.parse(contents) as T;
}

test("unified delivery orders apps in one collision-free output tree", () => {
  assert.deepEqual(deliveryApps.map((app) => app.id), ["statsconnect", "brawlstats", "clashcrown"]);
  assert.equal(deliveryApps[0]?.clearsUnifiedOutput, true);
  assert.equal(deliveryApps.filter((app) => app.clearsUnifiedOutput).length, 1);
  assert.equal(new Set(deliveryApps.map((app) => app.routePrefix)).size, deliveryApps.length);
  assert.equal(new Set(deliveryApps.map((app) => app.outputDirectory)).size, deliveryApps.length);

  for (const app of deliveryApps) {
    const resolvedOutput = path.resolve(repositoryRoot, app.outputDirectory);
    const relativeOutput = path.relative(path.resolve(repositoryRoot, "dist"), resolvedOutput);
    assert.equal(relativeOutput === "" || (!relativeOutput.startsWith("..") && !path.isAbsolute(relativeOutput)), true);
  }

  assert.equal(viteBasePath("statsconnect"), "/");
  assert.equal(viteBasePath("brawlstats"), "/brawl-stars/");
  assert.equal(viteBasePath("clashcrown"), "/clash-royale/");
  assert.equal(viteOutputDirectory("statsconnect"), "../../dist");
  assert.equal(viteOutputDirectory("brawlstats"), "../../dist/brawl-stars");
  assert.equal(viteOutputDirectory("clashcrown"), "../../dist/clash-royale");
});

test("every experience is served from the one public origin", () => {
  assert.equal(publicOrigin, "https://statsconnect.app");
  assert.deepEqual(
    deliveryApps.map((app) => publicAppOrigin(app)),
    ["https://statsconnect.app", "https://statsconnect.app", "https://statsconnect.app"],
  );
  assert.deepEqual(unifiedPublicEnvironment, {
    VITE_STATSCONNECT_ORIGIN: "https://statsconnect.app",
    VITE_STATSCONNECT_SUPPORT_URL: "https://buy.stripe.com/bJedRaffk3lr7igdOG4AU00",
    VITE_STATSCONNECT_MONTHLY_SUPPORT_URL: "https://buy.stripe.com/28E28s8QW6xD9qobGy4AU01",
    VITE_STATSCONNECT_SUPPORT_PORTAL_URL: "https://billing.stripe.com/p/login/bJedRaffk3lr7igdOG4AU00",
    VITE_ADSENSE_CLIENT_ID: "ca-pub-4485799997262487",
    VITE_ADSENSE_BRAWL_HOME_SLOT: "1866622105",
    VITE_ADSENSE_CLASH_HOME_SLOT: "7993046756",
  });
});

test("the Vercel release plan deploys the Platform Backend only in production when backend changed", () => {
  assert.deepEqual(planVercelRelease("production"), {
    command: {
      command: "pnpm",
      args: ["--filter", "@statsconnect/backend", "deploy:with-frontend"],
    },
    mode: "production-release",
  });

  assert.deepEqual(planVercelRelease("production", false), {
    command: { command: "pnpm", args: ["build:unified"] },
    mode: "frontend-preview",
  });

  for (const environment of [undefined, "preview", "development"]) {
    assert.deepEqual(planVercelRelease(environment), {
      command: { command: "pnpm", args: ["build:unified"] },
      mode: "frontend-preview",
    });
  }
});

test("hasBackendChanges detects backend diffs and fails safe when git history is missing", async (context) => {
  const repo = await mkdtemp(path.join(os.tmpdir(), "statsconnect-backend-diff-"));
  context.after(() => rm(repo, { force: true, recursive: true }));

  const git = (...args: string[]): string => {
    const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };

  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");

  await mkdir(path.join(repo, "packages/backend"), { recursive: true });
  await mkdir(path.join(repo, "apps/statsconnect"), { recursive: true });
  await writeFile(path.join(repo, "packages/backend/schema.ts"), "export const v = 1;\n");
  await writeFile(path.join(repo, "apps/statsconnect/index.ts"), "export const ui = 1;\n");
  git("add", ".");
  git("commit", "-qm", "initial");
  const initialSha = git("rev-parse", "HEAD");

  await writeFile(path.join(repo, "apps/statsconnect/index.ts"), "export const ui = 2;\n");
  git("add", ".");
  git("commit", "-qm", "frontend only");
  const frontendSha = git("rev-parse", "HEAD");

  await writeFile(path.join(repo, "packages/backend/schema.ts"), "export const v = 2;\n");
  git("add", ".");
  git("commit", "-qm", "backend change");
  const backendSha = git("rev-parse", "HEAD");

  assert.equal(hasBackendChanges({}, repo), true);
  assert.equal(hasBackendChanges({ VERCEL_GIT_PREVIOUS_SHA: initialSha, VERCEL_GIT_COMMIT_SHA: frontendSha }, repo), false);
  assert.equal(hasBackendChanges({ VERCEL_GIT_PREVIOUS_SHA: initialSha, VERCEL_GIT_COMMIT_SHA: frontendSha, FORCE_CONVEX_DEPLOY: "1" }, repo), true);
  assert.equal(hasBackendChanges({ VERCEL_GIT_PREVIOUS_SHA: frontendSha, VERCEL_GIT_COMMIT_SHA: backendSha }, repo), true);
  assert.equal(hasBackendChanges({ VERCEL_GIT_PREVIOUS_SHA: "0000000000000000000000000000000000000000", VERCEL_GIT_COMMIT_SHA: backendSha }, repo), true);
  assert.equal(hasBackendChanges({ VERCEL_GIT_PREVIOUS_SHA: "--all", VERCEL_GIT_COMMIT_SHA: backendSha }, repo), true);
});

test("the root Vercel Adapter matches the executable delivery topology", async () => {
  const vercel = await readJson<VercelConfiguration>("vercel.json");
  assert.equal(vercel.buildCommand, "pnpm build:vercel");
  assert.equal(Boolean(vercel.ignoreCommand), true);
  assert.equal(vercel.outputDirectory, deliveryApps[0]?.outputDirectory);
  assert.equal(vercel.cleanUrls, true);
  assert.equal(vercel.functions["api/site-shell.ts"]?.includeFiles, "dist/{pages/hub/index.html,profile-preview-config.json}");
  assert.equal(vercel.functions["api/profile-preview.ts"]?.includeFiles, "dist/{pages/hub/index.html,profile-preview-config.json}");
  assert.equal(vercel.functions["api/club-preview.ts"]?.includeFiles, "dist/{pages/hub/index.html,profile-preview-config.json}");
  assert.equal(vercel.functions["api/brawler-sitemap.ts"]?.includeFiles, "dist/profile-preview-config.json");
  assert.equal(
    vercel.functions["api/profile-image.ts"]?.includeFiles,
    "{dist/profile-preview-config.json,apps/{clashcrown/public/fonts/*.ttf,brawlstats/public/fonts/TotalBlack-900.otf}}",
  );

  const gameSites = games.slice(1);
  const prefix = (shortId: "bs" | "cr") => games.find((game) => game.shortId === shortId)!.routePrefix;
  const legacyHost = (shortId: "bs" | "cr"): string => games.find((game) => game.shortId === shortId)!.legacyHosts[0] ?? "";
  const host = (value: string) => [{ type: "host", value }];

  assert.deepEqual(vercel.redirects, [
    ...["www.statsconnect.app", "stats.juanquenga.com"].flatMap((value) => [
      { source: "/", has: host(value), destination: "https://statsconnect.app/", permanent: true },
      { source: "/:path*", has: host(value), destination: "https://statsconnect.app/:path*", permanent: true },
    ]),
    ...["/guides", "/guides/:slug"].map((source) => ({
      source,
      has: host(legacyHost("cr")),
      destination: "https://statsconnect.app/clash-royale/news",
      permanent: true,
    })),
    ...(["bs", "cr"] as const).flatMap((site) => [
      { source: "/", has: host(legacyHost(site)), destination: `https://statsconnect.app${prefix(site)}`, permanent: true },
      {
        source: "/:path((?!service-worker\\.js$).+)",
        has: host(legacyHost(site)),
        destination: `https://statsconnect.app${prefix(site)}/:path`,
        permanent: true,
      },
    ]),
    ...["/brawl-stars/assets/brawlers/3d", "/bs/assets/brawlers/3d", "/assets/brawlers/3d", "/api/brawlers-3d"].map((source) => ({
      source: `${source}/:path*`,
      destination: "https://statsconnect-brawl-assets.juanquenga.workers.dev/:path*",
      permanent: false,
    })),
    ...gameSites.flatMap((game) => game.legacyRoutePrefixes.flatMap((old) => [
      { source: old, destination: game.routePrefix, permanent: true },
      { source: `${old}/:path*`, destination: `${game.routePrefix}/:path*`, permanent: true },
    ])),
    ...["/clash-royale/guides", "/clash-royale/guides/:slug"].map((source) => ({ source, destination: "/clash-royale/news", permanent: true })),
  ]);
  for (const redirect of vercel.redirects) {
    // Vercel forwards the incoming query when the destination does not define one.
    assert.equal(redirect.destination.includes("?"), false);
    if (redirect.source.endsWith("/:path*")) {
      assert.equal(redirect.destination.endsWith("/:path*"), true);
    }
  }

  const botHas = { type: "header", key: "user-agent", value: botUserAgentPattern };
  const staticPageRewrites = [
    ...(["cr", "bs"] as const).flatMap((site) =>
      siteShellRoutes(site).map((route) => ({
        source: `${prefix(site)}${route.path === "/" ? "" : route.path}`,
        destination: staticPageDestination(site, route.path),
      })),
    ),
    { source: "/", destination: staticPageDestination("hub", "/") },
    ...siteShellRoutes("hub").map((route) => ({ source: route.path, destination: staticPageDestination("hub", route.path) })),
  ];
  assert.deepEqual(vercel.rewrites, [
    { source: "/api/profile-image", destination: "/api/profile-image" },
    { source: "/api/profile-preview", destination: "/api/profile-preview" },
    { source: "/api/club-preview", destination: "/api/club-preview" },
    { source: "/clash-royale/clans/:tag([0289PYLQGRJCUVpylqgrjcuv]{3,15})", has: [botHas], destination: "/api/club-preview?game=cr&tag=:tag" },
    { source: "/brawl-stars/clubs", has: [{ type: "query", key: "tag", value: "(?:#|%23)?(?<clubTag>[0-9A-Za-z]{3,15})" }, botHas], destination: "/api/club-preview?game=bs&tag=:clubTag" },
    { source: "/clash-royale/players/:tag", has: [botHas], destination: "/api/profile-preview?game=cr&tag=:tag" },
    { source: "/brawl-stars/players", has: [{ type: "query", key: "tag", value: "(?:#|%23)?(?<playerTag>[0-9A-Za-z]{3,15})" }, botHas], destination: "/api/profile-preview?game=bs&tag=:playerTag" },
    { source: "/robots.txt", destination: "/seo/robots.txt" },
    { source: "/sitemap.xml", destination: "/seo/sitemap-index.xml" },
    { source: "/sitemap-hub.xml", destination: "/seo/sitemap-hub.xml" },
    { source: "/brawl-stars/sitemap.xml", destination: "/seo/sitemap-bs.xml" },
    { source: "/clash-royale/sitemap.xml", destination: "/seo/sitemap-cr.xml" },
    { source: "/brawl-stars/sitemap-brawlers.xml", destination: "/api/brawler-sitemap" },
    { source: "/service-worker.js", has: host(legacyHost("bs")), destination: "/brawl-stars/retired-service-worker.js" },
    ...staticPageRewrites,
    { source: "/brawl-stars/brawlers/:brawlerId(\\d+)", destination: "/api/site-shell?game=bs&route=/brawlers/:brawlerId" },
    ...gameSites.flatMap((game) => [
      { source: game.routePrefix, destination: `/pages/${game.shortId}` },
      { source: `${game.routePrefix}/:path*`, destination: `/pages/${game.shortId}` },
    ]),
    { source: "/", destination: "/pages/hub" },
    { source: "/:path*", destination: "/pages/hub" },
  ]);
  assert.deepEqual(vercel.headers.map((header) => header.source), [
    "/pages/:path*",
    "/application-shell-manifest.json",
    "/:dir(assets|brawl-stars/assets|clash-royale/assets)/:file([^/]+-[A-Za-z0-9_-]{8}\\.(?:js|css|woff2|webp|avif))",
    ...deliveryApps.slice(1).map((app) => `${app.routePrefix}/beta`),
    "/clash-royale/players/:tag",
    "/clash-royale/clans/:tag([0289PYLQGRJCUVpylqgrjcuv]{3,15})",
  ]);
});

test("static site pages pre-render every static site-shell route under dist/pages", async (context) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "statsconnect-static-pages-"));
  context.after(() => rm(fixtureRoot, { force: true, recursive: true }));
  await mkdir(path.join(fixtureRoot, "dist"), { recursive: true });
  await writeFile(
    path.join(fixtureRoot, "dist/index.html"),
    await readFile(path.join(repositoryRoot, "apps/statsconnect/index.html"), "utf8"),
    "utf8",
  );

  writeStaticSitePages(fixtureRoot);

  const hubHome = await readFile(path.join(fixtureRoot, "dist/pages/hub/index.html"), "utf8");
  assert.match(hubHome, /<link rel="canonical" href="https:\/\/statsconnect\.app\/"/);
  for (const site of ["cr", "bs", "hub"] as const) {
    for (const route of siteShellRoutes(site)) {
      const targetPath = path.join(fixtureRoot, "dist", staticPageFilePath(site, route.path));
      const html = await readFile(targetPath, "utf8");
      assert.ok(html.includes(`<link rel="canonical" href="${siteOrigin(site)}${route.path}" />`), `${site}${route.path}`);
    }
  }
});

test("profile preview runtime receives the public backend URL injected only during the frontend build", async (context) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "statsconnect-preview-config-"));
  context.after(() => rm(fixtureRoot, { force: true, recursive: true }));
  await mkdir(path.join(fixtureRoot, "dist"));
  writeProfilePreviewConfiguration({
    VITE_CONVEX_URL: "https://example.convex.cloud",
    CONVEX_DEPLOY_KEY: "must-never-appear-in-public-output",
  }, fixtureRoot);
  const content = await readFile(path.join(fixtureRoot, profilePreviewConfigPath), "utf8");
  assert.deepEqual(JSON.parse(content), { convexUrl: "https://example.convex.cloud", convexSiteUrl: "https://example.convex.site" });
  assert.equal(content.includes("must-never"), false);
});

test("the root Vercel Adapter never caches pre-rendered shell documents or the application manifest", async () => {
  const vercel = await readJson<VercelConfiguration>("vercel.json");
  assert.equal(vercel.trailingSlash, false);

  const noCacheSources = ["/pages/:path*", "/application-shell-manifest.json"];
  for (const source of noCacheSources) {
    assert.deepEqual(vercel.headers.find((header) => header.source === source), {
      headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      source,
    });
  }

  const immutableRule = vercel.headers.find((header) =>
    header.headers.some((entry) => entry.key === "Cache-Control" && entry.value.includes("immutable")),
  );
  assert.ok(immutableRule, "hashed Vite assets must carry an immutable Cache-Control rule");
  assert.ok(immutableRule.source.length <= 256);
  assert.deepEqual(immutableRule.headers, [
    { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
  ]);
});

test("the unified build owns a generated application-shell manifest", () => {
  assert.equal(applicationShellManifestPath, "dist/application-shell-manifest.json");
});

test("delivery apps are the game registry in build order", async () => {
  assert.deepEqual(
    deliveryApps.map(({ id, packageName, routePrefix, workspaceDirectory }) => ({ id, packageName, routePrefix, workspaceDirectory })),
    games.map((game) => ({
      id: game.deliveryAppId,
      packageName: game.packageName,
      routePrefix: game.routePrefix,
      workspaceDirectory: game.workspaceDirectory,
    })),
  );
  for (const app of deliveryApps) {
    const workspacePackage = await readJson<{ name: string }>(path.join(app.workspaceDirectory, "package.json"));
    assert.equal(workspacePackage.name, app.packageName, `${app.workspaceDirectory}/package.json name`);
  }
});

test("the application shell manifest takes each Game Site's title and theme colour from the registry", async (context) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "statsconnect-shell-manifest-"));
  context.after(async () => {
    await rm(fixtureRoot, { force: true, recursive: true });
  });
  for (const app of deliveryApps.slice(1)) {
    const viteManifest = path.join(fixtureRoot, app.outputDirectory, ".vite/manifest.json");
    await mkdir(path.dirname(viteManifest), { recursive: true });
    await writeFile(
      viteManifest,
      JSON.stringify({
        "index.html": { file: "assets/entry.js", isEntry: true, css: ["assets/entry.css"], imports: ["_chunk.js"] },
        "_chunk.js": { file: "assets/chunk.js", css: ["assets/chunk.css"] },
      }),
      "utf8",
    );
  }

  writeApplicationShellManifest(fixtureRoot);

  const manifest = JSON.parse(await readFile(path.join(fixtureRoot, applicationShellManifestPath), "utf8")) as unknown;
  // Pinned to the values production serves so a registry edit is a visible, reviewed change.
  assert.deepEqual(manifest, {
    version: 1,
    applications: {
      "brawl-stars": {
        entry: "/brawl-stars/assets/entry.js",
        styles: ["/brawl-stars/assets/entry.css", "/brawl-stars/assets/chunk.css"],
        themeColor: "#0a101a",
        title: "StatsConnect · Brawl Stars statistics",
      },
      "clash-royale": {
        entry: "/clash-royale/assets/entry.js",
        styles: ["/clash-royale/assets/entry.css", "/clash-royale/assets/chunk.css"],
        themeColor: "#15102a",
        title: "StatsConnect · Clash Royale statistics",
      },
    },
  });
});

test("the unified build removes all standalone index.html documents after pre-rendering pages", async (context) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "statsconnect-delivery-"));
  context.after(async () => {
    await rm(fixtureRoot, { force: true, recursive: true });
  });

  const assetPaths = deliveryApps.slice(1).map((app) => path.join(app.outputDirectory, "assets", "entry.js"));
  for (const relativePath of [...standaloneApplicationDocumentPaths, ...assetPaths]) {
    const absolutePath = path.join(fixtureRoot, relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, "fixture", "utf8");
  }

  removeStandaloneApplicationDocuments(fixtureRoot);

  assert.equal(standaloneApplicationDocumentPaths.length, 3);
  for (const relativePath of standaloneApplicationDocumentPaths) {
    await assert.rejects(access(path.join(fixtureRoot, relativePath)));
  }
  for (const relativePath of assetPaths) {
    await access(path.join(fixtureRoot, relativePath));
  }
});

test("root scripts own the unified delivery entry points", async () => {
  const packageJson = await readJson<RootPackage>("package.json");
  assert.equal(packageJson.scripts["build:unified"], "node scripts/production-delivery.ts build");
  assert.equal(packageJson.scripts["build:vercel"], "node scripts/production-delivery.ts vercel");
  assert.equal(packageJson.scripts["deploy:unified"], "node scripts/production-delivery.ts deploy");

  for (const app of deliveryApps) {
    await assert.rejects(access(path.join(repositoryRoot, app.workspaceDirectory, "vercel.json")));
  }
});

test("game manifests resolve their icons inside their mounted subpaths", async () => {
  const clashManifest = await readJson<{ icons: Array<{ src: string }>; scope: string; start_url: string }>(
    "apps/clashcrown/public/site.webmanifest",
  );
  const brawlManifest = await readJson<{ icons: Array<{ src: string }>; scope: string; start_url: string }>(
    "apps/brawlstats/public/manifest.webmanifest",
  );

  for (const manifest of [brawlManifest, clashManifest]) {
    assert.equal(manifest.start_url, "./");
    assert.equal(manifest.scope, "./");
    assert.equal(manifest.icons.every((icon) => !icon.src.startsWith("/")), true);
  }
});
