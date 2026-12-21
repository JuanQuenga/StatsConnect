import test from "node:test";
import assert from "node:assert/strict";
import { redirect, rewrite, applyHeaders, isScraperBot, isBotBlockedDynamicPath } from "./routes.ts";
const browser = new Headers({ "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36" });
const unfurler = new Headers({ "user-agent": "Discordbot/2.0" });
const fbUnfurler = new Headers({ "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" });
const metaScraper = new Headers({
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))",
});
const googlebot = new Headers({
  "user-agent": "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
});
const reflectionBot = new Headers({
  "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Reflectionbot/1.0; +https://reflection.ai/bot) Chrome/159.0.0.0 Safari/537.36",
});
const url = (path: string) => new URL(path, "https://statsconnect.app");

test("social unfurler previews never replace interactive game pages and block search/AI crawlers from previews", () => {
  const player = url("/brawl-stars/players?tag=%23QPR");
  assert.equal(rewrite(player, browser).pathname, "/pages/bs/players");
  assert.equal(rewrite(player, unfurler).searchParams.get("tag"), "QPR");
  assert.equal(rewrite(url("/clash-royale/players/QPR"), unfurler).pathname, "/api/profile-preview");
  assert.equal(rewrite(url("/clash-royale/players/QPR"), metaScraper).pathname, "/pages/cr");
  assert.equal(rewrite(url("/clash-royale/players/QPR"), googlebot).pathname, "/pages/cr");
  assert.equal(rewrite(url("/clash-royale/clans/QPR"), unfurler).pathname, "/api/club-preview");
  assert.equal(rewrite(url("/brawl-stars/clubs?tag=QPR"), unfurler).pathname, "/api/club-preview");
  assert.equal(rewrite(url("/brawl-stars/brawlers/123"), browser).searchParams.get("route"), "/brawlers/123");
  assert.equal(applyHeaders(url("/clash-royale/players/QPR"), new Response()).headers.get("X-Robots-Tag"), "noindex, nofollow");
});

test("scraper bot guard blocks search/AI crawlers on dynamic profile/clan and preview/image routes without hurting browsers, unfurlers, or SEO pages", () => {
  assert.equal(isScraperBot(metaScraper), true);
  assert.equal(isScraperBot(googlebot), true);
  assert.equal(isScraperBot(reflectionBot), true);
  assert.equal(isScraperBot(browser), false);
  assert.equal(isScraperBot(unfurler), false);
  assert.equal(isScraperBot(fbUnfurler), false);
  assert.equal(isScraperBot(new Headers()), false);

  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/players/2PP")), true);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/players/2PP/upgrades")), true);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/players/2PP/history")), true);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/clans/QPR")), true);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/clans/QPR/war")), true);
  assert.equal(isBotBlockedDynamicPath(url("/brawl-stars/players?tag=2PP")), true);
  assert.equal(isBotBlockedDynamicPath(url("/brawl-stars/clubs?tag=QPR")), true);
  assert.equal(isBotBlockedDynamicPath(url("/api/profile-image?game=cr&tag=2PP")), true);
  assert.equal(isBotBlockedDynamicPath(url("/api/profile-preview?game=cr&tag=2PP")), true);
  assert.equal(isBotBlockedDynamicPath(url("/api/club-preview?game=cr&tag=QPR")), true);

  // Public indexable pages stay open to search crawlers.
  assert.equal(isBotBlockedDynamicPath(url("/")), false);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/players")), false);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/players/compare")), false);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/clans/search")), false);
  assert.equal(isBotBlockedDynamicPath(url("/clash-royale/meta")), false);
  assert.equal(isBotBlockedDynamicPath(url("/brawl-stars/players")), false);
  assert.equal(isBotBlockedDynamicPath(url("/brawl-stars/clubs")), false);
  assert.equal(isBotBlockedDynamicPath(url("/brawl-stars/brawlers/16000000")), false);
  assert.equal(isBotBlockedDynamicPath(url("/robots.txt")), false);
  assert.equal(isBotBlockedDynamicPath(url("/sitemap.xml")), false);
});

test("retired hosts, old aliases, robot files and game assets preserve routing", () => {
  assert.equal(redirect(url("https://bs.statsconnect.app/players?tag=123"), browser)?.headers.get("location"), "https://statsconnect.app/brawl-stars/players?tag=123");
  assert.equal(redirect(url("/cr/cards"), browser)?.headers.get("location"), "https://statsconnect.app/clash-royale/cards");
  assert.equal(redirect(url("/api/brawlers-3d/x.glb"), browser)?.headers.get("location"), "https://statsconnect-brawl-assets.juanquenga.workers.dev/x.glb");
  assert.equal(rewrite(url("/robots.txt"), browser).pathname, "/seo/robots.txt");
  assert.equal(rewrite(url("https://bs.statsconnect.app/service-worker.js"), browser).pathname, "/brawl-stars/retired-service-worker.js");
});
