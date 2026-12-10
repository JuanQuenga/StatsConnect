import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const worker = readFileSync(new URL("../../public/service-worker.js", import.meta.url), "utf8");
const retired = readFileSync(new URL("../../public/retired-service-worker.js", import.meta.url), "utf8");

function workerShell(hostname: string, scope: string): string[] {
  const value: unknown = runInNewContext(`${worker}\nAPP_SHELL`, {
    URL,
    self: { location: { hostname }, registration: { scope }, addEventListener: () => undefined },
  });
  if (!Array.isArray(value) || !value.every((entry): entry is string => typeof entry === "string")) {
    throw new Error("Worker must expose a string-only precache list");
  }
  return Array.from(value);
}

test("the worker precaches its shell and assets inside the Game Site path", () => {
  const paths = workerShell("statsconnect.app", "https://statsconnect.app/brawl-stars/").map((url) => new URL(url).pathname);
  assert.equal(paths[0], "/brawl-stars/");
  assert.equal(paths[1], "/brawl-stars/manifest.webmanifest");
  assert.ok(paths.every((path) => path.startsWith("/brawl-stars/")));
});

test("the install manifest stays relative to the Game Site path", () => {
  const manifest = JSON.parse(readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8")) as { start_url: string; scope: string };
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
});

test("the retired subdomain worker unregisters and moves windows to statsconnect.app/brawl-stars", () => {
  assert.match(retired, /self\.registration\.unregister\(\)/);
  assert.match(retired, /caches\.delete/);
  assert.match(retired, /https:\/\/statsconnect\.app\/brawl-stars/);
  assert.doesNotMatch(retired, /addEventListener\("fetch"/, "it must not intercept requests");
});
