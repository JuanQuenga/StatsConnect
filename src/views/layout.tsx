import type { Child, FC, PropsWithChildren } from "hono/jsx";
import type { Game } from "../env.ts";
import { GAMES, GameSearch, SearchField, Sticker, STICKERS } from "./ui.tsx";

const ORIGIN = "https://statsconnect.app";

export type PageProps = PropsWithChildren<{
  title: string;
  description: string;
  /** Path and query of the canonical address. */
  path: string;
  game?: Game;
  /** Heading content on the coloured band above the page. */
  band?: Child;
  /** The band already has its own search box. */
  searchInBand?: boolean;
  noindex?: boolean;
  version: string;
}>;

export const Page: FC<PageProps> = ({ title, description, path, game, band, searchInBand, noindex, version, children }) => (
  <html lang="en" data-game={game ?? "hub"}>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta name="theme-color" content="#17153b" />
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
      <link rel="preload" href="/fonts/lilita.woff2" as="font" type="font/woff2" crossorigin="" />
      <link rel="preload" href="/fonts/rubik-latin.woff2" as="font" type="font/woff2" crossorigin="" />
      <link rel="stylesheet" href={`/app.css?v=${version}`} />
      <script src={`/app.js?v=${version}`} defer />
    </head>
    <body>
      <a class="skip" href="#main">Skip to content</a>
      <header class="bar">
        <a class="brand" href="/">
          <img src="/icons/statsconnect-mark.svg" alt="" width="26" height="26" />
          <span>StatsConnect</span>
        </a>
        <nav aria-label="Games">
          {(Object.keys(GAMES) as Game[]).map((g) => (
            <a href={`/${g}`} data-game={g} aria-current={g === game ? "true" : undefined}>
              <img src={`/icons/${g}.png`} alt="" width="24" height="24" />
              <span>{GAMES[g].label}</span>
            </a>
          ))}
        </nav>
        {game && !searchInBand ? <GameSearch game={game} id="bar-q" class="bar-search" /> : null}
      </header>
      {game ? (
        <div class="band">
          {band}
          <nav class="tabs" aria-label={GAMES[game].label}>
            {GAMES[game].nav.map(([href, label]) => {
              const target = `/${game}${href}`;
              const here = path.split("?")[0]!;
              const active = href ? here.startsWith(target) : here === target;
              return <a href={target} aria-current={active ? "page" : undefined}>{label}</a>;
            })}
          </nav>
        </div>
      ) : band}
      <main id="main">{game ? <div class="page">{children}</div> : children}</main>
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

export const PageHead: FC<PropsWithChildren<{ title: string }>> = ({ title, children }) => (
  <div class="head">
    <h1>{title}</h1>
    {children ? <p>{children}</p> : null}
  </div>
);

export const GameHead: FC<{ game: Game; lead: string }> = ({ game, lead }) => (
  <div class="head game-head">
    <div>
      <h1>{GAMES[game].label}</h1>
      <p>{lead}</p>
      <GameSearch game={game} id="band-q" class="big-search" />
    </div>
    <div class="pile" aria-hidden="true">
      {STICKERS[game].map((name) => <Sticker name={name} size={240} class={name} />)}
    </div>
  </div>
);

/** The home page: two games side by side. Picking one makes its half grow. */
export const Versus: FC<PropsWithChildren> = ({ children }) => (
  <form class="versus" action="/search" role="search">
    {(Object.keys(GAMES) as Game[]).map((game) => (
      <label class="half" data-game={game} for={`pick-${game}`}>
        <span class="half-name">{GAMES[game].label}</span>
        <span class="pile" aria-hidden="true">
          {STICKERS[game].map((name) => <Sticker name={name} size={240} class={name} />)}
        </span>
      </label>
    ))}
    <div class="ask">
      <h1>Find any player</h1>
      <fieldset>
        <legend class="sr">Game</legend>
        {(Object.keys(GAMES) as Game[]).map((game, index) => (
          <span>
            <input type="radio" name="game" id={`pick-${game}`} value={game} checked={index === 0} />
            <label for={`pick-${game}`}>
              <img src={`/icons/${game}.png`} alt="" width="22" height="22" />
              {GAMES[game].label}
            </label>
          </span>
        ))}
      </fieldset>
      <SearchField id="ask-q" />
      {children}
    </div>
  </form>
);
