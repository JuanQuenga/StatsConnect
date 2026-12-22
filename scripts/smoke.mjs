// Checks a running site end to end: node scripts/smoke.mjs https://statsconnect.app
const origin = process.argv[2]?.replace(/\/$/, "");
if (!origin) throw new Error("Usage: node scripts/smoke.mjs <origin>");
const agent = "Mozilla/5.0 (X11; Linux x86_64) StatsConnectSmoke/1.0";
const get = (path, ua = agent) => fetch(origin + path, { redirect: "manual", headers: { "User-Agent": ua } });
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`);
};
async function page(path, expected) {
  const response = await get(path);
  const html = await response.text();
  check(path, response.status === 200 && html.includes(expected), `status ${response.status}`);
  return html;
}

await page("/", "Find any player");
const clash = await page("/clash-royale/leaderboards", "Global top 200");
const brawl = await page("/brawl-stars/leaderboards", "Global top 200");
await page("/clash-royale", "Winning decks");
await page("/clash-royale/decks", "Winning decks");
await page("/clash-royale/cards", "Skeletons");
await page("/brawl-stars", "Live maps");
await page("/brawl-stars/brawlers", "Shelly");
await page("/brawl-stars/brawlers/16000000", "Shell Shock");
await page("/about", "Finding your tag");
const player = /href="(\/clash-royale\/players\/[0-9A-Z]+)"/.exec(clash)?.[1];
const brawler = /href="(\/brawl-stars\/players\?tag=[0-9A-Z]+)"/.exec(brawl)?.[1];
if (player) await page(player, "Recent battles");
else check("Clash Royale leaderboard has players", false);
if (brawler) await page(brawler, "Recent battles");
else check("Brawl Stars leaderboard has players", false);
check("unknown page is 404", (await get("/nope")).status === 404);
check("old address redirects", (await get("/bs/meta")).headers.get("location")?.endsWith("/brawl-stars/brawlers"));
check("crawler is refused on lookups", (await get(player ?? "/clash-royale/players/2PP", "GPTBot/1.2")).status === 403);
check("stylesheet loads", (await get("/app.css")).status === 200);
if (failed) process.exitCode = 1;
