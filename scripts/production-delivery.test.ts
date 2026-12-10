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
const botUserAgentPattern = "(?i).*(?:bot|crawl|spider|slurp|facebookexternalhit|facebot|discord|slack|twitter|whatsapp|telegram|linkedin|pinterest|embedly|quora|vkshare|applebot|bingpreview|skypeuripreview|reddit|bluesky|mastodon|iframely|opengraph|unfurl|curl|wget|preview).*";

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
  assert.equal(viteBasePath("brawlstats"), "/bs/");
  assert.equal(viteBasePath("clashcrown"), "/cr/");
  assert.equal(viteOutputDirectory("statsconnect"), "../../dist");
  assert.equal(viteOutputDirectory("brawlstats"), "../../dist/bs");
  assert.equal(viteOutputDirectory("clashcrown"), "../../dist/cr");
});

test("public game origins use subdomains independently of build asset prefixes", () => {
  assert.equal(publicOrigin, "https://statsconnect.app");
  assert.deepEqual(
    deliveryApps.map((app) => publicAppOrigin(app)),
    [
      "https://statsconnect.app",
      "https://bs.statsconnect.app",
      "https://cr.statsconnect.app",
    ],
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

  assert.deepEqual(vercel.redirects, [
    ...["cr", "bs"].flatMap((game) => [
      {
        source: `/${game}`,
        has: [{ type: "host", value: "statsconnect.app" }],
        destination: `https://${game}.statsconnect.app/`,
        permanent: true,
      },
      {
        source: `/${game}/:path((?!assets/|images/|fonts/|.*\\.[^/]+$).*)`,
        has: [{ type: "host", value: "statsconnect.app" }],
        destination: `https://${game}.statsconnect.app/:path`,
        permanent: true,
      },
    ]),
    ...["stats.juanquenga.com", "www.statsconnect.app"].flatMap((host) => [
      {
        source: "/",
        has: [{ type: "host", value: host }],
        destination: "https://statsconnect.app/",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: host }],
        destination: "https://statsconnect.app/:path*",
        permanent: true,
      },
    ]),
    ...["/bs/assets/brawlers/3d", "/assets/brawlers/3d", "/api/brawlers-3d"].map((prefix) => ({
      source: `${prefix}/:path*`,
      destination: "https://statsconnect-brawl-assets.juanquenga.workers.dev/:path*",
      permanent: false,
    })),
    { source: "/brawlstars", destination: "/bs", permanent: true },
    { source: "/brawlstars/:path*", destination: "/bs/:path*", permanent: true },
    { source: "/clashroyale", destination: "/cr", permanent: true },
    { source: "/clashroyale/:path*", destination: "/cr/:path*", permanent: true },
    ...["/guides", "/guides/:slug"].map((source) => ({
      source,
      has: [{ type: "host", value: "cr.statsconnect.app" }],
      destination: "/news",
      permanent: true,
    })),
  ]);
  for (const redirect of vercel.redirects) {
    // Vercel forwards the incoming query when the destination does not define one.
    assert.equal(redirect.destination.includes("?"), false);
    if (redirect.source.endsWith("/:path*")) {
      assert.equal(redirect.destination.endsWith("/:path*"), true);
    }
  }

  const botHas = { type: "header", key: "user-agent", value: botUserAgentPattern };
  const seoFileRewrites = [
    { source: "/robots.txt", has: [{ type: "host", value: "cr.statsconnect.app" }], destination: "/seo/robots-cr.txt" },
    { source: "/robots.txt", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/seo/robots-bs.txt" },
    { source: "/robots.txt", destination: "/seo/robots-hub.txt" },
    { source: "/sitemap.xml", has: [{ type: "host", value: "cr.statsconnect.app" }], destination: "/seo/sitemap-cr.xml" },
    { source: "/sitemap.xml", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/seo/sitemap-bs.xml" },
    { source: "/sitemap.xml", destination: "/seo/sitemap-hub.xml" },
    { source: "/sitemap-brawlers.xml", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/api/brawler-sitemap" },
  ];
  const staticPageRewrites = [
    ...(["cr", "bs"] as const).flatMap((site) =>
      siteShellRoutes(site).map((route) => ({
        source: route.path,
        has: [{ type: "host", value: new URL(siteOrigin(site)).host }],
        destination: staticPageDestination(site, route.path),
      })),
    ),
    { source: "/", has: [{ type: "host", value: "statsconnect.app" }], destination: staticPageDestination("hub", "/") },
    ...siteShellRoutes("hub").map((route) => ({
      source: route.path,
      has: [{ type: "host", value: new URL(siteOrigin("hub")).host }],
      destination: staticPageDestination("hub", route.path),
    })),
  ];
  const fallbackRewrites = [
    { source: "/bs", destination: "/pages/bs" },
    { source: "/bs/:path*", destination: "/pages/bs" },
    { source: "/cr", destination: "/pages/cr" },
    { source: "/cr/:path*", destination: "/pages/cr" },
    { source: "/:path*", has: [{ type: "host", value: "cr.statsconnect.app" }], destination: "/pages/cr" },
    { source: "/:path*", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/pages/bs" },
    { source: "/", destination: "/pages/hub" },
    { source: "/:path*", destination: "/pages/hub" },
  ];
  assert.deepEqual(vercel.rewrites, [
    { source: "/api/profile-image", destination: "/api/profile-image" },
    { source: "/api/profile-preview", destination: "/api/profile-preview" },
    { source: "/api/club-preview", destination: "/api/club-preview" },
    { source: "/clans/:tag([0289PYLQGRJCUVpylqgrjcuv]{3,15})", has: [{ type: "host", value: "cr.statsconnect.app" }, botHas], destination: "/api/club-preview?game=cr&tag=:tag" },
    { source: "/clubs", has: [{ type: "host", value: "bs.statsconnect.app" }, { type: "query", key: "tag", value: "(?:#|%23)?(?<clubTag>[0-9A-Za-z]{3,15})" }, botHas], destination: "/api/club-preview?game=bs&tag=:clubTag" },
    { source: "/players/:tag", has: [{ type: "host", value: "cr.statsconnect.app" }, botHas], destination: "/api/profile-preview?game=cr&tag=:tag" },
    { source: "/players", has: [{ type: "host", value: "bs.statsconnect.app" }, { type: "query", key: "tag", value: "(?:#|%23)?(?<playerTag>[0-9A-Za-z]{3,15})" }, botHas], destination: "/api/profile-preview?game=bs&tag=:playerTag" },
    { source: "/cr/players/:tag", has: [botHas], destination: "/api/profile-preview?game=cr&tag=:tag" },
    { source: "/bs/players", has: [{ type: "query", key: "tag", value: "(?:#|%23)?(?<playerTag>[0-9A-Za-z]{3,15})" }, botHas], destination: "/api/profile-preview?game=bs&tag=:playerTag" },
    ...seoFileRewrites,
    ...staticPageRewrites,
    { source: "/brawlers/:brawlerId(\\d+)", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/api/site-shell?game=bs&route=/brawlers/:brawlerId" },
    { source: "/service-worker.js", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/bs/service-worker.js" },
    { source: "/manifest.webmanifest", has: [{ type: "host", value: "bs.statsconnect.app" }], destination: "/bs/subdomain.webmanifest" },
    ...fallbackRewrites,
  ]);
  assert.deepEqual(vercel.headers.map((header) => header.source), [
    "/beta",
    "/beta",
    "/pages/:path*",
    "/application-shell-manifest.json",
    "/:dir(assets|bs/assets|cr/assets)/:file([^/]+-[A-Za-z0-9_-]{8}\\.(?:js|css|woff2|webp|avif))",
    ...deliveryApps.slice(1).map((app) => `${app.routePrefix}/beta`),
    "/players/:tag",
    "/clans/:tag([0289PYLQGRJCUVpylqgrjcuv]{3,15})",
    "/cr/players/:tag",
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
        entry: "/bs/assets/entry.js",
        styles: ["/bs/assets/entry.css", "/bs/assets/chunk.css"],
        themeColor: "#0a101a",
        title: "StatsConnect · Brawl Stars statistics",
      },
      "clash-royale": {
        entry: "/cr/assets/entry.js",
        styles: ["/cr/assets/entry.css", "/cr/assets/chunk.css"],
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
