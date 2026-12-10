# Unified network architecture and design system

Status: accepted (2026-12-09). Governed by [ADR-0003](./adr/0003-unify-the-network-shell-and-game-skins.md), which supersedes the "each experience keeps its own design system, assets, fonts" consequence of ADR-0002. Implementation has not started.

## Decision summary

1. **One dark, dense, neutral shell for every site.** The Hub and both Game Sites render with the same surfaces, type scale, cards, tables, tabs and heroes. A game is recognisable by its accent, its art and its wordmark, and by nothing else.
2. **A game is a ~25-line Game Skin, a season is one folder.** Skins and seasons are typed data in a new `@statsconnect/site-theme` package. CSS never contains a game or season hex value.
3. **Keep three Vite apps. Do not merge routers now.** `apps/statsconnect/src/application-shell.ts` already is a shell that lazy-loads game modules. Merging routers buys little until the CSS is one system, and it puts the Brawl PWA scope and the per-host static pages at risk.
4. **Migrate in three phases, each shippable.** Phase 1 (tokens, season manifest, asset dedup) changes no pixels but ends the 23-file seasonal refresh. Phases 2 and 3 replace the visual systems route by route with URLs untouched.

New vocabulary for `CONTEXT.md`:

| Term | Meaning |
| --- | --- |
| **Network Shell** | The shared visual system and page templates used by the Hub and every Game Site. |
| **Game Skin** | The permanent declarative identity of one game: accents, wordmark, icon, theme colour. |
| **Season** | A dated overlay on a Game Skin: optional accent overrides plus that season's Art Slots. |
| **Art Slot** | A fixed-size, fixed-name image position that the shell fills from the current Season. |

The existing sentence "Each Game Site can retain its own visual system and assets" becomes "Each Game Site supplies a Game Skin and Season art to the shared Network Shell."

---

## 1. Why the current setup hurts velocity

Every number below was measured in this repo on 2026-12-09.

### The seasonal refresh in the working tree is the proof

The uncommitted "Season 90 / Toyland" refresh touches **23 files across three apps and one package** to change two palettes and a handful of images:

| What changed | Where | Count |
| --- | --- | --- |
| Palette tokens | `apps/brawlstats/src/index.css`, `apps/clashcrown/src/styles/globals.css`, `apps/clashcrown/src/styles/arena.css`, `apps/statsconnect/src/index.css`, `packages/site-nav/src/site-navigation.css` | 5 CSS files, 210 changed lines |
| Hand-retinted gradients | `rgba(11, 24, 56, …)` became `rgba(18, 15, 43, …)` and similar, one stop at a time | about 20 gradient stops |
| Images | nav scenes ×3 apps, hub feature art, CR and BS heroes | 17 binary files |
| Alt text | `home.heroAlt` in `apps/brawlstats/src/lib/i18n.ts` | 7 locales |

The same palette is written five times in five dialects. Clash Royale's accent is `--primary` in `globals.css`, `--cr-bar-top` in `arena.css`, `--sc-nav-accent` in `site-navigation.css` and `--game-accent` in the hub's `index.css`.

### Three CSS systems

| App | Stylesheets | Lines | Hex literals (unique) | `rgba()` | `!important` |
| --- | --- | --- | --- | --- | --- |
| `apps/clashcrown` | `globals.css` + `arena.css` + `activity.css` + 4 CSS modules | 8,717 | 727 (about 230) | 444 | 27 |
| `apps/brawlstats` | `index.css` | 808 | 49 (31) | 35 | 4 |
| `apps/statsconnect` | `index.css` | 613 | 102 (61) | 17 | 4 |
| `packages/site-nav` | `site-navigation.css` | 1,052 | 43 (30) | 56 | 5 |

- All three apps start from the same shadcn token names (`--background`, `--card`, `--primary`, …) but give them opposite meanings. In Clash Royale `--background` is dark `#0d0a22` while `--card` is white, because the "report sheets" are light pages on a dark wall. A component written for one app cannot be dropped into another.
- `globals.css` contains several generations of design: a "2026 shadcn/Base UI visual system" section starts at line 3067, layered over 3,000 lines of earlier rules, with `.site-frame-clash` overrides (266 occurrences across two files) on top.
- Clash Royale still carries its Next.js past: `src/pages/` next to `src/routes/`, shim components `Head.tsx`, `Link.tsx`, `Image.tsx`, a `NEXT_PUBLIC_` env prefix and a leftover `tailwind.config.cjs`.
- Hex values also live in TSX: 54 literals in 15 Brawl files, 41 in 6 Clash files.

### Three typography stacks

