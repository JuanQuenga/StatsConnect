import { match } from "path-to-regexp";
import config from "../vercel.json" with { type: "json" };

// Use the same ordered rules on both hosts during cutover and rollback.
type Condition = { type: string; key?: string; value: string };
type Rule = { source: string; has?: Condition[] };
function compile<T extends Rule>(rule: T) {
  const matcher = match<Record<string, string | string[]>>(rule.source);
  const conditions = (rule.has ?? []).map(({ type, key, value }) => ({
    type, key: key ?? "", value,
    pattern: new RegExp("^(?:" + value.replace(/^\(\?i\)/, "") + ")$", value.startsWith("(?i)") ? "i" : ""),
  }));
  return (url: URL, headers: Headers) => {
    const found = matcher(url.pathname);
    if (!found) return;
    const params = found.params;
    for (const { type, key, value, pattern } of conditions) {
      if (type === "host") {
        if (url.hostname !== value) return;
        continue;
      }
      const candidate = type === "header" ? headers.get(key) : url.searchParams.get(key);
      const result = candidate?.match(pattern);
      if (!result) return;
      Object.assign(params, result.groups);
    }
    return { rule, params };
  };
}
const redirects = config.redirects.map(compile);
const rewrites = config.rewrites.map(compile);
const responseHeaders = config.headers.map(compile);

function substitute(template: string, params: Record<string, string | string[]>) {
  return template.replace(/:(\w+)\*?/g, (_, name) => {
    const value = params[name];
    return Array.isArray(value) ? value.join("/") : value ?? "";
  });
}

export function redirect(url: URL, headers: Headers) {
  for (const test of redirects) {
    const result = test(url, headers);
    if (!result) continue;
    const target = new URL(substitute(result.rule.destination, result.params), url);
    target.search = url.search;
    return Response.redirect(target.href, result.rule.permanent ? 308 : 307);
  }
}

export function rewrite(url: URL, headers: Headers) {
  for (const test of rewrites) {
    const result = test(url, headers);
    if (!result) continue;
    const target = new URL(substitute(result.rule.destination, result.params), url);
    for (const [key, value] of url.searchParams) {
      if (!target.searchParams.has(key)) target.searchParams.set(key, value);
    }
    return target;
  }
  return url;
}

export function applyHeaders(url: URL, response: Response) {
  const headers = new Headers(response.headers);
  for (const test of responseHeaders) {
    const result = test(url, headers);
    if (result) for (const { key, value } of result.rule.headers) headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, headers });
}

const SOCIAL_UNFURLER_UA =
  /(?:facebookexternalhit|facebot|discordbot|slackbot|twitterbot|whatsapp|telegrambot|linkedinbot|pinterest|embedly|quora|vkshare|skypeuripreview|redditbot|bluesky|mastodon|iframely|opengraph|unfurl)/i;

const SCRAPER_BOT_UA =
  /(?:meta-externalagent|meta-externalfetcher|reflectionbot|googlebot|googleother|google-inspectiontool|bingbot|bingpreview|applebot|duckduckbot|yandex|baiduspider|sogou|bytespider|gptbot|oai-searchbot|chatgpt-user|claudebot|anthropic-ai|perplexitybot|ccbot|amazonbot|petalbot|semrushbot|ahrefsbot|dotbot|mj12bot|dataforseobot|blexbot|scrapy|headlesschrome|\bbot\b|bot\/|crawler|spider|slurp)/i;

export function isScraperBot(headers: Headers): boolean {
  const ua = headers.get("user-agent") ?? "";
  if (!ua || SOCIAL_UNFURLER_UA.test(ua)) return false;
  return SCRAPER_BOT_UA.test(ua);
}

/** Dynamic per-tag profile/clan pages and preview/image APIs disallowed to crawlers in robots.txt. */
export function isBotBlockedDynamicPath(url: URL): boolean {
  const path = url.pathname;
  if (path === "/api/profile-image" || path === "/api/profile-preview" || path === "/api/club-preview") {
    return true;
  }
  if (path.startsWith("/clash-royale/players/")) {
    const segment = path.slice("/clash-royale/players/".length).split("/", 1)[0]?.toLowerCase() ?? "";
    return segment.length > 0 && segment !== "compare";
  }
  if (path.startsWith("/clash-royale/clans/")) {
    const segment = path.slice("/clash-royale/clans/".length).split("/", 1)[0]?.toLowerCase() ?? "";
    return segment.length > 0 && segment !== "search";
  }
  if ((path === "/brawl-stars/players" || path === "/brawl-stars/clubs") && url.searchParams.has("tag")) {
    return true;
  }
  return false;
}
