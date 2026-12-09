# @statsconnect/site-ui

React 19 primitives, patterns and page templates for the Network Shell
([ADR-0003](../../docs/adr/0003-unify-the-network-shell-and-game-skins.md),
[blueprint §2–3](../../docs/unified-network-architecture.md)). Depends on
`@statsconnect/site-theme` (tokens, registry, skins) and `@base-ui/react`. Never
imported by `site-theme` or `site-nav`.

Gallery: `/dev/ui` in the Hub (`?game=hub|clash-royale|brawl-stars`, `?only=<section>`).

## Using it in an app

```ts
// once, in the app entry (after the app's own CSS)
import "virtual:statsconnect-skins.css"; // already imported by all three apps
import "@statsconnect/site-ui/styles.css"; // also pulls in site-theme tokens.css
```

```tsx
import { SiteUiLinkProvider, type SiteUiLinkComponent } from "@statsconnect/site-ui";
import { Link } from "@tanstack/react-router";

const RouterLink: SiteUiLinkComponent = ({ href, ...props }) => <Link to={href as never} {...props} />;

<SiteUiLinkProvider component={RouterLink}>{/* routes */}</SiteUiLinkProvider>;
```

### Links

Every component takes plain `href` strings. Internal hrefs render through the
component given to `SiteUiLinkProvider` (the app's router), external ones
(`https:`, `mailto:`, `//…`) always render a plain `<a>`. Without a provider,
links are plain anchors. This mirrors `linkAdapter` in `@statsconnect/site-nav`.

### Styling rules for a migrating route

- `styles.css` uses only `sc-*` class names and only `--sc-*` / `--game-*`
  custom properties. It never reads shadcn names (`--background`, `--card`,
  `--primary`…), so it renders the same inside Clash's inverted legacy tokens.
- The stylesheet is unlayered, single-class, `:where()` resets, no
  `!important`. Put the legacy stylesheet in `@layer legacy` and site-ui wins.
- Do not restyle site-ui with Tailwind utilities or app classes. Lay out *around*
  components with the app's own classes; inside them, pass props.
- No game conditionals: art, focus point, accent and season label come from the
  `data-game` in scope (`<html>`, or a nested element such as a Hub game tile).
  Game-specific content goes in props and slots.
- Numbers: pass formatted strings; site-ui renders them tabular.
- `sc-nav*`, `sc-search*` and `sc-omni*` belong to `site-nav`; site-ui never
  defines them (a test enforces it).
- Tests in `src/styles.test.ts` fail on colour literals, shadcn token reads,
  `!important`, `@layer`, text-shadow/stroke, id selectors, wordmark fonts
  outside the hero wordmark, and game conditionals.

## Layout

| Export | What it is |
| --- | --- |
| `SiteFrame` | Skip link, Site Navigation slot, `<main>`, footer. |
| `Page` | 1280px column with 16/24/32 gutters. |
| `PageHeader`, `SectionHeader` | Title row (display-lg) and section label row. |
| `HubHome`, `GameLanding`, `ProfilePage`, `RankingPage` | Page templates per blueprint §3. |

## Tests

`pnpm --filter @statsconnect/site-ui test` runs logic tests, the style guard and
`react-dom/server` render tests. `src/test/register.ts` installs a loader that
compiles `.tsx` with Vite's Oxc transform, because Node's type stripping does
not handle JSX.
