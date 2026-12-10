# Serve every game from one origin

The Hub and every Game Site are served from `https://statsconnect.app`. Each Game Site lives under a readable path named after its game: `/brawl-stars` and `/clash-royale`. The persistent application shell already switches experiences in place on a single origin, so the Game Switcher, Omnisearch and connected-profile links no longer load a new document when they cross between games. The game registry (`packages/site-theme/src/games.ts`) owns each entry's route prefix and its retired homes.

We chose this over keeping `bs.statsconnect.app` and `cr.statsconnect.app` because a browser must load a fresh document whenever navigation crosses origins, which made every switch between games a full reload. We chose readable game paths over `/bs` and `/cr` so URLs say which game they belong to and match the game IDs used everywhere else.

## Consequences

Switching games is an in-place transition with history intact. One `robots.txt` and one sitemap index cover the network; each Game Site's sitemap sits inside its own path. The retired subdomains and the `/bs`, `/cr`, `/brawlstars` and `/clashroyale` prefixes redirect permanently, page for page, to the new paths, so search rankings may move while crawlers follow the redirects. The Brawl Stars install app is now scoped to `/brawl-stars/`; the retired subdomain serves a service worker that clears its caches, unregisters itself and moves open windows to the new address. Build output and asset namespaces follow the route prefixes (`dist/brawl-stars`, `/brawl-stars/assets`). Auth, profile and locale cookies already share `.statsconnect.app`, and the backend's allowed origins already include the apex host.

This supersedes the hosts and the "cross-game navigation loads a new document" consequence of ADR-0002, which still governs the single deployment, the Platform Backend and namespaced game data. ADR-0003 is unaffected.
