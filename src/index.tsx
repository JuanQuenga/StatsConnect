import { Hono, type Context } from "hono";
import type { Child } from "hono/jsx";
import * as brawl from "./brawl.ts";
import * as clash from "./clash.ts";
import type { Env, Game } from "./env.ts";
import { isLookup, isScraper, redirectFor } from "./routing.ts";
import { battleCount, runScheduled, topBrawlersByMap, topUsage } from "./stats.ts";
import { searchPlayers, trophyHistory } from "./store.ts";
import { clubPath, normalizeTag, playerPath, readQuery } from "./tags.ts";
import { NotFoundError, UpstreamError } from "./upstream.ts";
import * as BrawlViews from "./views/brawl.tsx";
import * as ClashViews from "./views/clash.tsx";
import { GameHead, Page, PageHead, Versus, type PageProps } from "./views/layout.tsx";
import { About, Privacy, Terms } from "./views/text.tsx";
import { Empty, GAMES, num, Section, Sticker } from "./views/ui.tsx";

type App = { Bindings: Env };
const app = new Hono<App>();

/** Seconds the edge may reuse a page. Profiles stay short because their data refreshes every 5 minutes. */
const LOOKUP_TTL = 60;
const PAGE_TTL = 300;

function render(c: Context<App>, props: Omit<PageProps, "version">, status: 200 | 404 | 429 | 502 = 200) {
  const html = String(<Page {...props} version={c.env.VERSION.id.slice(0, 8) || "dev"} />);
  const ttl = isLookup(new URL(c.req.url)) ? LOOKUP_TTL : PAGE_TTL;
  c.header("Cache-Control", status === 200 ? `public, max-age=0, s-maxage=${ttl}` : "no-store");
  return c.html(`<!doctype html>${html}`, status);
}

