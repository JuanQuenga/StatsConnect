/**
 * pnpm preview:local — build the unified site and serve dist/ the way Vercel
 * does, on http://localhost:4173. Unlike pnpm dev:local (three Vite dev
 * servers, one document per game, live reload), this is the production
 * application shell: switching games happens in place, without a reload.
 *
 * VITE_CONVEX_URL defaults to CONVEX_URL from packages/backend/.env.local.
 * Pass --no-build to serve the existing dist/ without rebuilding.
 */
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { gameSites } from "../packages/site-theme/src/games.ts";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const port = Number(process.env.STATSCONNECT_PREVIEW_PORT || 4173);

type Rule = { source: string; destination: string; has?: unknown[]; permanent?: boolean };
const vercel = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8")) as { rewrites: Rule[]; redirects: Rule[] };

function backendConvexUrl(): string | undefined {
  const file = path.join(root, "packages/backend/.env.local");
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8").split("\n").find((entry) => entry.startsWith("CONVEX_URL="));
  return line?.slice("CONVEX_URL=".length).trim().replace(/^["']|["']$/g, "") || undefined;
}

if (!process.argv.includes("--no-build")) {
  const result = spawnSync("node", ["scripts/production-delivery.ts", "build"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, VITE_CONVEX_URL: process.env.VITE_CONVEX_URL || backendConvexUrl(), VITE_MONITORING_ENVIRONMENT: "development" },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".webp": "image/webp", ".avif": "image/avif", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".otf": "font/otf", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
};

/** A file under dist/ for a URL path, with Vercel's cleanUrls (.html) and directory index. */
function fileFor(urlPath: string): string | undefined {
  const base = path.join(dist, decodeURIComponent(urlPath));
  if (!base.startsWith(dist)) return undefined;
  for (const candidate of [base, `${base}.html`, path.join(base, "index.html")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

// Unconditional, parameter-free rules from vercel.json (the pre-rendered pages, robots, sitemaps).
const exactRewrites = new Map(vercel.rewrites.filter((rule) => !rule.has && !rule.source.includes(":")).map((rule) => [rule.source, rule.destination]));
// The retired /bs, /cr, /brawlstars, /clashroyale prefixes.
const legacyPrefixes = gameSites.flatMap((game) => game.legacyRoutePrefixes.map((old) => [old, game.routePrefix] as const));

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://localhost:${port}`);
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;

  const legacy = legacyPrefixes.find(([old]) => pathname === old || pathname.startsWith(`${old}/`));
  if (legacy) {
    response.writeHead(308, { Location: `${legacy[1]}${pathname.slice(legacy[0].length)}${url.search}` }).end();
    return;
  }

  const game = gameSites.find((site) => pathname === site.routePrefix || pathname.startsWith(`${site.routePrefix}/`));
  const file = fileFor(url.pathname)
    ?? fileFor(exactRewrites.get(pathname) ?? "\0")
    ?? fileFor(game ? `/pages/${game.shortId}` : "/pages/hub");
  if (!file) {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(file).pipe(response);
}).listen(port, () => {
  const paths = ["", ...gameSites.map((site) => site.routePrefix)].map((prefix) => `http://localhost:${port}${prefix}/`).join("  ");
  console.log(`\nStatsConnect preview (production build): ${paths}\n`);
});
