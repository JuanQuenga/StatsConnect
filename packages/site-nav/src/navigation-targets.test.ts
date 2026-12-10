import assert from "node:assert/strict";
import test from "node:test";

import { gameAssetHref, gameDestinationHref, gameSwitcherHref } from "./navigation-targets.ts";

test("the Game Switcher sends game selections straight to same-origin game routes", () => {
  assert.equal(
    gameSwitcherHref("brawl-stars", "https://hub.example.test/"),
    "https://hub.example.test/brawl-stars/",
  );
  assert.equal(
    gameSwitcherHref("clash-royale", "https://hub.example.test"),
    "https://hub.example.test/clash-royale/",
  );
});

test("the Game Switcher links saved profiles straight to their canonical routes", () => {
  assert.equal(
    gameSwitcherHref(
      { game: "brawl-stars", tag: "#2ygy", name: "Harmiox" },
      "https://hub.example.test",
    ),
    "https://hub.example.test/brawl-stars/players?tag=2YGY",
  );
  assert.equal(
    gameSwitcherHref(
      { game: "clash-royale", tag: "  #ABC123  ", name: "Linda" },
      "https://hub.example.test",
    ),
    "https://hub.example.test/clash-royale/players/ABC123",
  );
});

test("the Game Switcher returns Hub selections to the Hub", () => {
  assert.equal(
    gameSwitcherHref("statsconnect", "https://hub.example.test/"),
    "https://hub.example.test/",
  );
});

test("the Game Switcher uses the production Hub when no origin is configured", () => {
  assert.equal(
    gameSwitcherHref("brawl-stars"),
    "https://statsconnect.app/brawl-stars/",
  );
});

test("production navigation stays on statsconnect.app with a path per game", () => {
  assert.equal(gameSwitcherHref("clash-royale"), "https://statsconnect.app/clash-royale/");
  assert.equal(gameDestinationHref("clash-royale", "#ABC"), "https://statsconnect.app/clash-royale/players/ABC");
  assert.equal(gameDestinationHref("brawl-stars", "#ABC"), "https://statsconnect.app/brawl-stars/players?tag=ABC");
  assert.equal(gameAssetHref("clash-royale", { applicationOrigin: "https://statsconnect.app", applicationShell: true }), "https://statsconnect.app/clash-royale/");
});

test("links built on a retired game subdomain go to the one origin", () => {
  assert.equal(gameSwitcherHref("statsconnect", "https://cr.statsconnect.app"), "https://statsconnect.app/");
  assert.equal(gameSwitcherHref("clash-royale", "https://bs.statsconnect.app"), "https://statsconnect.app/clash-royale/");
});

test("game assets stay local for standalone root and prefixed deployments", () => {
  assert.equal(
    gameAssetHref("clash-royale", {
      currentPathname: "/news",
      currentSite: "clash-royale",
    }) + "apple-touch-icon-blue.png",
    "/apple-touch-icon-blue.png",
  );
  assert.equal(
    gameAssetHref("clash-royale", {
      currentPathname: "/clash-royale/news",
      currentSite: "clash-royale",
    }) + "apple-touch-icon-blue.png",
    "/clash-royale/apple-touch-icon-blue.png",
  );
});

test("game assets use the unified application origin when the shell mounts a game", () => {
  assert.equal(
    gameAssetHref("clash-royale", {
      applicationOrigin: "https://stats.example.test",
      applicationShell: true,
      currentPathname: "/clash-royale/news",
      currentSite: "clash-royale",
    }) + "apple-touch-icon-blue.png",
    "https://stats.example.test/clash-royale/apple-touch-icon-blue.png",
  );
});
