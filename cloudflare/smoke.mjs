import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Compare the live Worker to the exact static build to detect accidental SPA fallbacks.
const origin = new URL(process.argv[2]);
const config = JSON.parse(await readFile("vercel.json", "utf8"));
const routes = new Map(config.rewrites.filter(r => !r.has && r.destination.startsWith("/pages/") && !r.source.includes(":")).map(r => [r.source, r.destination]));
const request = async (path, status = 200, options = {}) => {
  const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(20000), ...options });
  assert.equal(response.status, status, path + " returned " + response.status);
  return response;
};
const paths = [...routes];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (paths.length) {
    const [path, target] = paths.pop();
    const file = "dist" + target + (/^\/pages\/[^/]+$/.test(target) ? "/index" : "") + ".html";
    const actual = await (await request(path)).text();
    const expected = await readFile(file, "utf8");
    assert.equal(actual.includes(expected.match(/<title>.*?<\/title>/)?.[0]), true, path);
    assert.ok(actual.includes(expected.match(/\/assets\/[^"]+?\.js/)?.[0]), "wrong application bundle for " + path);
  }
}));
for (const path of ["/robots.txt", "/sitemap.xml", "/brawl-stars/sitemap.xml", "/clash-royale/sitemap.xml", "/faq", "/about", "/terms", "/brawl-stars/sitemap-brawlers.xml"]) {
  assert.ok((await (await request(path)).text()).length > 10, path);
}
assert.match((await request("/bs/players?tag=QPR", 308)).headers.get("location"), /\/brawl-stars\/players\?tag=QPR$/);
assert.match((await request("/api/brawlers-3d/item.glb", 307)).headers.get("location"), /statsconnect-brawl-assets/);
await request("/api/profile-image?game=bs&tag=invalid", 400);
await request("/api/profile-image?game=cr&tag=2PP", 200, {method:"HEAD"});
await request("/profile-preview-config.json", 404);
await request("/assets/nonexistent.js", 404);
assert.match((await request("/clash-royale/players/2PP", 200, {method:"HEAD", headers:{"User-Agent":"Discordbot/2.0"}})).headers.get("x-robots-tag"), /noindex/);
console.log("Verified", routes.size, "page routes, SEO documents, redirects, previews and asset boundaries on", origin.host);