app.use(async (c, next) => {
  const url = new URL(c.req.url);
  const moved = redirectFor(url);
  if (moved) return c.redirect(moved, 301);

  const lookup = isLookup(url);
  if (lookup && isScraper(c.req.header("user-agent") ?? "")) return c.text("Crawling lookups is not allowed. See /robots.txt.", 403);

  const cache = caches.default;
  // The version in the key makes a new deployment start with a fresh cache.
  url.searchParams.sort();
  url.searchParams.set("__v", c.env.VERSION.id);
  const key = new Request(url, { method: "GET" });
  const hit = c.req.method === "GET" ? await cache.match(key) : undefined;
  if (hit) return new Response(hit.body, hit);

  if (lookup) {
    const { success } = await c.env.LOOKUPS.limit({ key: c.req.header("cf-connecting-ip") ?? "local" });
    if (!success) {
      c.header("Retry-After", "60");
      return render(c, {
        title: "Slow down · StatsConnect", description: "Too many lookups.", path: url.pathname, noindex: true,
        children: <Message title="That's a lot of lookups">Wait a minute, then try again.</Message>,
      }, 429);
    }
  }

  await next();
  c.header("Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; " +
    "img-src 'self' https://cdn.brawlify.com https://api-assets.clashroyale.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (lookup || !/(^|\.)statsconnect\.app$/.test(url.hostname)) c.header("X-Robots-Tag", "noindex, nofollow");
  if (c.req.method === "GET" && c.res.status === 200 && c.res.headers.get("Cache-Control")?.includes("s-maxage")) {
    c.executionCtx.waitUntil(cache.put(key, c.res.clone()));
  }
});

const Message = ({ title, children }: { title: string; children?: Child }) => (
  <div class="message"><Sticker name="lost" size={180} /><div><h1>{title}</h1><p>{children}</p></div></div>
);

/** Falls back when one part of a page can't load, so the rest still shows. */
async function soft<T>(work: Promise<T>, fallback: T): Promise<T> {
  try {
    return await work;
  } catch (error) {
    console.warn("Section unavailable:", String(error));
    return fallback;
  }
}

const rowsOf = <T,>(result: Promise<{ data: T[] }>) => soft(result.then((r) => r.data), [] as T[]);

async function rotation(env: Env) {
  const now = Date.now();
  const [events, brawlers] = await Promise.all([rowsOf(brawl.loadEvents(env)), rowsOf(brawl.loadBrawlers(env))]);
  const live = events.filter((e) => e.start <= now && e.end > now);
  const best = await topBrawlersByMap(env, live.map((e) => e.id));
  // Maps with sampled battles first: those are the ones people are playing.
  live.sort((a, b) => Number(best.has(b.id)) - Number(best.has(a.id)));
  return { events: live, best, now, brawlers, names: new Map(brawlers.map((b) => [b.id, b.name])) };
}

const SampleNote = ({ battles }: { battles: number }) => <>{num(battles)} top-ladder battles, last 7 days</>;

app.get("/", async (c) => {
  const [live, cards, decks, bsTop, crTop] = await Promise.all([
    rotation(c.env), rowsOf(clash.loadCards(c.env)),
    topUsage(c.env, "clash-royale", "deck", { minimum: 5, limit: 6 }),
    rowsOf(brawl.loadPlayerRanking(c.env)), rowsOf(clash.loadPlayerRanking(c.env)),
  ]);
  return render(c, {
    title: "StatsConnect: Clash Royale and Brawl Stars stats",
    description: "Look up any Clash Royale or Brawl Stars player. See battles, decks and brawlers, and what's winning at the top this week.",
    path: "/",
    band: (
      <Versus>
        <p>
          Or open the world's best:{" "}
          {crTop[0] ? <a href={playerPath("clash-royale", crTop[0].tag)}>{crTop[0].name}</a> : null}
          {crTop[0] && bsTop[0] ? " or " : ""}
          {bsTop[0] ? <a href={playerPath("brawl-stars", bsTop[0].tag)}>{bsTop[0].name}</a> : null}
        </p>
      </Versus>
    ),
    children: (
      <>
        <section class="recent" data-recents hidden><h2>Recently viewed</h2><ul /><button type="button">Clear</button></section>
        <div class="worlds">
          <div class="sheet" data-game="clash-royale">
            <Section title="Winning decks" note={<a href="/clash-royale/decks">All decks</a>}>
              {decks.length ? <ClashViews.DeckList decks={decks} cards={cards} compact /> : <Empty>The first decks appear within an hour or two of sampling.</Empty>}
            </Section>
          </div>
          <div class="sheet" data-game="brawl-stars">
            <Section title="Best picks on live maps" note={<a href="/brawl-stars">All maps</a>}>
              {live.events.length ? <BrawlViews.Rotation {...live} events={live.events.slice(0, 5)} /> : <Empty>The map rotation isn't available right now.</Empty>}
            </Section>
          </div>
        </div>
      </>
    ),
  });
});

// ---------------------------------------------------------------- Brawl Stars

app.get("/brawl-stars", async (c) => {
  const [live, usage, battles, ranking] = await Promise.all([
    rotation(c.env), topUsage(c.env, "brawl-stars", "brawler", { minimum: 20 }), battleCount(c.env, "brawl-stars"), rowsOf(brawl.loadPlayerRanking(c.env)),
  ]);
  return render(c, {
    title: "Brawl Stars stats: live maps, best brawlers and players · StatsConnect",
    description: "Live Brawl Stars maps with the best brawlers for each, brawler win rates and the global leaderboard.",
    path: "/brawl-stars", game: "brawl-stars",
    band: <GameHead game="brawl-stars" lead="Trophies, battles and brawlers for any player." />, searchInBand: true,
    children: (
      <div class="split">
        <Section title="Live maps" note="With the best picks right now">
          {live.events.length ? <BrawlViews.Rotation {...live} /> : <Empty>The map rotation isn't available right now.</Empty>}
        </Section>
        <div>
          <Section title="Top brawlers" note={<SampleNote battles={battles} />}>
            {usage.length ? <BrawlViews.BrawlerTable brawlers={live.brawlers} usage={usage} limit={8} /> : <Empty>Win rates appear once enough battles are sampled.</Empty>}
          </Section>
          <Section title="Top players" note={<a href="/brawl-stars/leaderboards">Leaderboard</a>}>
            <BrawlViews.RankingTable rows={ranking.slice(0, 8)} type="players" />
          </Section>
        </div>
      </div>
    ),
  });
});

app.get("/brawl-stars/brawlers", async (c) => {
  const [{ data: brawlers }, usage, battles] = await Promise.all([
    brawl.loadBrawlers(c.env), topUsage(c.env, "brawl-stars", "brawler", { minimum: 20 }), battleCount(c.env, "brawl-stars"),
  ]);
  return render(c, {
    title: "Brawl Stars brawlers by win rate · StatsConnect",
    description: `All ${brawlers.length} brawlers with this week's win rates from top-ladder battles.`,
    path: "/brawl-stars/brawlers", game: "brawl-stars",
    band: <PageHead title="Brawlers"><SampleNote battles={battles} /></PageHead>,
    children: (
      <>
        <Filter label="Filter by name, rarity or class" />
        <BrawlViews.BrawlerTable brawlers={brawlers} usage={usage} />
      </>
    ),
  });
});

app.get("/brawl-stars/brawlers/:id{\\d+}", async (c) => {
  const id = Number(c.req.param("id"));
  const [{ data: brawlers }, usage, battles, events, mapUsage] = await Promise.all([
    brawl.loadBrawlers(c.env), topUsage(c.env, "brawl-stars", "brawler"), battleCount(c.env, "brawl-stars"),
    rowsOf(brawl.loadEvents(c.env)), topUsage(c.env, "brawl-stars", "map", { minimum: 10, limit: 5_000 }),
  ]);
  const brawler = brawlers.find((b) => b.id === id);
  if (!brawler) throw new NotFoundError("Brawler");
  const maps = new Map(events.map((e) => [String(e.id), `${e.map} (${e.mode})`]));
  return render(c, {
    title: `${brawler.name}: win rate, gadgets and star powers · StatsConnect`,
    description: brawler.description || `${brawler.name} in Brawl Stars: win rate, abilities and best live maps.`,
    path: `/brawl-stars/brawlers/${id}`, game: "brawl-stars",
    band: <BrawlViews.BrawlerBand brawler={brawler} />,
    children: (
      <BrawlViews.BrawlerView
        brawler={brawler} battles={battles} usage={usage.find((row) => row.key === String(id))}
        maps={mapUsage.flatMap((row) => {
          const [mapId, brawlerId] = row.key.split(":");
          const map = maps.get(mapId!);
          return map && brawlerId === String(id) ? [{ ...row, map }] : [];
        })}
      />
    ),
  });
});

app.get("/brawl-stars/leaderboards", async (c) => {
  const type = c.req.query("type") === "clubs" ? "clubs" : "players";
  const { data } = await (type === "clubs" ? brawl.loadClubRanking(c.env) : brawl.loadPlayerRanking(c.env));
  return render(c, {
    title: `Brawl Stars top 200 ${type} · StatsConnect`, description: `The global Brawl Stars top 200 ${type} by trophies.`,
    path: `/brawl-stars/leaderboards${type === "clubs" ? "?type=clubs" : ""}`, game: "brawl-stars",
    band: <PageHead title="Leaderboards">Global top 200</PageHead>,
    children: <><TypeTabs game="brawl-stars" type={type} /><BrawlViews.RankingTable rows={data} type={type} /></>,
  });
});

app.get("/brawl-stars/players", async (c) => {
  if (!c.req.query("tag")) return c.redirect("/brawl-stars", 302);
  const tag = requireTag(c.req.query("tag"));
  const player = await brawl.loadPlayer(c.env, tag);
  const [history, brawlers] = await Promise.all([trophyHistory(c.env, "brawl-stars", tag), rowsOf(brawl.loadBrawlers(c.env))]);
  const p = player.data;
  return render(c, {
    title: `${p.name} · Brawl Stars · StatsConnect`,
    description: `${num(p.trophies)} trophies, ${p.brawlers.length} brawlers and ${num(p.wins3v3)} 3v3 wins${p.club ? ` in ${p.club.name}` : ""}.`,
    path: playerPath("brawl-stars", tag), game: "brawl-stars", noindex: true,
    band: <BrawlViews.PlayerBand player={player} />,
    children: <BrawlViews.PlayerView player={p} history={history} brawlers={brawlers} />,
  });
});

app.get("/brawl-stars/clubs", async (c) => {
  if (!c.req.query("tag")) return c.redirect("/brawl-stars/leaderboards?type=clubs", 302);
  const tag = requireTag(c.req.query("tag"));
  const club = await brawl.loadClub(c.env, tag);
  return render(c, {
    title: `${club.data.name} · Brawl Stars club · StatsConnect`,
    description: `${num(club.data.trophies)} trophies and ${club.data.members.length} members.`,
    path: clubPath("brawl-stars", tag), game: "brawl-stars", noindex: true,
    band: <BrawlViews.ClubBand club={club} />,
    children: <BrawlViews.ClubView club={club.data} />,
  });
});

// --------------------------------------------------------------- Clash Royale

app.get("/clash-royale", async (c) => {
  const [decks, cards, battles, ranking] = await Promise.all([
    topUsage(c.env, "clash-royale", "deck", { minimum: 5, limit: 6 }), rowsOf(clash.loadCards(c.env)),
    battleCount(c.env, "clash-royale"), rowsOf(clash.loadPlayerRanking(c.env)),
  ]);
  return render(c, {
    title: "Clash Royale stats: winning decks, cards and players · StatsConnect",
    description: "This week's winning Clash Royale decks from top-ladder battles, card usage and the global ranked leaderboard.",
    path: "/clash-royale", game: "clash-royale",
    band: <GameHead game="clash-royale" lead="Decks, battles and chests for any player." />, searchInBand: true,
    children: (
      <div class="split">
        <Section title="Winning decks" note={<SampleNote battles={battles} />}>
          {decks.length ? <ClashViews.DeckList decks={decks} cards={cards} /> : <Empty>Decks appear once enough battles are sampled.</Empty>}
        </Section>
        <Section title="Top players" note={<a href="/clash-royale/leaderboards">Leaderboard</a>}>
          <ClashViews.RankingTable rows={ranking.slice(0, 12)} type="players" />
        </Section>
      </div>
    ),
  });
});

app.get("/clash-royale/decks", async (c) => {
  const [decks, { data: cards }, battles] = await Promise.all([
    topUsage(c.env, "clash-royale", "deck", { minimum: 5, limit: 40 }), clash.loadCards(c.env), battleCount(c.env, "clash-royale"),
  ]);
  return render(c, {
    title: "Best Clash Royale decks this week · StatsConnect",
    description: "Winning Clash Royale decks from this week's top-ladder battles, ready to copy into the game.",
    path: "/clash-royale/decks", game: "clash-royale",
    band: <PageHead title="Winning decks"><SampleNote battles={battles} />. More battles count in a deck's favour.</PageHead>,
    children: decks.length ? <ClashViews.DeckList decks={decks} cards={cards} /> : <Empty>Decks appear once they've been seen in at least 5 battles.</Empty>,
  });
});

app.get("/clash-royale/cards", async (c) => {
  const [{ data: cards }, usage, battles] = await Promise.all([
    clash.loadCards(c.env), topUsage(c.env, "clash-royale", "card"), battleCount(c.env, "clash-royale"),
  ]);
  return render(c, {
    title: "Clash Royale cards by usage · StatsConnect",
    description: `All ${cards.length} Clash Royale cards with this week's usage and win rate in top-ladder battles.`,
    path: "/clash-royale/cards", game: "clash-royale",
    band: <PageHead title="Cards"><SampleNote battles={battles} /></PageHead>,
    children: (
      <>
        <Filter label="Filter by name or rarity" />
        <ClashViews.CardGrid cards={cards} usage={usage} battles={battles} />
      </>
    ),
  });
});

app.get("/clash-royale/leaderboards", async (c) => {
  const type = c.req.query("type") === "clans" ? "clans" : "players";
  const { data } = await (type === "clans" ? clash.loadClanRanking(c.env) : clash.loadPlayerRanking(c.env));
  return render(c, {
    title: `Clash Royale top 200 ${type} · StatsConnect`,
    description: type === "clans" ? "The global Clash Royale top 200 clans by score." : "The global Clash Royale top 200 players by ranked rating.",
    path: `/clash-royale/leaderboards${type === "clans" ? "?type=clans" : ""}`, game: "clash-royale",
    band: <PageHead title="Leaderboards">Global top 200</PageHead>,
    children: (
      <>
        <TypeTabs game="clash-royale" type={type} />
        {data.length ? <ClashViews.RankingTable rows={data} type={type} /> : <Empty>The board is empty. It resets at the start of each season.</Empty>}
      </>
    ),
  });
});

app.get("/clash-royale/players/:tag", async (c) => {
  const tag = requireTag(c.req.param("tag"));
  const player = await clash.loadPlayer(c.env, tag);
  const [history, cards] = await Promise.all([trophyHistory(c.env, "clash-royale", tag), rowsOf(clash.loadCards(c.env))]);
  const p = player.data;
  return render(c, {
    title: `${p.name} · Clash Royale · StatsConnect`,
    description: `${num(p.trophies)} trophies and ${num(p.wins)} wins${p.clan ? ` in ${p.clan.name}` : ""}. Current deck, chests and recent battles.`,
    path: playerPath("clash-royale", tag), game: "clash-royale", noindex: true,
    band: <ClashViews.PlayerBand player={player} />,
    children: <ClashViews.PlayerView player={p} history={history} cards={cards} />,
  });
});

app.get("/clash-royale/clans/:tag", async (c) => {
  const tag = requireTag(c.req.param("tag"));
  const clan = await clash.loadClan(c.env, tag);
  return render(c, {
    title: `${clan.data.name} · Clash Royale clan · StatsConnect`,
    description: `${num(clan.data.score)} clan score and ${clan.data.members.length} members.`,
    path: clubPath("clash-royale", tag), game: "clash-royale", noindex: true,
    band: <ClashViews.ClanBand clan={clan} />,
    children: <ClashViews.ClanView clan={clan.data} />,
  });
});

// -------------------------------------------------------------------- Search

app.get("/search", async (c) => {
  const game: Game = c.req.query("game") === "brawl-stars" ? "brawl-stars" : "clash-royale";
  const query = (c.req.query("q") ?? "").slice(0, 40).trim();
  if (!query) return c.redirect(`/${game}`, 302);
  const { tag, certain } = readQuery(query);
  if (tag && certain) return c.redirect(playerPath(game, tag), 302);

  const [players, clans] = await Promise.all([
    searchPlayers(c.env, game, query),
    game === "clash-royale" ? soft(clash.searchClans(c.env, query), []) : [],
  ]);
  const { group } = GAMES[game];
  return render(c, {
    title: `"${query}" in ${GAMES[game].label} · StatsConnect`, description: "Search results.",
    path: `/search?game=${game}&q=${encodeURIComponent(query)}`, game, noindex: true,
    band: <PageHead title={`Results for “${query}”`}>Name search covers players this site has seen. A tag always works.</PageHead>,
    children: (
      <>
        {tag ? <p class="choices"><a class="button" href={playerPath(game, tag)}>Open player #{tag}</a> <a class="button" href={clubPath(game, tag)}>Open {group} #{tag}</a></p> : null}
        <Section title="Players">
          {players.length ? (
            <table class="table"><tbody>
              {players.map((p) => (
                <tr>
                  <td><a class="who" href={playerPath(game, p.tag)}><span>{p.name}<small>#{p.tag}{p.club ? `, ${p.club}` : ""}</small></span></a></td>
                  <td class="n">{p.trophies ? num(p.trophies) : ""}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <Empty>No players by that name yet. Try the tag from their in-game profile, starting with #.</Empty>}
        </Section>
        {clans.length ? <Section title="Clans"><ClashViews.RankingTable rows={clans} type="clans" /></Section> : null}
      </>
    ),
  });
});

// ---------------------------------------------------------------- Everything else

for (const [path, title, description, View] of [
  ["/about", "About", "What StatsConnect is, where its numbers come from and how to get in touch.", About],
  ["/privacy", "Privacy", "What StatsConnect stores and which services it uses.", Privacy],
  ["/terms", "Terms", "The terms for using StatsConnect.", Terms],
] as const) {
  app.get(path, (c) => render(c, { title: `${title} · StatsConnect`, description, path, children: <View /> }));
}

app.get("/robots.txt", (c) =>
  c.text([
    "User-agent: *", "Disallow: /search", "Disallow: /clash-royale/players/", "Disallow: /clash-royale/clans/",
    "Disallow: /brawl-stars/players", "Disallow: /brawl-stars/clubs", "", "Sitemap: https://statsconnect.app/sitemap.xml", "",
  ].join("\n")),
);

app.get("/sitemap.xml", async (c) => {
  const brawlers = await rowsOf(brawl.loadBrawlers(c.env));
  const paths = [
    "/", "/clash-royale", "/clash-royale/decks", "/clash-royale/cards", "/clash-royale/leaderboards", "/brawl-stars",
    "/brawl-stars/brawlers", "/brawl-stars/leaderboards", "/about", ...brawlers.map((b) => `/brawl-stars/brawlers/${b.id}`),
  ];
  const urls = paths.map((path) => `<url><loc>https://statsconnect.app${path}</loc></url>`).join("");
  return c.body(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, 200, {
    "Content-Type": "application/xml", "Cache-Control": "public, max-age=0, s-maxage=86400",
  });
});

const Filter = ({ label }: { label: string }) => (
  <div class="filter" hidden><label class="sr" for="filter">{label}</label><input id="filter" type="search" placeholder={label} autocomplete="off" /></div>
);

const TypeTabs = ({ game, type }: { game: Game; type: string }) => {
  const groups = `${GAMES[game].group}s`;
  return (
    <p class="types">
      <a href={`/${game}/leaderboards`} aria-current={type === "players" ? "page" : undefined}>Players</a>
      <a href={`/${game}/leaderboards?type=${groups}`} aria-current={type === groups ? "page" : undefined}>{groups[0]!.toUpperCase() + groups.slice(1)}</a>
    </p>
  );
};

function requireTag(input: string | undefined): string {
  const tag = normalizeTag(input);
  if (!tag) throw new NotFoundError("Invalid tag");
  return tag;
}

function gameOf(path: string): Game | undefined {
  return path.startsWith("/brawl-stars") ? "brawl-stars" : path.startsWith("/clash-royale") ? "clash-royale" : undefined;
}

/** A tag that isn't a player is often a clan's, so offer the other lookup. */
function notFound(c: Context<App>) {
  const url = new URL(c.req.url);
  const game = gameOf(url.pathname);
  const lookup = game && isLookup(url);
  const tag = normalizeTag(url.searchParams.get("tag") ?? url.pathname.split("/").at(-1));
  const isPlayer = /\/players/.test(url.pathname);
  const other = game && tag ? (isPlayer ? { label: GAMES[game].group, href: clubPath(game, tag) } : { label: "player", href: playerPath(game, tag) }) : null;
  return render(c, {
    title: "Not found · StatsConnect", description: "This page doesn't exist.", path: url.pathname, game, noindex: true,
    children: lookup ? (
      <Message title={tag ? `Nothing found for #${tag}` : "That isn't a valid tag"}>
        {tag ? "Check the tag in the game: 0 and 8 are easy to misread." : "Tags use only the characters 0289PYLQGRJCUV, like #2PP."}
        {other ? <> <a href={other.href}>Look for a {other.label} with this tag instead</a></> : null}
      </Message>
    ) : <Message title="Page not found">It may have been part of the older, larger site. <a href="/">Go to the home page</a></Message>,
  }, 404);
}

app.notFound((c) => notFound(c));

app.onError((error, c) => {
  if (error instanceof NotFoundError) return notFound(c);
  if (!(error instanceof UpstreamError)) console.error(error);
  else console.warn(error.message);
  const path = new URL(c.req.url).pathname;
  return render(c, {
    title: "Not available right now · StatsConnect", description: "Temporarily unavailable.", path, game: gameOf(path), noindex: true,
    children: <Message title="Can't load this right now">The game's servers didn't answer. This often happens during game maintenance. Try again in a few minutes.</Message>,
  }, 502);
});

export default {
  fetch: app.fetch,
  scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduled(env, event.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
