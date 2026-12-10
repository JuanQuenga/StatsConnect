import assert from "node:assert/strict";
import test from "node:test";
import { applicationForLocation, gameRouteBase, gameRoutePath } from "./application-location.ts";

test("the path alone picks the experience on the one origin", () => {
  assert.equal(applicationForLocation("statsconnect.app", "/"), "statsconnect");
  assert.equal(applicationForLocation("statsconnect.app", "/connect/brawl-stars"), "statsconnect");
  assert.equal(applicationForLocation("statsconnect.app", "/brawl-stars"), "brawl-stars");
  assert.equal(applicationForLocation("statsconnect.app", "/brawl-stars/players"), "brawl-stars");
  assert.equal(applicationForLocation("preview.vercel.app", "/clash-royale/cards"), "clash-royale");
  assert.equal(applicationForLocation("localhost", "/clash-royale"), "clash-royale");
});

test("a path that only starts with a game's name stays on the Hub", () => {
  assert.equal(applicationForLocation("statsconnect.app", "/brawl-starsx"), "statsconnect");
  assert.equal(applicationForLocation("statsconnect.app", "/bs/players"), "statsconnect");
});

test("game routes sit under their asset base", () => {
  assert.equal(gameRouteBase("brawl-stars", "/brawl-stars/", "statsconnect.app"), "/brawl-stars");
  assert.equal(gameRouteBase("clash-royale", "/clash-royale/", "localhost"), "/clash-royale");
  assert.equal(gameRouteBase("brawl-stars", "/", "localhost"), "/");
  assert.equal(gameRoutePath("clash-royale", "/clash-royale/", "statsconnect.app", "/players/PY?x=1#stats"), "/clash-royale/players/PY?x=1#stats");
  assert.equal(gameRoutePath("clash-royale", "/", "localhost", "/players/PY"), "/players/PY");
  assert.equal(gameRoutePath("clash-royale", "/clash-royale/", "statsconnect.app", "https://example.com/"), "https://example.com/");
  assert.equal(gameRoutePath("clash-royale", "/clash-royale/", "statsconnect.app", "//example.com/"), "//example.com/");
});