| Site | Display | Body | How it loads |
| --- | --- | --- | --- |
| Hub | `--font-display` says Space Grotesk, but five rules hardcode `"Barlow Condensed"` | Inter | Google Fonts, three families |
| Clash Royale | Supercell Magic | Proxima Nova, which is never loaded, so it falls back to Inter | `/fonts/supercell-webfont.ttf` + Google Fonts |
| Brawl Stars | Lilita One, TotalBlack VF, with a 0.14em ink text-stroke on every `h1` and `h2` | Proxima Nova (same fallback) | `@fontsource` dependency, Google Fonts and `/fonts/TotalBlackVF.otf` |
| Site Navigation | "SC Nav TotalBlack", "SC Nav Supercell" | Proxima Nova | Second copies of both game fonts under `/brand/nav/` |

Both game fonts ship twice per site, once from `public/fonts` and once from `public/brand/nav`.

### Three shells, three heroes, three component kits

- Layout shells: `apps/statsconnect/src/components/layout/AppShell.tsx` (47 lines), `apps/brawlstats/src/components/layout/AppShell.tsx` (40 lines) and `apps/clashcrown/src/components/portfolio/Layout.tsx` (202 lines).
- Heroes: the hub's hero is a `<picture>` in `routes/index.tsx`; Brawl uses `.brawl-hero` with a `--brawl-arena-image` custom property set inline in its `AppShell.tsx`; Clash uses `.royale-hero .arena-hero-frame-art` with the image URL hardcoded in `arena.css`, plus a separate `ArenaRouteHero` for inner pages.
- `HeroNews.tsx` exists twice (`apps/brawlstats/src/components/HeroNews.tsx`, `apps/clashcrown/src/components/portfolio/HeroNews.tsx`), about 45 lines each and already diverged.
- `components/ui/` exists three times. `button.tsx`, `card.tsx`, `input.tsx` and `skeleton.tsx` differ in every pairing; `card.tsx` is 67, 103 and 42 lines across the three apps.

### Duplicated assets that have already drifted

- `public/brand/nav/` is copied into all three apps: 11 files, 1.5 MB each, 33 files in total.
- The copies are no longer identical. `cosmo-bust.png` and `ronin-bust.png` in the hub differ from the game copies, and `portal-frame.png` in Clash differs from the other two.
- The same season image is stored under more names again. `clash-nav-scene.webp` (three copies) is byte-identical to `apps/clashcrown/public/images/backgrounds/hero-home-2026.webp`. `brawl-nav-scene.webp` is identical to the hub's `brawl-stars-2026-feature.webp`, and `hub-nav-scene.webp` to `hub-worlds-2026-wide.webp`. One Clash Royale image is committed four times.
- In production the game copies are probably dead weight: the nav CSS requests `/brand/nav/…` as an absolute path, which resolves to the hub's copy in the shared `dist/`. The game copies appear to exist only so `pnpm dev:brawlstats` and `pnpm dev:clashcrown` work standalone. I did not confirm this against production request logs.

### The game list is declared in at least seven places

Adding a fourth game means editing each of these by hand:

| File | Declaration |
| --- | --- |
| `scripts/production-delivery.ts` | `DeliveryAppId`, `deliveryApps`, `publicAppOrigin`, `applicationShellMetadata` |
| `apps/statsconnect/src/application-shell.ts` | `ApplicationId`, and `isApplicationShellManifest` hardcodes both games |
| `packages/site-nav/src/SiteNavigation.tsx` | `SiteId`, the game list at lines 79–80, icon and bust ternaries at lines 245, 261 and 527 |
| `packages/site-nav/src/site-navigation.css` | `[data-site="…"]` blocks |
| `apps/statsconnect/src/lib/contracts.ts` | `GameId`, game list |
| `shared/site-routes.ts` | a different `SiteId` (`"bs" \| "cr" \| "hub"`) and `siteOrigins` |
| `vercel.json` | host-qualified redirects, rewrites and headers |

There are three ID schemes for the same thing: `clashcrown`, `clash-royale` and `cr`. Theme colours have drifted too: `applicationShellMetadata` says Brawl is `#0a101a` and Clash is `#15102a`, while their `index.html` files say `#11132b` and `#031020`.

### One accessibility bug the current system cannot catch

The seasonal Brawl palette sets `--accent: #ff4f9a` with `--accent-foreground: #ffffff`. That pair is 3.07:1, below the 4.5:1 AA threshold for text. A typed manifest with a contrast test would reject it at build time.

---

## 2. Target architecture

### Package layout

Names follow the existing `@statsconnect/site-*` convention.

```
packages/
  site-theme/                     NEW: data and tokens, no React
    src/
      games.ts                    game registry, import-free (like shared/site-routes.ts)
      skins/
        hub.ts
        clash-royale.ts
        brawl-stars.ts
      seasons/
        current.ts                one line: which season folder is live
        2026-12/
          season.ts               accent overrides, art focus points
          hub/        hero-wide.webp  hero-mobile.webp
          clash-royale/  hero.webp  scene.webp  bust.webp
          brawl-stars/   hero.webp  scene.webp  bust.webp
      brand/                      portal-frame.webp, game icons, wordmark fonts (one copy)
      tokens.css                  neutral shell tokens and Tailwind @theme mapping
      vite-plugin.ts              emits skins.css from the manifests
      contrast.test.ts            every accent against every surface
  site-ui/                        NEW: React primitives and page templates
    src/
      primitives/                 Button, Card, StatCard, DataTable, Tabs, Badge, Input, Skeleton, Dialog, Menu
      patterns/                   PlayerHeader, GameHero, HeroNews, LeaderboardTable, MetaTierList, Omnisearch
      templates/                  SiteFrame, HubHome, GameLanding, ProfilePage, RankingPage
  site-nav/                       existing: consumes site-theme, loses its [data-site] colour blocks
```

