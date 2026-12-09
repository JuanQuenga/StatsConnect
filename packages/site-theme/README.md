# @statsconnect/site-theme

Data and tokens for the Network Shell. No React.

| Module | What it holds |
| --- | --- |
| `src/games.ts` | The game registry: every ID scheme, route prefix, host, labels, title and theme colour. Import-free. |
| `src/skins/*.ts` | Game Skins: permanent accents, wordmark font, icon, entity names. |
| `src/seasons/<YYYY-MM>/` | One Season: `season.ts` (labels, accent overrides, focus points) plus its Art Slot images. |
| `src/seasons/current.ts` | One line selecting the live Season. |
| `src/brand/` | Permanent brand assets: portal frame, game icons, wordmark fonts. |
| `src/tokens.css` | Neutral shell tokens (`--sc-*` only), safe beside a legacy stylesheet. |
| `src/shell.css` | Applies the shell to a whole site: dark scheme, shadcn token names and the Tailwind 4 `@theme` mapping. |
| `src/vite-plugin.ts` | `statsConnectTheme()`: provides `virtual:statsconnect-skins.css` and `virtual:statsconnect-season-art`. |

```ts
// vite.config.ts
import { statsConnectTheme } from "@statsconnect/site-theme/vite-plugin";
export default defineConfig({ plugins: [statsConnectTheme(), /* … */] });
```

```ts
// app entry; add `/// <reference types="@statsconnect/site-theme/virtual" />` to a .d.ts
import "virtual:statsconnect-skins.css";
import { seasonArt } from "virtual:statsconnect-season-art";
```

Set `data-game="<id>"` on the shell root. The skins stylesheet then provides `--game-accent`, `--game-accent-2`, `--game-glow`, `--game-ground`, `--game-on-accent`, `--game-theme-color`, `--game-wordmark-font`, `--game-icon`, `--game-season-label`, `--game-art-<slot>`, `--game-art-hero-focus` and, for the Hub, `--game-art-hero-mobile-focus`. It also declares each wordmark `@font-face` (with the skin's `wordmarkWeight`). Image and font URLs go through Vite's asset pipeline, so they are hashed in build and respect the app `base`.

Each app sets `data-game` on `<html>`, statically in `index.html` and again in `mountApplication()`, so it also holds when the Hub's application shell mounts a Game Site. Putting it on `<html>` matters: a `:root` token such as `--primary: color-mix(…var(--game-accent)…)` resolves on the element that declares it, so `data-game` must be on that element, not below it.

- `--game-glow`: cool counter-light (Hub `--ambient-2`, Brawl `--chart-3`). Falls back to `accent2`.
- `--game-ground`: Phase 1 bridge. The saturated hue the legacy game chrome (page ground, cards, borders, nav bars) is mixed from, for example `color-mix(in oklab, color-mix(in oklab, var(--game-ground) 74%, white) 25%, black)`. Falls back to `accent`. It retires with the legacy stylesheets in Phase 3.
- `--game-art-scene-wide`: always defined. A game's own `scene-wide` slot, else its `scene`, else the Hub's `hero-wide`.

## Seasonal refresh

1. Copy `src/seasons/2026-12/` to `src/seasons/<YYYY-MM>/`.
2. Replace the images. Keep the slot file names (`hero.webp`, `scene.webp`, `bust.webp`; Hub `hero-wide.webp`, `hero-mobile.webp`). File names carry no year; Vite's content hash busts caches.
   - `hero`: 2400×1000, subject in the right 55%. `scene`: 1200×1090. `bust`: 512×512, transparent.
   - Hub `hero-wide`: 2400×1000. `hero-mobile`: 1080×1350.
   - `hero-subject` (optional): a transparent character cutout layered over the hero.
   - `scene-wide` (optional, about 3:1): a wide crop for the mobile nav bar and the Clash profile hero. Without it, `scene` is used.
3. Edit `season.ts` in the new folder: `id`, `label`, `accent`/`accent2`/`glow`/`ground` overrides, `heroFocus`, and the `art` list. Hero art is decorative (`alt=""`), so there is no alt text to translate.
4. Point `src/seasons/current.ts` at the new folder. Rolling back is reverting that line.
5. Run `pnpm --filter @statsconnect/site-theme test`. It fails when an accent is below 4.5:1 on `--sc-bg-0/1/2`, when ink on an accent is below 4.5:1, or when a required Art Slot file is missing. `app-css.test.ts` also scans app and nav CSS: text on an accent fill must be `var(--game-on-accent)`, and the declarations a refresh used to hand-edit must derive from `--game-*`. Restart running dev servers to pick up the new season.

Never write a season hex value into app CSS. Derive tints with `color-mix(in oklab, var(--game-accent) 10%, var(--sc-bg-0))`. Text on an accent fill is always `var(--game-on-accent)`, never white.

In TSX, use `seasonArt[gameId][slot]` from `virtual:statsconnect-season-art` for `<img>`/`<picture>` (hero art is decorative: `alt=""`). `site-nav` imports it only from `src/nav-art.ts`, which its `node --test` suites never load.

## Adding a game

1. Add an entry to `games` in `src/games.ts`. Every field is required, and tests check that IDs are unique.
2. Add `src/skins/<id>.ts` and register it in `src/skins/index.ts`. Typecheck fails until every registered game has a skin.
3. Add the game to the live `season.ts` with its `hero.webp`, `scene.webp` and `bust.webp`. Put its icon (and wordmark font, if self-hosted) under `src/brand/`.
4. Create `apps/<game>` and add host rules to `vercel.json`, which cannot import the registry.
