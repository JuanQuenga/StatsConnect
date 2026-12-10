# StatsConnect Brawl Stars Game Site

Live Brawl Stars statistics include players, clubs, maps, events, and official rankings. The Game Site is a React SPA built with Vite, TanStack Router and Query, Tailwind CSS v4, and shadcn/ui Base UI. Its server implementation lives in the Platform Backend's `brawl` namespace at `packages/backend/convex`. Convex HTTP Actions keep the Supercell API token out of the browser. It is served at `https://statsconnect.app/brawl-stars`.

## What Works

- Player search by tag — profile totals, complete loadouts, ranked snapshots, recent battles, 7/30/90-day analytics, streaks, heatmaps, mode/brawler splits, and share cards
- Saved/recent profiles, quick switching, preference import/export, installable PWA support, and optional live-rotation notifications
- Club search by tag — metadata, searchable/sortable roster, trophy/member history, prospective join/leave/role/trophy activity, community overview, and CSV export (`/bands` redirects to `/clubs`)
- Global and country player/club leaderboards, plus per-brawler trophy rankings
- Maps catalog and detail pages with live rotation, mode filters, archive toggle, teams, synergies, and actual opponent matchup evidence
- Searchable brawler directory and detail pages with catalog loadouts, map/mode performance, team synergies, counters, and official regional rankings
- Draft Lab personalized by player ownership, trophy bracket, active rotation, ally/enemy picks, bans, synergies, and observed matchups
- Account progression planner with resource estimates, meta-aware priorities, and an explainable readiness grade
- Meta research dashboard with grouping, trophy brackets, sample controls, comparison, shareable filters, and CSV export
- First-party map meta (win rate / use rate) aggregated from official battle logs; history begins prospectively when observations are ingested
- Typed localization across seven languages: English, Spanish, German, French, Portuguese, Japanese, and Korean
- Durable battle-log crawler with queue/run telemetry at `https://statsconnect.app/brawl-stars/beta`
- Current event rotation and brawler catalog artwork
- Loading, empty, invalid-tag, missing-configuration, and upstream-error states

The browser never receives the Supercell API token.

## Stack

- React 19 + Vite
- TanStack Router + TanStack Query
- Tailwind CSS v4 + shadcn/ui (Base UI / `base-nova`)
- Convex (HTTP Actions, schema, mutations, crons)
- Official Brawl Stars API for live player, club, battle, event, and ranking data
- BrawlAPI for public map/brawler/gamemode metadata
- Brawlify CDN for game artwork

## Setup

From the repository root:

```sh
pnpm install
pnpm --filter @statsconnect/backend dev
```