`site-nav` stays a separate package, as ADR-0001 requires. `site-ui` depends on `site-theme` and `site-nav` and never the reverse.

### The neutral shell

One look for every site: charcoal-slate surfaces, hairline borders instead of shadows, tabular numerals, condensed uppercase display type, 14px body. Density is the brand. A player's profile page should show trophies, win rate, current deck and last ten battles without scrolling on a 1440×900 screen.

Rules that make it hold together:

- **Accent is a signal and never a surface.** It may colour the active tab indicator, the primary button, links, focus rings, the first chart series and the hero's ambient tint. Cards, tables and page backgrounds are always neutral. This is what makes a season cheap: no surface carries a game hex.
- **Ambient tint is derived.** The hero and page top use `color-mix(in oklab, var(--game-accent) 10%, var(--sc-bg-0))`. Nobody hand-writes a gradient stop for a season again.
- **Text on accent is always ink** (`#0b0d12`), never white. Every accent in section 3 clears 5.8:1 against ink.
- **Game fonts appear in exactly one place**: the wordmark slot in the Site Navigation and the Game Landing hero. Supercell Magic and Lilita One do not style headings, buttons or stats.
- **Dark only.** `color-scheme: dark` everywhere. Clash Royale's light report sheets retire. Token names are semantic so a light scheme could be added later as one `[data-scheme="light"]` block, but it is out of scope.

### Game Skins

A skin is permanent identity. It is typed, import-free data:

```ts
// packages/site-theme/src/skins/clash-royale.ts
export const clashRoyale = {
  id: "clash-royale",
  shortId: "cr",
  label: "Clash Royale",
  accent: "#4a9bf0",        // royal blue, from the pre-season --cr-bar-top
  accent2: "#ffd45c",       // crown gold, the existing --gold
  wordmarkFont: "Supercell Magic",
  wordmarkFile: "supercell-webfont.ttf",
  icon: "clash-royale.png",
  entityNames: { player: "Player", group: "Clan" },
} as const satisfies GameSkin;
```

`games.ts` is the single registry that the seven places listed in section 1 read from: delivery app ID, route prefix, production host, shell ID and labels. `production-delivery.ts`, `application-shell.ts`, `SiteNavigation.tsx`, `contracts.ts` and `shared/site-routes.ts` each derive their unions from it. `vercel.json` cannot import, so `scripts/seo-files.test.ts` gains a check that every registered game has its host rules.

The Vite plugin turns skins and the live season into one stylesheet:

```css
/* generated: virtual:statsconnect-skins.css */
[data-game="clash-royale"] {
  --game-accent: #c77dff;                 /* season override of #4a9bf0 */
  --game-accent-2: #efd67d;
  --game-wordmark-font: "Supercell Magic";
  --game-art-hero: url("…/clash-royale/hero-3f9a.webp");
  --game-art-hero-focus: 68% 35%;
  --game-art-scene: url("…/clash-royale/scene-a1c2.webp");
}
```

The shell sets `data-game` once on its root element. That attribute already exists in the hub (`[data-game="clash-royale"]` in `apps/statsconnect/src/index.css`) and as `data-site` on the nav. No app writes a layout override per game. If a game needs a structurally different widget (a Brawl 3D model viewer, a Clash deck builder), it is a component inside a template's content slot and it uses the same tokens.

Adding Clash of Clans or Squad Busters becomes: one skin file, one season folder with three images, one entry in `games.ts`, and a new `apps/<game>` that composes templates.

### Season pipeline

```ts
// packages/site-theme/src/seasons/2026-12/season.ts
export const season = {
  id: "2026-12",
  games: {
    hub:            { heroFocus: "50% 40%" },
    "clash-royale": { label: "Season 90", accent: "#c77dff", accent2: "#efd67d", heroFocus: "68% 35%" },
    "brawl-stars":  { label: "Toyland",   accent: "#ff4f9a", accent2: "#ffd23f", heroFocus: "70% 30%" },
  },
} as const satisfies Season;
```

Art Slots are fixed by name and size, and found by convention at `seasons/<id>/<game>/<slot>.webp`:

