import type { FC } from "hono/jsx";
import type { Ranked } from "../brawl.ts";
import { averageElixir, copyDeckLink, LEAGUES, type Card, type ClashBattle, type ClashClan, type ClashPlayer } from "../clash.ts";
import { parseDeckKey, type Usage } from "../stats.ts";
import type { Cached, TrophyPoint } from "../store.ts";
import { clubPath, playerPath } from "../tags.ts";
import { ago, CardImage, Deck, Empty, FormStrip, Freshness, num, pct, Section, signed, Stats, TrophyChart, WinRate } from "./ui.tsx";

const GAME = "clash-royale" as const;

export const DeckList: FC<{ decks: Usage[]; cards: Card[]; compact?: boolean }> = ({ decks, cards, compact }) => {
  const byId = new Map(cards.map((card) => [card.id, card]));
  return (
    <ol class={compact ? "decks compact" : "decks"}>
      {decks.map((row) => {
        const slots = parseDeckKey(row.key);
        const deck = slots.flatMap(({ id, variant }) => {
          const card = byId.get(id);
          return card ? [{ ...card, variant, level: undefined }] : [];
        });
        // Evolutions and heroes sit in a deck's first slots, so show them first.
        deck.sort((a, b) => Number(a.variant === "base") - Number(b.variant === "base") || (a.elixir ?? 0) - (b.elixir ?? 0));
        return (
          <li>
            <Deck cards={deck} size={compact ? 46 : 64} />
            <div class="deck-meta">
              <WinRate wins={row.wins} uses={row.uses} />
              <span class="dim">{num(row.uses)} battles</span>
              {compact ? null : <span class="dim">{averageElixir(deck).toFixed(1)} elixir</span>}
              {compact ? null : <a class="button" href={copyDeckLink(deck.map((c) => c.id))}>Copy to game</a>}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

export const CardGrid: FC<{ cards: Card[]; usage: Usage[]; battles: number }> = ({ cards, usage, battles }) => {
  const stats = new Map(usage.map((row) => [Number(row.key), row]));
  const rows = cards.map((card) => ({ card, stat: stats.get(card.id) })).sort((a, b) => (b.stat?.uses ?? 0) - (a.stat?.uses ?? 0));
  return (
    <ul class="cards" data-filterable>
      {rows.map(({ card, stat }) => (
        <li data-name={`${card.name} ${card.rarity}`.toLowerCase()}>
          <CardImage card={card} size={84} />
          <b>{card.name}</b>
          <small>{card.elixir ? `${card.elixir} elixir` : "Tower or mirror"}</small>
          {stat ? (
            <dl>
              <div><dt>Used</dt><dd>{pct(stat.uses, battles * 2)}</dd></div>
              <div><dt>Wins</dt><dd>{pct(stat.wins, stat.uses)}</dd></div>
            </dl>
          ) : <small class="dim">Not sampled yet</small>}
        </li>
      ))}
    </ul>
  );
};

export const RankingTable: FC<{ rows: Ranked[]; type: "players" | "clans" }> = ({ rows, type }) => (
  <table class="table">
    <thead><tr><th class="n">#</th><th>{type === "players" ? "Player" : "Clan"}</th><th class="n">{type === "players" ? "Rating" : "Score"}</th></tr></thead>
    <tbody>
      {rows.map((row) => (
        <tr>
          <td class="n rank">{row.rank}</td>
          <td>
            <a class="who" href={type === "players" ? playerPath(GAME, row.tag) : clubPath(GAME, row.tag)}>
              <span>{row.name}{row.detail ? <small>{row.detail}</small> : null}</span>
            </a>
          </td>
          <td class="n">{num(row.score)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const Battle: FC<{ battle: ClashBattle }> = ({ battle }) => (
  <li class={`battle ${battle.outcome}`}>
    <div class="battle-head">
      <strong class="crowns">{battle.crowns[0]}–{battle.crowns[1]}</strong>
      <div>
        <b>
          {battle.outcome === "win" ? "Beat" : battle.outcome === "loss" ? "Lost to" : "Drew with"}{" "}
          {battle.opponents.map((o, index) => (
            <>{index ? " and " : ""}{o.tag ? <a href={playerPath(GAME, o.tag)}>{o.name}</a> : o.name}</>
          ))}
          {battle.change ? <em class={battle.change > 0 ? "up" : "down"}>{signed(battle.change)}</em> : null}
        </b>
        <span>{battle.mode}</span>
      </div>
      <time datetime={new Date(battle.time).toISOString()}>{ago(battle.time)}</time>
    </div>
    <div class="matchup"><Deck cards={battle.deck} size={33} /><Deck cards={battle.opponentDeck} size={33} class="theirs" /></div>
  </li>
);

export const PlayerView: FC<{ player: Cached<ClashPlayer>; history: TrophyPoint[] }> = ({ player: { data: p, at, stale }, history }) => (
  <>
    <div class="profile" data-recent={JSON.stringify({ game: GAME, tag: p.tag, name: p.name })}>
      {p.kingLevel ? <span class="level" title="King tower level">{p.kingLevel}</span> : null}
      <div>
        <h1>{p.name}</h1>
        <p>
          <button class="tag" type="button" data-copy={`#${p.tag}`}>#{p.tag}</button>
          {p.clan ? <a href={clubPath(GAME, p.clan.tag)}>{p.clan.name}</a> : <span class="dim">No clan</span>}
        </p>
        <Freshness at={at} stale={stale} />
      </div>
    </div>
    <Stats
      items={[
        ["Trophies", num(p.trophies), p.arena ?? `Best ${num(p.best)}`],
        p.league
          ? [
              "Ranked",
              p.league.rating ? num(p.league.rating) : (LEAGUES[p.league.number] ?? "–"),
              p.league.rank ? `World #${num(p.league.rank)}` : p.league.rating ? LEAGUES[p.league.number] : undefined,
            ]
          : null,
        p.bestLeague ? ["Best league", LEAGUES[p.bestLeague.number] ?? "–", p.bestLeague.rating ? `Rating ${num(p.bestLeague.rating)}` : undefined] : null,
        ["Win rate", pct(p.wins, p.wins + p.losses), `${num(p.wins)} wins, ${num(p.losses)} losses`],
        ["Three-crown wins", num(p.threeCrowns)],
        ["Best challenge", `${p.challengeBest} wins`],
      ]}
    />
    <TrophyChart points={history} />
    <div class="split">
      <Section title="Recent battles">
        {p.battles.length ? (
          <>
            <FormStrip outcomes={p.battles.map((b) => b.outcome)} />
            <ol class="battles">{p.battles.map((battle) => <Battle battle={battle} />)}</ol>
          </>
        ) : <Empty>No recent battles. The game only shares a player's latest ones.</Empty>}
      </Section>
      <div>
        {p.deck.length ? (
          <Section title="Current deck" note={`${averageElixir(p.deck).toFixed(1)} average elixir`}>
            <Deck cards={p.deck} size={82} class="grid" />
            {p.deck.length === 8 ? <a class="button" href={copyDeckLink(p.deck.map((c) => c.id))}>Copy to game</a> : null}
          </Section>
        ) : null}
        {p.chests.length ? (
          <Section title="Next chests">
            <ol class="chests">
              {p.chests.map((chest) => <li><span>{chest.name}</span><span class="dim">{chest.index === 0 ? "Next" : `+${chest.index}`}</span></li>)}
            </ol>
          </Section>
        ) : null}
      </div>
    </div>
  </>
);

export const ClanView: FC<{ clan: Cached<ClashClan> }> = ({ clan: { data: c, at, stale } }) => (
  <>
    <div class="profile">
      <div>
        <h1>{c.name}</h1>
        <p>
          <button class="tag" type="button" data-copy={`#${c.tag}`}>#{c.tag}</button>
          {c.location ? <span class="dim">{c.location}</span> : null}
        </p>
        <Freshness at={at} stale={stale} />
      </div>
    </div>
    {c.description ? <p class="blurb">{c.description}</p> : null}
    <Stats
      items={[
        ["Clan score", num(c.score)],
        ["War trophies", num(c.warTrophies)],
        ["Members", `${c.members.length}/50`],
        ["Donations this week", num(c.donations)],
        ["Joining", c.type, `${num(c.required)} trophies required`],
      ]}
    />
    <Section title="Members">
      <table class="table">
        <thead><tr><th class="n">#</th><th>Player</th><th class="n wide">Donated</th><th class="n wide">Last seen</th><th class="n">Trophies</th></tr></thead>
        <tbody>
          {c.members.map((m, index) => (
            <tr>
              <td class="n rank">{index + 1}</td>
              <td><a class="who" href={playerPath(GAME, m.tag)}><span>{m.name}<small>{m.role}</small></span></a></td>
              <td class="n wide">{num(m.donations)}</td>
              <td class="n wide dim">{ago(m.seen)}</td>
              <td class="n">{num(m.trophies)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  </>
);