Create a key at [developer.brawlstars.com](https://developer.brawlstars.com), then store it only in Convex:

```sh
pnpm --dir packages/backend exec convex env set BRAWL_STARS_API_TOKEN your-token
```

The canonical `convex dev` process writes `VITE_CONVEX_URL` to `packages/backend/.env.local`. Copy that URL to the Brawl Stars frontend environment. The frontend converts a `.convex.cloud` URL to the matching `.convex.site` HTTP Actions URL. Set `VITE_CONVEX_SITE_URL` only when you need to override that conversion. See [`.env.example`](./.env.example).

In another terminal:

```sh
pnpm dev:brawlstats
```

### API IP allow-listing

Supercell API keys are tied to allowed source IPs. If the Convex deployment cannot use a directly allow-listed address, put a fixed-egress proxy in front of the official API and set:

```sh
pnpm --dir packages/backend exec convex env set BRAWL_STARS_API_BASE_URL https://your-proxy.example/v1
```

## Commands

Run these from the repository root:

```sh
pnpm --filter brawlstats.io typecheck      # BrawlStats TypeScript verification
pnpm dev:brawlstats                        # BrawlStats frontend development server
pnpm --filter @statsconnect/backend dev    # Canonical Convex development deployment
pnpm --filter brawlstats.io build          # Production frontend bundle
```

The root unified release deploys the Platform Backend. The Brawl Stars experience has no backend deploy command.

## Routes

The routes below are relative to `https://statsconnect.app/brawl-stars`.

- `/`
- `/players?tag=%23PLAYER_TAG`
- `/clubs?tag=%23CLUB_TAG` (and `/bands` → `/clubs`)
- `/leaderboards`
- `/maps`
- `/maps/$mapId`
- `/brawlers`
- `/brawlers/$brawlerId`
- `/assistant`
- `/progression?tag=%23PLAYER_TAG`
- `/meta`
- `/settings`
- `/gamemodes/$modeId`
- `/beta` (noindex crawler telemetry)

## StatsConnect hub

The global Games switcher links to `https://statsconnect.app/brawl-stars`, and saved profiles link to `https://statsconnect.app/brawl-stars/players?tag=TAG`. Switching games happens in place. The retired `bs.statsconnect.app` host redirects page for page. `VITE_STATSCONNECT_ORIGIN` identifies the Hub origin and defaults to `https://statsconnect.app`.

Old apex `/bs/*` and `/brawlstars/*` product URLs redirect to the Brawl host. Static assets retain the `/bs` namespace in the root Vercel build without redirects. Auth, profile, and locale cookies share `.statsconnect.app`, with legacy `.juanquenga.com` support retained.

The production Brawl host uses root-scope service-worker registration and an install manifest through host-qualified rewrites. Icons and cached assets retain `/bs` paths. Unified previews keep the existing path-scoped PWA.

## Map meta crawler

Map win/use rates are **first-party**, not scraped from Brawlify:

1. `/api/player` uses a shared read-through cache and ingests a fresh battle log without permanently tracking one-time lookups
2. A six-hour discovery job adds global ranking players and members of top clubs as durable targets
3. A two-minute worker claims due targets, polls battle logs adaptively, refreshes profiles separately, and backs off after failures
4. Aggregates live in `mapBrawlerStats`, `mapTeamStats`, and directional matchup records (deduped via `seenBattles`)
5. `/beta` exposes bounded queue health, API volume, ingestion coverage, and recent run history
6. A six-hour maintenance job removes expired dedupe records and telemetry

Crawler tuning is optional and belongs in Convex environment variables:

```sh
pnpm --dir packages/backend exec convex env set BRAWL_DISCOVER_LIMIT 200
pnpm --dir packages/backend exec convex env set BRAWL_CLUB_SEED 10
pnpm --dir packages/backend exec convex env set BRAWL_CRAWL_BATCH 8
pnpm --dir packages/backend exec convex env set BRAWL_CRAWL_REVISIT_MINUTES 30
```

Set `BRAWL_CRAWLER_ENABLED=false` for the crawler kill switch or `BRAWL_PUBLIC_API_ENABLED=false`
to stop new public upstream lookups while continuing to serve cached player responses. Public profile and battle-log
cache TTLs default to 900 and 120 seconds and can be changed with `BRAWL_PLAYER_PROFILE_CACHE_SECONDS` and
`BRAWL_PLAYER_BATTLE_CACHE_SECONDS`. The older `BRAWL_PROFILE_CACHE_TTL_SECONDS` and
`BRAWL_BATTLE_LOG_CACHE_TTL_SECONDS` names remain supported as fallback aliases.

Map detail UI hides tier lists until a brawler has enough picks (default 25).

Player, club, matchup, and time-series history is prospective because the official API only returns a short current battle log and live profile/club state. The Brawl Stars experience labels sample sizes and coverage instead of presenting inferred history as complete. The public metadata catalog also does not currently provide trustworthy ownership/pricing data for every Hypercharge, Buffie, skin, pin, or special gear, so unsupported economy claims remain explicitly excluded.

Credit BrawlAPI/Brawlify CDN for static artwork and map metadata only.

## Data and Assets

See [`ASSET_SOURCES.md`](./ASSET_SOURCES.md).

## License and Fan Content Notice

The source code is available under the PolyForm Noncommercial License 1.0.0. Third-party game artwork, logos, names, and other assets remain the property of their respective owners.

This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell. Supercell is not responsible for it. See [Supercell's Fan Content Policy](https://supercell.com/en/fan-content-policy/).
