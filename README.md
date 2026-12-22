# StatsConnect

Clash Royale and Brawl Stars stats at [statsconnect.app](https://statsconnect.app). One Cloudflare Worker renders the pages, and one D1 database stores the data.

This is the lite version. The full site (three React apps, Convex, accounts, iOS app) is at the git tag `full-site-2026-12`.

## How it works

- **Pages** are HTML rendered by the Worker with Hono JSX. The browser only gets `public/app.css` and a small optional `public/app.js`.
- **Lookups** call the official Supercell APIs through the RoyaleAPI proxy, trim the response and cache it in D1. If the game API is down, the last copy is shown and marked as old.
- **Win rates** come from a cron trigger. Every 30 minutes it reads 10 leaderboard players' battle logs per game and counts each new battle once. Pages sum the last 7 days.
- **Old addresses** from the full site redirect to their closest page.

| Path | What's there |
| --- | --- |
| `src/index.tsx` | Routes, edge cache, rate limit, errors |
| `src/brawl.ts`, `src/clash.ts` | Game API calls, trimmed to what the pages show |
| `src/stats.ts` | Battle sampling, pruning and win-rate queries |
| `src/store.ts` | D1 cache, name search, trophy history |
| `src/routing.ts` | Redirects and crawler rules |
| `src/views/` | Page markup |
| `migrations/` | D1 schema |

## Design

The site is a sticker album. Each game owns a coloured band (Clash Royale blue with argyle, Brawl Stars yellow with rays) with index tabs joined to a white sheet, and artwork sits in tinted slots like stickers. Collections show missing cards and brawlers as empty numbered places. Colours are the `[data-game]` variables at the top of `public/app.css`. Type is Lilita One and Rubik, both under the SIL Open Font License.

The object stickers in `public/art/` were made with GPT image generation and are original designs. Card, brawler and map art loads from Supercell and Brawlify.

## Develop

Needs Node 24 and pnpm. Create `.dev.vars` with `BRAWL_STARS_API_TOKEN` and `CLASH_ROYALE_API_TOKEN`. Both keys must allow the [RoyaleAPI proxy](https://docs.royaleapi.com/proxy.html) address.

```sh
pnpm install
pnpm dev
curl "http://localhost:8787/cdn-cgi/handler/scheduled"   # run the sampler once
pnpm verify                                              # types and tests
```

## Deploy

```sh
pnpm run deploy                                # verify, migrate D1, deploy the Worker
pnpm smoke https://statsconnect.app
pnpm wrangler rollback                         # undo a bad deploy
```

A git push doesn't deploy. API keys are Worker secrets, set with `wrangler secret put`.

## Cost

It fits in the $5/month Workers Paid plan. At the current sample size, D1 writes should stay under 10 million rows a month (50 million are included) and storage well under 1 GB (5 GB included). What keeps it there:

- Crawlers get a 403 on player, clan and search pages. On the old site, crawlers caused most of the bill.
- Each visitor gets 40 lookups a minute.
- Pages are reused at the edge for 1 to 5 minutes and game data in D1 for 5 to 30.
- Pruning runs daily. Only trophy history (90 days) and player names (120 days) outlive a week.

Raising `SAMPLE_PLAYERS` in `src/stats.ts` raises D1 writes in proportion.
