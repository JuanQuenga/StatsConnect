import * as player from "../api/profile-preview.ts";
import * as club from "../api/club-preview.ts";
import * as site from "../api/site-shell.ts";
import * as sitemap from "../api/brawler-sitemap.ts";
import { seedApplicationShell } from "../server/profile-metadata.ts";
import { profileIdentity } from "../server/profile-data.ts";
import { createProfileImageHandler } from "./image.ts";
import { applyHeaders, isBotBlockedDynamicPath, isScraperBot, redirect, rewrite } from "./routes.ts";
import build from "./generated/site.json" with { type: "json" };

type Env = { ASSETS: Fetcher; BROWSER: Fetcher; CARDS: R2Bucket };
seedApplicationShell(build.shell);
process.env.CONVEX_URL = build.config.convexUrl;
process.env.CONVEX_SITE_URL = build.config.convexSiteUrl;

const profileImage = createProfileImageHandler({
  async fetchFn(input, init) {
    try {
      const response = await fetch(input, init);
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) {
        console.warn("Profile artwork unavailable", response.status, response.headers.get("content-type"));
      }
      return response;
    } catch (error) {
      console.warn("Profile artwork fetch failed", error instanceof Error ? error.name : "unknown");
      throw error;
    }
  },
});

const handlers = new Map<string, {GET(request: Request): Promise<Response>; HEAD?(request: Request): Promise<Response>}>([
  ["/api/profile-preview", player],
  ["/api/club-preview", club],
  ["/api/site-shell", site],
  ["/api/brawler-sitemap", sitemap],
]);

async function apiResponse(target: URL, request: Request, env: Env, ctx: ExecutionContext) {
  const handler = handlers.get(target.pathname);
  if (target.pathname === "/api/profile-image") return profileImage(request, env, ctx);
  if (!handler) return new Response("Not found", { status: 404 });
  // Only cache validated public API requests, never the browser route that triggered a bot rewrite.
  if (handler === player || handler === club) {
    const identity = profileIdentity(target);
    if (identity) target.search = new URLSearchParams(identity).toString();
  }
  const req = new Request(target, { method: request.method });
  if (request.method === "HEAD" && handler.HEAD) return handler.HEAD(req);
  const cache = await caches.open("public-html-" + build.version);
  const key = new Request(target);
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await handler.GET(req);
  if (response.ok && response.headers.get("cache-control")?.startsWith("public,")) {
    ctx.waitUntil(cache.put(key, response.clone()));
  }
  return response;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    const moved = redirect(url, request.headers);
    if (moved) return moved;
    const path = url.pathname;
    if (path !== "/" && path.endsWith("/")) {
      url.pathname = path.replace(/\/+$/, "") || "/";
      return Response.redirect(url.href, 308);
    }
    if (isBotBlockedDynamicPath(url) && isScraperBot(request.headers)) {
      return new Response(request.method === "HEAD" ? null : "Forbidden", {
        status: 403,
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
    const asset = (pathname: string) => {
      const source = new URL(url);
      source.pathname = pathname;
      source.search = "";
      return env.ASSETS.fetch(new Request(source, request));
    };
    const target = path.startsWith("/api/") ? url : rewrite(url, request.headers);
    let response: Response;
    if (target.pathname.startsWith("/api/")) {
      response = await apiResponse(target, request, env, ctx);
    } else if (target.pathname.startsWith("/seo/") || target.pathname === "/brawl-stars/retired-service-worker.js") {
      response = await asset(target.pathname);
    } else if (/\.[a-z0-9]+$/i.test(path)) {
      response = await asset(path);
    } else {
      const direct = ["/about", "/terms", "/contact", "/faq", "/data-methodology"].includes(path);
      const page = /^\/pages\/(hub|bs|cr)$/.test(target.pathname) ? target.pathname + "/index" : target.pathname;
      response = await asset((direct ? path : page) + ".html");
      const html = new Response(response.body, response);
      html.headers.set("Cache-Control", "no-cache, must-revalidate");
      response = html;
    }
    const result = applyHeaders(url, response);
    return request.method === "HEAD" ? new Response(null, result) : result;
  },
};
