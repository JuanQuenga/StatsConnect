import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  gameBasePath,
  gameByDeliveryAppId,
  gameByLegacyHost,
  gameForPath,
  gameUrl,
  gameById,
  gameByShellId,
  gameByShortId,
  gameIds,
  games,
  gameSiteIds,
  isGameId,
  isGameSiteId,
  type ArtSlot,
  type GameId,
  type GameShortId,
} from "./games.ts";
import { resolveTheme, type SeasonGameEntry } from "./seasons/index.ts";
import { currentSeason } from "./seasons/current.ts";
import { skins } from "./skins/index.ts";
import { shellColors } from "./tokens.ts";

const src = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

test("registry IDs are unique in every scheme", () => {
  for (const key of ["id", "shortId", "shellId", "deliveryAppId", "packageName", "routePrefix"] as const) {
    const values = games.map((game) => game[key]);
    assert.equal(new Set(values).size, values.length, `duplicate ${key}`);
  }
  assert.equal(games[0].id, "hub", "the Hub is the root delivery app and builds first");
});

test("lookups agree across all ID schemes and keep literal types", () => {
  const clash = gameById("clash-royale");
  const short: "cr" = clash.shortId;
  const delivery: "clashcrown" = clash.deliveryAppId;
  assert.equal(short, "cr");
  assert.equal(delivery, "clashcrown");
  assert.equal(gameByShortId("bs").id, "brawl-stars");
  assert.equal(gameByShellId("statsconnect").id, "hub");
  assert.equal(gameByDeliveryAppId("brawlstats").routePrefix, "/brawl-stars");
  assert.equal(gameByLegacyHost("CR.statsconnect.app")?.id, "clash-royale");
  assert.equal(gameByLegacyHost("statsconnect.app"), undefined);
  assert.equal(gameForPath("/clash-royale/cards").id, "clash-royale");
  assert.equal(gameForPath("/connect").id, "hub");
  assert.throws(() => gameById("clash-of-clans" as GameId), /Unknown game id/);
  assert.deepEqual(gameIds, ["hub", "brawl-stars", "clash-royale"]);
  assert.deepEqual(gameSiteIds, ["brawl-stars", "clash-royale"]);
  assert.equal(isGameId("hub"), true);
  assert.equal(isGameSiteId("hub"), false);
  assert.equal(isGameSiteId("brawl-stars"), true);
  assert.deepEqual(games.map(gameBasePath), ["/", "/brawl-stars/", "/clash-royale/"]);
  assert.deepEqual(games.map(gameUrl), ["https://statsconnect.app", "https://statsconnect.app/brawl-stars", "https://statsconnect.app/clash-royale"]);
});

test("every site lives on one origin, and shared/site-routes.ts uses each site's URL", async () => {
  const { siteOrigins } = await import("../../../shared/site-routes.ts");
  for (const game of games) {
    assert.equal(siteOrigins[game.shortId as GameShortId], gameUrl(game));
    assert.equal(game.origin, "https://statsconnect.app");
    assert.equal(game.origin, `https://${game.host}`);
  }
});

test("every game has a skin, a season entry and every required Art Slot file", () => {
  for (const game of games) {
    assert.equal(skins[game.id].id, game.id);
    const entry: { art: readonly ArtSlot[] } = currentSeason.games[game.id];
    assert.ok(entry, `season ${currentSeason.id} has no entry for ${game.id}`);
    for (const slot of game.requiredArt) {
      assert.ok(entry.art.includes(slot), `season ${currentSeason.id} ${game.id} does not declare ${slot}`);
    }
    for (const slot of entry.art) {
      const file = src(`./seasons/${currentSeason.id}/${game.id}/${slot}.webp`);
      assert.ok(existsSync(file), `missing ${file}`);
      assert.equal(readFileSync(file).subarray(8, 12).toString("latin1"), "WEBP", `${file} is not WebP`);
    }
    const skin = skins[game.id];
    assert.ok(existsSync(src(`./brand/${skin.icon}`)), `missing icon ${skin.icon}`);
    if (skin.wordmarkFile) assert.ok(existsSync(src(`./brand/fonts/${skin.wordmarkFile}`)));
  }
});

test("season folders contain only declared Art Slots and no year in file names", () => {
  for (const game of games) {
    const files = readdirSync(src(`./seasons/${currentSeason.id}/${game.id}/`)).sort();
    assert.deepEqual(files, currentSeason.games[game.id].art.map((slot) => `${slot}.webp`).sort());
    for (const file of files) assert.doesNotMatch(file, /20\d\d/);
  }
});

test("resolveTheme applies season overrides on top of the skin", () => {
  const hubEntry: SeasonGameEntry = currentSeason.games.hub;
  assert.equal(resolveTheme("hub").accent, hubEntry.accent ?? skins.hub.accent);
  assert.equal(resolveTheme("clash-royale").accent, currentSeason.games["clash-royale"].accent ?? skins["clash-royale"].accent);
  assert.equal(resolveTheme("brawl-stars").label, currentSeason.games["brawl-stars"].label);
});

test("tokens.css declares exactly the values in tokens.ts and no game colour", () => {
  const css = readFileSync(src("./tokens.css"), "utf8");
  for (const [name, value] of Object.entries(shellColors)) {
    assert.match(css, new RegExp(`${name}: ${value};`), `${name} drifted from tokens.ts`);
  }
  const hexes = new Set((css.match(/#[0-9a-f]{6}\b/gi) ?? []).map((hex) => hex.toLowerCase()));
  for (const game of games) {
    const theme = resolveTheme(game.id);
    for (const colour of [skins[game.id].accent, skins[game.id].accent2, theme.accent, theme.accent2]) {
      assert.equal(hexes.has(colour), false, `tokens.css contains game colour ${colour}`);
    }
  }
  // Safe to import beside a legacy stylesheet: only `--sc-*` properties.
  assert.doesNotMatch(css, /^\s*--(?!sc-)[a-z0-9-]+:/m);
  assert.doesNotMatch(css, /@theme/);

  const shell = readFileSync(src("./shell.css"), "utf8");
  assert.match(shell, /--primary: var\(--game-accent\);/);
  assert.match(shell, /--primary-foreground: var\(--sc-ink\);/);
  assert.match(shell, /@theme inline \{/);
});
