import type { Child, FC, PropsWithChildren } from "hono/jsx";
import type { Game } from "../env.ts";
import { GAMES, SearchForm } from "./ui.tsx";

const ORIGIN = "https://statsconnect.app";

export type PageProps = PropsWithChildren<{
  title: string;
  description: string;
  /** Path and query of the canonical address. */
  path: string;
  game?: Game;
  /** Full-width art band at the top of the page. */
  hero?: Child;
  noindex?: boolean;
  version: string;
}>;

export const Page: FC<PageProps> = ({ title, description, path, game, hero, noindex, version, children }) => (
  <html lang="en" data-game={game ?? "hub"}>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta name="theme-color" content="#0b0d12" />
      {noindex ? <meta name="robots" content="noindex, nofollow" /> : <link rel="canonical" href={ORIGIN + path} />}
      <meta property="og:site_name" content="StatsConnect" />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={ORIGIN + path} />
      <meta property="og:image" content={`${ORIGIN}/og.jpg`} />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="icon" href="/favicon.ico" sizes="32x32" />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin="" />
      <link rel="preload" href="/fonts/barlow.woff2" as="font" type="font/woff2" crossorigin="" />
      <link rel="stylesheet" href={`/app.css?v=${version}`} />
      <script src={`/app.js?v=${version}`} defer />
    </head>
    <body>
      <a class="skip" href="#main">Skip to content</a>
      <header class="bar">
        <a class="brand" href="/">
          <img src="/icons/statsconnect-mark.svg" alt="" width="24" height="24" />
          <span>Stats<b>Connect</b></span>
        </a>
        <nav aria-label="Games">
          {(Object.keys(GAMES) as Game[]).map((g) => (
            <a href={`/${g}`} aria-current={g === game ? "true" : undefined}>
              <img src={`/icons/${g}.png`} alt="" width="22" height="22" />
              <span>{GAMES[g].label}</span>
            </a>
          ))}
        </nav>
        {game ? <SearchForm game={game} id="bar-q" /> : null}
      </header>
      {game ? (
        <nav class="tabs" aria-label={GAMES[game].label}>
          {GAMES[game].nav.map(([href, label]) => {
            const target = `/${game}${href}`;
            const here = path.split("?")[0]!;
            const active = href ? here.startsWith(target) : here === target;
            return <a href={target} aria-current={active ? "page" : undefined}>{label}</a>;
          })}
        </nav>
      ) : null}
      {hero}
      <main id="main">{children}</main>
      <footer class="foot">
        <p>
          <a href="/about">About</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </p>
        <p>
          StatsConnect is a fan-made project. This material is unofficial and is not endorsed by Supercell. See
          Supercell's <a href="https://supercell.com/en/fan-content-policy/" rel="noopener">Fan Content Policy</a>.
        </p>
      </footer>
    </body>
  </html>
);

export const Hero: FC<PropsWithChildren<{ art: "hub" | Game; title: string; lead: string }>> = ({ art, title, lead, children }) => (
  <div class={`hero hero-${art}`}>
    <picture>
      {art === "hub" ? <source media="(max-width: 700px)" srcset="/art/hub-mobile.webp" /> : null}
      <img src={art === "hub" ? "/art/hub-wide.webp" : `/art/${art}.webp`} alt="" fetchpriority="high" />
    </picture>
    <div class="hero-copy">
      <h1>{title}</h1>
      <p>{lead}</p>
      {children}
    </div>
  </div>
);