| Slot | Size | Used by | Replaces today |
| --- | --- | --- | --- |
| `hero` | 2400×1000, subject in the right 55% | Game Landing hero, inner-page hero strip | `home-hero-v2.webp`, `hero-home-2026.webp`, `brawlstats-hero-official.webp`, `brawlstats-arena.webp` |
| `scene` | 1200×1090 (the 1.1 ratio of `.game-channel__scene`) | Hub game tile, connect page, Game Switcher, mobile nav bar, OG fallback | `*-nav-scene.webp` ×3, `*-2026-feature.webp` |
| `bust` | 512×512, transparent | Mobile portal bar, Game Switcher rows | `cosmo-bust.*`, `ronin-bust.*` |
| `hero-wide`, `hero-mobile` (hub only) | 2400×1000, 1080×1350 | Hub homepage | `hub-worlds-2026-wide.webp`, `hub-worlds-2026-mobile.webp` |

A seasonal refresh is then:

1. Copy `seasons/2026-12/` to `seasons/2027-01/`.
2. Replace up to three images per game.
3. Edit accents and focus points in `season.ts`.
4. Point `seasons/current.ts` at the new folder.

That is one folder and one one-line change, against today's 23 files. Rolling back is reverting the one line. `contrast.test.ts` fails the build if a season accent drops below 4.5:1 on any surface.

Two details remove the remaining manual edits:

- Hero art becomes decorative (`alt=""`), as the hub's already is. That removes the `home.heroAlt` key and its seven translations. If you would rather keep described art, the season manifest carries an `alt` record per locale instead; either way `i18n.ts` stops changing each season.
- Filenames carry no year. Cache busting comes from Vite's content hash.

---

## 3. Layout, templates and tokens

### Colour tokens

Neutral shell (contrast ratios are against `--sc-bg-0`, `--sc-bg-1`, `--sc-bg-2`):

| Token | Value | Role | Contrast |
| --- | --- | --- | --- |
| `--sc-bg-0` | `#0b0d12` | Page canvas | |
| `--sc-bg-1` | `#12151c` | Cards, table body, nav | |
| `--sc-bg-2` | `#191d26` | Inputs, row hover, table header, nested panels | |
| `--sc-bg-3` | `#212632` | Popovers, menus, dialogs | |
| `--sc-line-1` | `#232937` | Hairline dividers and card borders | |
| `--sc-line-2` | `#323a4b` | Control borders, emphasised dividers | |
| `--sc-fg-1` | `#f2f4f8` | Primary text and stat values | 17.7 / 16.6 / 15.3 |
| `--sc-fg-2` | `#a9b1c1` | Secondary text and labels | 9.0 / 8.5 / 7.8 |
| `--sc-fg-3` | `#7f889b` | Captions, placeholders, column headers | 5.5 / 5.1 / 4.7 |
| `--sc-ink` | `#0b0d12` | Text on any accent fill | |

Semantic:

| Token | Value | Role |
| --- | --- | --- |
| `--sc-positive` | `#3ecf8e` | Wins, trophy gains, above-average |
| `--sc-negative` | `#f0556a` | Losses, trophy drops |
| `--sc-warning` | `#f5b83d` | Stale data, caution |
| `--sc-info` | `#5aa9ff` | Neutral highlights |
| `--sc-rank-1`, `-2`, `-3` | `#f2c14e`, `#c3cbd6`, `#c98a5b` | Podium rows |

Game accents:

| Game | Skin accent | Skin accent 2 | Current season override |
| --- | --- | --- | --- |
| Hub | `#a99af0` (existing hub `--accent`) | `#7cc6df` | none |
| Clash Royale | `#4a9bf0` | `#ffd45c` | `#c77dff`, `#efd67d` |
| Brawl Stars | `#ffd21f` | `#3ad6ff` | `#ff4f9a`, `#ffd23f` |

All skin and season accents measure between 5.5:1 and 13.7:1 on the three surfaces. `tokens.css` maps the shell onto the shadcn names all three apps already use (`--background: var(--sc-bg-0)`, `--card: var(--sc-bg-1)`, `--primary: var(--game-accent)`, `--primary-foreground: var(--sc-ink)`, and so on), so existing Tailwind classes such as `bg-card` and `text-muted-foreground` keep working during migration.

### Typography

Two families for the whole network: **Barlow Condensed** (display) and **Inter** (everything else). Both are already loaded by the hub. Space Grotesk, Lilita One, TotalBlack and Supercell Magic leave the general stack; the last two survive only as wordmark fonts.

| Token | Family, weight | Size / line height | Use |
| --- | --- | --- | --- |
| `display-xl` | Barlow Condensed 700, uppercase | 56 / 56 (clamps to 36 on mobile) | Landing hero title |
| `display-lg` | Barlow Condensed 700, uppercase | 40 / 44 | Player name, page title |
| `title-lg` | Inter 650 | 24 / 30 | Section headings |
| `title` | Inter 600 | 18 / 24 | Card titles |
| `body` | Inter 400 | 14 / 20 | Default text, table cells |
| `body-lg` | Inter 400 | 16 / 24 | Editorial and news copy |
| `label` | Inter 600, uppercase, +0.06em | 12 / 16 | Stat labels, column headers, tabs |
| `caption` | Inter 500 | 11 / 14 | Timestamps, footnotes |
| `stat-xl` | Barlow Condensed 700, tabular | 36 / 36 | Hero stats |
| `stat` | Inter 650, tabular | 20 / 24 | Stat card values |

