/** Addresses the full site used, mapped to where that content lives now. */

const CANONICAL_ORIGIN = "https://statsconnect.app";
const HOSTS: Record<string, string> = {
  "www.statsconnect.app": "",
  "stats.juanquenga.com": "",
  "bs.statsconnect.app": "/brawl-stars",
  "cr.statsconnect.app": "/clash-royale",
};
const PREFIXES: [RegExp, string][] = [
  [/^\/(?:bs|brawlstars)(?=\/|$)/, "/brawl-stars"],
  [/^\/(?:cr|clashroyale)(?=\/|$)/, "/clash-royale"],
];
/** Pages that were folded into another page or retired. First match wins. */
const MOVED: [RegExp, string][] = [
  [/^\/brawl-stars\/meta$/, "/brawl-stars/brawlers"],
  [/^\/brawl-stars\/(?:maps|gamemodes|progression|assistant|settings|beta)(?:\/.*)?$/, "/brawl-stars"],
  [/^\/clash-royale\/meta$/, "/clash-royale/decks"],
  [/^\/clash-royale\/decks\/.+$/, "/clash-royale/decks"],
  [/^\/clash-royale\/cards\/.+$/, "/clash-royale/cards"],
  [/^\/clash-royale\/(?:players|clans|clans\/search|players\/compare)$/, "/clash-royale"],
  [/^\/clash-royale\/(players|clans)\/([^/]+)\/.+$/, "/clash-royale/$1/$2"],
  [/^\/clash-royale\/(?:tools|news|tournaments|guides|history|settings|beta)(?:\/.*)?$/, "/clash-royale"],
  [/^\/(?:connect|settings|launch|games)(?:\/.*)?$/, "/"],
  [/^\/(?:faq|contact|data-methodology)(?:\.html)?$/, "/about"],
  [/^\/(about|terms)\.html$/, "/$1"],
];

/** The address to send an old or non-canonical URL to, or null when it is already right. */
export function redirectFor(url: URL): string | null {
  let path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") || "/" : url.pathname;
  const hostPrefix = HOSTS[url.hostname];
  if (hostPrefix !== undefined) path = hostPrefix + (path === "/" && hostPrefix ? "" : path);
  for (const [pattern, to] of PREFIXES) path = path.replace(pattern, to);
  for (const [pattern, to] of MOVED) {
    if (pattern.test(path)) {
      path = path.replace(pattern, to);
      break;
    }
  }
  if (url.protocol === "http:" && url.origin === CANONICAL_ORIGIN.replace("https", "http")) return CANONICAL_ORIGIN + path + url.search;
  if (hostPrefix === undefined && path === url.pathname) return null;
  return (hostPrefix === undefined ? url.origin : CANONICAL_ORIGIN) + path + url.search;
}

const LINK_PREVIEW_BOT =
  /facebookexternalhit|facebot|discordbot|slackbot|twitterbot|whatsapp|telegrambot|linkedinbot|pinterest|embedly|redditbot|bluesky|mastodon|iframely|opengraph|unfurl|skypeuripreview/i;
const SCRAPER =
  /meta-external|googleother|\w*bot\b|crawler|spider|slurp|scrapy|chatgpt-user|anthropic-ai|bingpreview|google-inspectiontool|python-requests|headlesschrome/i;

/** Crawlers that would each trigger a game API request. Link previews are allowed through. */
export function isScraper(userAgent: string): boolean {
  return !LINK_PREVIEW_BOT.test(userAgent) && SCRAPER.test(userAgent);
}

/** Pages that look something up for one visitor. There are millions, so crawlers stay out. */
export function isLookup(url: URL): boolean {
  return (
    url.pathname === "/search" ||
    /^\/clash-royale\/(?:players|clans)\/./.test(url.pathname) ||
    /^\/brawl-stars\/(?:players|clubs)$/.test(url.pathname)
  );
}