No text-stroke and no text-shadow anywhere in the shell. Every number uses `font-variant-numeric: tabular-nums`.

### Spacing, radius, elevation

| Scale | Values |
| --- | --- |
| Spacing (4px base) | 4, 8, 12, 16, 24, 32, 48, 64 |
| Radius | 8 badges and chips, 12 controls, 22 cards and tables, 32 hero and dialogs, 999 pills; continuous (squircle) corners via `corner-shape` where supported |
| Page width | 1280px, the one value all four stylesheets already agree on |
| Gutters | 16 mobile, 24 tablet, 32 desktop |
| Row heights | 40 table row, 36 control, 28 compact control |

Elevation is expressed with surface and border, with a shadow only on floating layers:

| Level | Surface | Border | Shadow |
| --- | --- | --- | --- |
| 0 Canvas | `bg-0` | none | none |
| 1 Card | `bg-1` | `line-1` | none |
| 2 Nested, hover | `bg-2` | `line-2` | none |
| 3 Floating | `bg-3` | `line-2` | `0 12px 32px rgb(0 0 0 / .5)` |

### Global topbar, Game Switcher and Omnisearch

Two sticky rows, 36px and 52px. Today's rows are 40px and 62px.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◈ StatsConnect │ ▣ Hub  ▣ Clash Royale  ▣ Brawl Stars │        EN ▾   Account │  36  network row
├──────────────────────────────────────────────────────────────────────────────┤
│ [CR wordmark]  Players  Clans  Decks  Meta  Leaderboards  Cards  News         │
│                                   [ 🔍 Search player, clan or #tag      ⌘K ]  │  52  site row
└──────────────────────────────────────────────────────────────────────────────┘
   accent: 2px underline on the active link, wordmark in the game font
```

- The **Game Switcher** stays in the network row, as `CONTEXT.md` requires exactly one. Each entry shows the game icon and a 2px accent underline when current. New games appear automatically from `games.ts`.
- **Omnisearch** replaces the per-site search forms. It builds on the existing `SiteSearch` component and is opened by clicking it, by `⌘K`, or by `/`.

```
┌ 🔍 #2PP0LYQ ──────────────────────────────────────── esc ┐
│ OPEN TAG                                                  │
│  ▣ Clash Royale   Player #2PP0LYQ                    ↵   │  current game first
│  ▣ Clash Royale   Clan #2PP0LYQ                           │
│  ▣ Brawl Stars    Player #2PP0LYQ                         │
│ TRACKED                                                   │
│  ▣ juanq          Clash Royale · 7,412 🏆                 │  Profile Tracking
│ RECENT                                                    │
│  ▣ Toy Soldiers   Brawl Stars club                        │  Personalization Store
└───────────────────────────────────────────────────────────┘
```

  - Input that matches the Supercell tag alphabet (the same `[0289PYLQGRJCUV]{3,15}` pattern `vercel.json` uses) offers direct "open tag" rows per game. A tag does not say which game it belongs to, so the current Game Site ranks first and the Hub shows all games equally.
  - Anything else is a name search against whatever each game already exposes (Clash has `clans/search`).
  - Empty state shows tracked profiles from Profile Tracking, then recent visits from the Game Site's Personalization Store.
  - Cross-game results are plain links to the other host, which keeps the "cross-game navigation loads a new document" rule from ADR-0002.

- Mobile keeps the bottom portal bar. Its background becomes the `scene` slot and its character the `bust` slot, both from the season.

### Hub homepage

```
┌ topbar ──────────────────────────────────────────────────────────────────────┐
├──────────────────────────────────────────────────────────────────────────────┤
│  ONE HUB FOR YOUR GAME STATS                        ░░ hero-wide art ░░░░░░░ │
│  [ 🔍 Search any player, clan or club                               ]        │
│  Tracked: ▣ juanq (CR)  ▣ juanq (BS)  + Connect a profile                    │
├──────────────────────────────────────────────────────────────────────────────┤
│ GAMES                                                                        │
│ ┌ scene art ─────────────┐ ┌ scene art ─────────────┐ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┐ │
│ │ CLASH ROYALE           │ │ BRAWL STARS            │ │  next game          │ │
│ │ Season 90              │ │ Toyland                │ │                     │ │
│ │ Players · Meta · Decks │ │ Players · Maps · Meta  │ │                     │ │
│ └────────────────────────┘ └────────────────────────┘ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┘ │
├──────────────────────────────────────────────────────────────────────────────┤
│ YOUR PROFILES (signed in)         │ LIVE ACROSS THE NETWORK                  │
│ PlayerHeader compact ×n           │ Top deck today · Best map now · News     │
└──────────────────────────────────────────────────────────────────────────────┘
```

Game tiles are a uniform grid of identical cards, each tinted by its own `data-game`. This replaces the two hand-positioned `.game-channel` tiles with `nth-child` clip-paths and offsets, which cannot take a third game.

### Game Landing hero (identical for every game)

```
┌ topbar ──────────────────────────────────────────────────────────────────────┐
├──────────────────────────────────────────────────────────────────────────────┤
│ SEASON 90 · label                                                            │
│ CLASH ROYALE STATS         display-xl          ░░░░░ hero art slot ░░░░░░░░░ │
│ Track players, clans, decks and the live meta. ░░ focus from season.ts ░░░░░ │
│ [ 🔍 Player or clan #tag                    Search ]  ░░░░░░░░░░░░░░░░░░░░░░ │
│ ◦ Players ◦ Clans   Recent: ▣ juanq ▣ Toy Soldiers                           │
├───────────────────────────────┬──────────────────────────────────────────────┤
│ FEATURED META                 │ NEWS                                         │
│ 3 StatCards: top deck/brawler,│ HeroNews: 3 headlines with date              │
│ win rate, usage, 7-day trend  │                                              │
├───────────────────────────────┴──────────────────────────────────────────────┤
│ EXPLORE   [Cards] [Decks] [Leaderboards] [Meta]     4–6 uniform link cards   │
└──────────────────────────────────────────────────────────────────────────────┘
```

`GameHero` takes `title`, `tagline`, `searchContexts`, `featured` and `news`. Art, focus point, accent and season label come from CSS variables, so the component has no game conditionals. Height is fixed at 360px desktop and 280px mobile. The left 45% carries a `bg-0` scrim so copy never sits on raw art.

### Player Profile header

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ┌────┐ JUANQ                    display-lg         [★ Track] [↻ Refresh] [⤴] │
│ │icon│ #2PP0LYQ · ▣ Toy Soldiers · Arena 23 · updated 2m ago                 │
│ └────┘                                                                       │
│ ┌ TROPHIES ─┐ ┌ BEST ─────┐ ┌ WIN RATE ─┐ ┌ WINS ─────┐ ┌ 3-CROWNS ─┐       │
│ │ 7,412 ▲38 │ │ 7,650     │ │ 54.2%     │ │ 3,120     │ │ 1,044     │       │
│ └───────────┘ └───────────┘ └───────────┘ └───────────┘ └───────────┘       │
├──────────────────────────────────────────────────────────────────────────────┤
│ Overview   Battles   Decks   Upgrades   History          ← Tabs, accent line │
└──────────────────────────────────────────────────────────────────────────────┘
```

- `PlayerHeader` takes an avatar, name, tag, a group link (clan or club, labelled from the skin's `entityNames`), up to six `StatCard`s and tab definitions. Clash and Brawl pass different stats into the same slots.
- A 10% ambient tint is the only game colour on the card; no accent stripe on any edge.
- The Track button is the shared Profile Tracking contract, in the same position on every game.
- Tabs map to routes that already exist (`players/$tag`, `players/$tag_.history`, `players/$tag_.upgrades`), so no URL changes.

### Meta and Leaderboards grammar

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ LEADERBOARDS                                             updated 5m ago      │
│ Players │ Clans │ (game-specific tabs)                                       │
│ [Region ▾] [Season ▾] [Mode ▾]                          [ 🔍 filter rows ]   │  FilterBar
├────┬──────────────────────────────┬──────────┬─────────┬─────────┬───────────┤
│ #  │ PLAYER                       │ TROPHIES │ WIN %   │ CLAN    │ TREND     │  sticky header, bg-2
├────┼──────────────────────────────┼──────────┼─────────┼─────────┼───────────┤
│ 1  │ ▣ name  #tag                 │   9,120  │  61.0%  │ ▣ name  │ ▁▂▄▆      │  rank-1 tint
│ 2  │ …                            │          │         │         │           │  40px rows
└────┴──────────────────────────────┴──────────┴─────────┴─────────┴───────────┘
```

Every ranking or meta page is: page title row, `Tabs`, `FilterBar`, then one `DataTable` or `TierList`. Rules:

- Entity column left-aligned with a 24px icon; every numeric column right-aligned and tabular.
- Sortable headers; the sorted column's header takes the accent.
- Win and usage rates get an inline bar (`--sc-positive` or `--sc-fg-3`) behind the number so a table reads as a chart.
- On mobile the table keeps rank, entity and one primary metric; other columns move into an expandable row. No horizontal scroll.
- Meta pages may swap the table for a `TierList` (rows S to D of entity chips) under the same tabs and filters.

---

## 4. Repository and build architecture

### Recommendation: keep three Vite apps, share two packages

| | Three apps + `site-theme` + `site-ui` (recommended) | One TanStack Router app with lazy game modules |
| --- | --- | --- |
| What already exists | `runUnifiedBuild()` builds hub then both games in parallel into `dist/`, `dist/bs`, `dist/cr`. `application-shell.ts` lazy-loads a game's entry and styles from `application-shell-manifest.json`. | Would replace the shell, the manifest, three `routeTree.gen.ts` files and three `vite.config.ts` files. |
| CSS safety during migration | The shell toggles each app's stylesheets with `media="not all"`. 8,700 lines of legacy Clash CSS cannot leak into other sites. | All CSS loads into one document. Legacy global classes (`.card`, `.primary-button`, and `:root` tokens with opposite meanings) collide until Phase 3 is finished. |
| Bundle isolation | `three` ships only with Brawl, `recharts` only with Clash, by construction. | Achievable with route-level splitting, but one bad import pulls `three` into the hub. |
| Brawl PWA | Root-scope service worker on `bs.statsconnect.app` through host rewrites, path-scoped on previews. Unchanged. | One app across three hosts needs the service worker scope redesigned. |
| SEO surface | `shared/site-routes.ts`, `writeStaticSitePages()` and the `vercel.json` host rules are untouched. | Route trees merge; per-host root-relative paths (`/players/:tag` means different things on each host) need a host-aware router. |
| User-visible gain | Same as the alternative. | None extra. ADR-0002 already makes cross-game navigation a full document load, so a merged router does not make switching games faster. |
| Build | Three Vite builds, two in parallel. | One build, somewhat faster and one dependency graph. |
| Adding a game | New `apps/<game>` (about 200 lines of config and root route) plus registry entry. | New folder of routes. Slightly less boilerplate. |
| Risk | Low. Packages are additive. | High. A rewrite of delivery during a visual migration. |

The single-app option solves a problem you mostly do not have (the shell already lazy-loads games) while removing the isolation that makes the CSS migration safe. Revisit it after Phase 3. At that point the three apps will be thin route folders over shared templates, legacy CSS will be gone, and consolidation becomes a mechanical change that can be judged on build time alone.

Vercel constraints that the recommended path respects:

- One project, `outputDirectory: dist`, `buildCommand: pnpm build:vercel`. No change.
- `scripts/vercel-ignore.sh` already excludes `docs/**`, `apps/ios/**` and `*.md`; changes under `packages/site-theme` correctly trigger a build.
- `api/profile-image.ts` bundles fonts through `includeFiles` paths under `apps/clashcrown/public/fonts` and `apps/brawlstats/public/fonts`. If the wordmark fonts move into `site-theme`, that glob must move in the same commit. Leave the OG fonts where they are in Phase 1.
- `writeApplicationShellManifest()` reads `themeColor` and `title` from `applicationShellMetadata`. Derive both from the skin so the drift described in section 1 cannot recur.

### Asset deduplication

1. Move the single source of `public/brand/nav/*` into `packages/site-theme/src/brand/` and the season images into `seasons/<id>/`.
2. In `site-navigation.css`, change `url("/brand/nav/…")` to relative URLs into the package. In `SiteNavigation.tsx`, replace the string paths at lines 82, 528–530 and 636–640 with imports. Vite resolves both, hashes the files and emits them into each app's own `assets/` directory.
3. Delete the three `apps/*/public/brand/nav/` directories and the duplicate hero and feature files.

Result: 33 nav files become 8 (the `.png` twins of the `.webp` files go too, since nothing in `site-nav` references them), and each season image exists once. The built output still contains one hashed copy per app, which costs about 1 MB of deploy size and nothing at runtime, and it keeps `pnpm dev:brawlstats` working standalone.

Two exceptions need stable, unhashed URLs and stay in `public/`: the font preload in `apps/brawlstats/index.html`, and any image referenced by the pre-rendered HTML in `shared/site-page-html.ts` or by Open Graph tags. Check both before deleting files.

---

## 5. Phased migration

Estimates assume one developer working with an agent. They are my judgement from the file counts above and are not measured.

### Phase 0: decide (half a day)

- Write ADR-0003 superseding the "each experience keeps its own design system" consequence of ADR-0002.
- Add Network Shell, Game Skin, Season and Art Slot to `CONTEXT.md`.
- Commit or park the current seasonal working tree first. Phase 1 moves the same files.

### Phase 1: tokens, season manifest, asset dedup (3–4 days, no visual change)

| Step | Milestone |
| --- | --- |
| Create `packages/site-theme` with `games.ts`, three skins and the `2026-12` season, encoding today's exact values | `contrast.test.ts` runs in `pnpm test` (expect it to flag the white-on-pink pair) |
| Vite plugin emits `skins.css`; each app imports it | `--game-accent` and art variables present on all three sites |
| Repoint existing variables at the generated ones: `--sc-nav-accent`, `--cr-bar-top`, hub `--game-accent`, Brawl `--primary`. Replace literal gradient stops with `color-mix()` from the base colour | Changing one hex in `season.ts` retints all three sites and the nav |
| Move nav and season images into the package; delete the 33 duplicated files | `git ls-files 'apps/*/public/brand/nav'` is empty |
| Derive IDs, origins and theme colours from `games.ts` in `production-delivery.ts`, `application-shell.ts`, `site-nav`, `contracts.ts` and `shared/site-routes.ts` | `pnpm test:delivery` and `pnpm typecheck` pass |

Exit test: a dry-run season (new folder, different accents and placeholder art) is a diff of one folder plus one line, and all three sites pick it up. Phase 1 alone delivers the "single manifest" goal even if Phases 2 and 3 never happen.

### Phase 2: shared primitives and shell (5–7 days)

| Step | Milestone |
| --- | --- |
| `tokens.css` with the neutral palette, type scale and Tailwind `@theme` mapping | Importable, not yet applied to game sites |
| `site-ui` primitives: Button, Card, StatCard, Badge, Input, Tabs, DataTable, Skeleton, Dialog, Menu. Start from the Brawl `components/ui` set, which is the most complete (11 components) | One story or test page per primitive in the hub |
| Patterns: `SiteFrame`, `GameHero`, `HeroNews`, `PlayerHeader`, `FilterBar`, `Omnisearch` | Replaces both `HeroNews.tsx` copies |
| Restyle `site-nav` to neutral tokens; delete its `[data-site]` colour blocks; add Omnisearch | Nav identical on all hosts apart from accent and wordmark |
| Rebuild the Hub on the templates. It is the smallest app (11 routes, 613 CSS lines) and already dark | Hub ships on the Network Shell; `apps/statsconnect/src/index.css` under 100 lines |

The Hub goes first because it is low-risk and proves every template except the profile tabs.

### Phase 3: migrate the Game Sites (Brawl 4–6 days, Clash 8–12 days)

Brawl first: it is already dark, already Tailwind-first, and has 808 lines to remove. Clash last: it has 8,700 lines, inverted token meanings and the Next.js shims.

Method, per route:

1. Put the legacy stylesheet in a low-priority cascade layer (`@import "./globals.css" layer(legacy)`), so `site-ui` components win without `!important`. The 27 existing `!important` rules in `globals.css` need individual attention because important declarations in earlier layers beat later ones.
2. Rebuild one route on a template. Order by template reuse: leaderboards and meta (`RankingPage`), then home (`GameLanding`), then players and clans (`ProfilePage`), then cards, decks and tools.
3. Delete that route's legacy rules in the same PR.
4. Ship. Each route is independently releasable.

SEO and routing guardrails:

- No path, redirect, rewrite or header changes. `shared/site-routes.ts`, `vercel.json` and `scripts/seo-files.ts` are not touched in this phase.
- `writeStaticSitePages()` pre-renders from `shared/site-page-html.ts`, which is independent of app CSS. Titles, descriptions and static bodies stay byte-identical; assert that in `scripts/seo-files.test.ts` by snapshotting `dist/pages/**` head tags before and after.
- Keep each `h1` text and heading order per route. Only presentation changes.
- Keep `/beta` and profile `X-Robots-Tag` behaviour as is.
- Add a line-count ratchet test: `globals.css` and `arena.css` may only shrink. Phase 3 is done when both are deleted.
- Compare Core Web Vitals per host in Vercel Analytics for a week after the home and player routes ship. The hero image is the LCP element on both landings, so preload the `hero` slot.

Also remove while in there: `src/pages/` and the `Head`, `Link`, `Image` shims in Clash, `tailwind.config.cjs`, the `NEXT_PUBLIC_` env prefix, `@fontsource/lilita-one`, and the Google Fonts requests for Space Grotesk and Lilita One.

### Phase 4 (optional): consolidate apps

Only if build time or config duplication is a measured problem after Phase 3. By then it is a routing change with no design risk.

### Milestones at a glance

| After | You can |
| --- | --- |
| Phase 1 | Run a seasonal refresh from one folder; add a game's identity in one file |
| Phase 2 | See the Hub and the Site Navigation on the new look; build new pages from templates |
| Phase 3 (Brawl) | Show two of three sites as one product |
| Phase 3 (Clash) | Delete 8,700 lines of legacy CSS; onboard a new game in days |

## Resolved decisions

The owner resolved these on 2026-12-09:

1. **Full unification.** Phases 0–3 go ahead. Clash's light report sheets and Brawl's ink-outlined panels retire in favour of the Network Shell.
2. **Hero alt text.** Seasonal hero artwork is decorative (`alt=""`), so a Season swap needs no locale edits.
3. **Fonts.** Barlow Condensed (display) and Inter (body) for the network; game fonts survive only as wordmark fonts. Self-hosting through `site-theme` is not yet decided.
4. **Apps.** Keep three Vite apps and do not merge routers. Revisit after Phase 3.
