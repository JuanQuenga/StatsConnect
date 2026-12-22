import type { FC } from "hono/jsx";
import type { Ranked } from "../brawl.ts";
import { averageElixir, copyDeckLink, LEAGUES, type Card, type ClashBattle, type ClashClan, type ClashPlayer } from "../clash.ts";
import { parseDeckKey, type Usage } from "../stats.ts";
import type { Cached, TrophyPoint } from "../store.ts";
import { clubPath, playerPath } from "../tags.ts";
import { ago, CardImage, Deck, Empty, FormStrip, Freshness, num, pct, Section, signed, Slot, Stats, TrophyChart, WinRate } from "./ui.tsx";

const GAME = "clash-royale" as const;

export const DeckList: FC<{ decks: Usage[]; cards: Card[]; compact?: boolean }> = ({ decks, cards, compact }) => {
  const byId = new Map(cards.map((card) => [card.id, card]));
  return (
    <ol class={compact ? "decks compact" : "decks"}>
      {decks.map((row, index) => {
        const deck = parseDeckKey(row.key).flatMap(({ id, variant }) => {
          const card = byId.get(id);
          return card ? [{ ...card, variant }] : [];
        });
        // Evolutions and heroes sit in a deck's first slots, so show them first.
        deck.sort((a, b) => Number(a.variant === "base") - Number(b.variant === "base") || (a.elixir ?? 0) - (b.elixir ?? 0));
        return (
          <li>
            <span class="place-no">{index + 1}</span>
            <Deck cards={deck} size={compact ? 50 : 68} />
            <div class="deck-meta">
              <WinRate wins={row.wins} uses={row.uses} />
              <span>{num(row.uses)} battles</span>
              {compact ? null : <span class="wide">{averageElixir(deck).toFixed(1)} elixir</span>}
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
    <ul class="album cards" data-filterable>
      {rows.map(({ card, stat }) => (
        <li data-name={`${card.name} ${card.rarity}`.toLowerCase()}>
          <span class="place"><CardImage card={card} size={82} />{card.elixir ? <span class="power" title={`${card.elixir} elixir`}>{card.elixir}</span> : null}</span>
          <b>{card.name}</b>
          {stat ? (
            <small>In {pct(stat.uses, battles * 2)} of decks<br />Wins {pct(stat.wins, stat.uses)}</small>
          ) : <small>Not sampled yet</small>}
        </li>
      ))}
    </ul>
  );
};

export const RankingTable: FC<{ rows: Ranked[]; type: "players" | "clans" }> = ({ rows, type }) => (
  <table class="table ranking">
    <thead><tr><th>#</th><th>{type === "players" ? "Player" : "Clan"}</th><th class="n">{type === "players" ? "Rating" : "Score"}</th></tr></thead>
    <tbody>
      {rows.map((row) => (
        <tr>
          <td class="rank"><span>{row.rank}</span></td>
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

const VERB = { win: "Beat", loss: "Lost to", draw: "Drew with" } as const;

const Battle: FC<{ battle: ClashBattle }> = ({ battle }) => (
  <li>
    <strong class={`result ${battle.outcome}`}>{battle.crowns[0]}–{battle.crowns[1]}</strong>
    <div class="what">
      <b>
        {VERB[battle.outcome]}{" "}
        {battle.opponents.map((o, index) => (
          <>{index ? " and " : ""}{o.tag ? <a href={playerPath(GAME, o.tag)}>{o.name}</a> : o.name}</>
        ))}
      </b>
      <span>{battle.mode}{battle.change ? `, ${signed(battle.change)}` : ""}</span>
      <time datetime={new Date(battle.time).toISOString()}>{ago(battle.time)}</time>
    </div>
    <div class="matchup"><Deck cards={battle.deck} size={36} /><Deck cards={battle.opponentDeck} size={36} /></div>
  </li>
);

export const PlayerBand: FC<{ player: Cached<ClashPlayer> }> = ({ player: { data: p, at, stale } }) => (
  <div class="head person" data-recent={JSON.stringify({ game: GAME, tag: p.tag, name: p.name })}>
    {p.kingLevel ? <span class="plate level"><small>King level</small>{p.kingLevel}</span> : null}
    <div>
      <h1>{p.name}</h1>
      <p>
        <button class="tag" type="button" data-copy={`#${p.tag}`}>#{p.tag}</button>
        {p.clan ? <a href={clubPath(GAME, p.clan.tag)}>{p.clan.name}</a> : <span>No clan</span>}
        <Freshness at={at} stale={stale} />
      </p>
    </div>
    <p class="score"><b>{num(p.trophies)}</b> trophies</p>
  </div>
);

const FIRST_ROWS = 24;

export const PlayerView: FC<{ player: ClashPlayer; history: TrophyPoint[]; cards: Card[] }> = ({ player: p, history, cards }) => {
  const collection = cards
    .map((card) => ({ card, level: p.owned[card.id] }))
    .sort((a, b) => (b.level ?? -1) - (a.level ?? -1) || a.card.name.localeCompare(b.card.name));
  const have = collection.filter((c) => c.level !== undefined).length;
  return (
    <>
      <Stats
        items={[
          p.arena ? ["Arena", p.arena, `Best ${num(p.best)} trophies`] : ["Best trophies", num(p.best)],
          p.league
            ? [
                "Ranked",
                p.league.rating ? num(p.league.rating) : (LEAGUES[p.league.number] ?? "–"),
                p.league.rank ? `Number ${num(p.league.rank)} in the world` : p.league.rating ? LEAGUES[p.league.number] : undefined,
              ]
            : null,
          ["Win rate", pct(p.wins, p.wins + p.losses), `${num(p.wins)} wins, ${num(p.losses)} losses`],
          ["Three-crown wins", num(p.threeCrowns)],
          ["Best challenge", `${p.challengeBest} wins`],
        ]}
      />
      <TrophyChart points={history} />
      <div class="split">
        {p.deck.length ? (
          <Section title="Current deck" note={`${averageElixir(p.deck).toFixed(1)} average elixir`}>
            <ul class="album deck-album">
              {p.deck.map((card, index) => (
                <Slot number={index + 1} name={card.name} note={card.level ? `Level ${card.level}` : ""}><CardImage card={card} size={104} /></Slot>
              ))}
            </ul>
            {p.deck.length === 8 ? <a class="button" href={copyDeckLink(p.deck.map((c) => c.id))}>Copy to game</a> : null}
          </Section>
        ) : null}
        {p.chests.length ? (
          <Section title="Next chests">
            <ol class="chests">
              {p.chests.slice(0, 12).map((chest) => <li><b>{chest.index === 0 ? "Next" : `+${chest.index}`}</b> {chest.name}</li>)}
            </ol>
          </Section>
        ) : null}
      </div>
      <Section title="Recent battles" note={p.battles.length ? <FormStrip outcomes={p.battles.map((b) => b.outcome)} /> : undefined}>
        {p.battles.length ? (
          <ol class="battles">{p.battles.map((battle) => <Battle battle={battle} />)}</ol>
        ) : <Empty>No recent battles. The game only shares a player's latest ones.</Empty>}
      </Section>
      {have ? (
        <Section title="Card collection" note={have === cards.length ? `All ${have} collected` : `${have} of ${cards.length} collected`}>
          <ol class="album cards">
            {collection.map(({ card, level }, index) =>
              level === undefined
                ? <Slot number={index + 1} name={card.name} extra={index >= FIRST_ROWS} />
                : <Slot number={index + 1} name={card.name} note={`Level ${level}`} extra={index >= FIRST_ROWS}><CardImage card={card} size={82} /></Slot>,
            )}
          </ol>
          {collection.length > FIRST_ROWS ? <button class="button" type="button" data-more>Show all {collection.length}</button> : null}
        </Section>
      ) : null}
    </>
  );
};

export const ClanBand: FC<{ clan: Cached<ClashClan> }> = ({ clan: { data: c, at, stale } }) => (
  <div class="head person">
    <div>
      <h1>{c.name}</h1>
      <p>
        <button class="tag" type="button" data-copy={`#${c.tag}`}>#{c.tag}</button>
        {c.location ? <span>{c.location}</span> : null}
        <Freshness at={at} stale={stale} />
      </p>
    </div>
    <p class="score"><b>{num(c.score)}</b> clan score</p>
  </div>
);

export const ClanView: FC<{ clan: ClashClan }> = ({ clan: c }) => (
  <>
    {c.description ? <p class="blurb">{c.description}</p> : null}
    <Stats
      items={[
        ["Members", `${c.members.length} of 50`],
        ["War trophies", num(c.warTrophies)],
        ["Donations this week", num(c.donations)],
        ["Joining", c.type, `${num(c.required)} trophies to join`],
      ]}
    />
    <Section title="Members">
      <table class="table ranking">
        <thead><tr><th>#</th><th>Player</th><th class="n wide">Donated</th><th class="n wide">Last seen</th><th class="n">Trophies</th></tr></thead>
        <tbody>
          {c.members.map((m, index) => (
            <tr>
              <td class="rank"><span>{index + 1}</span></td>
              <td><a class="who" href={playerPath(GAME, m.tag)}><span>{m.name}<small>{m.role}</small></span></a></td>
              <td class="n wide">{num(m.donations)}</td>
              <td class="n wide">{ago(m.seen)}</td>
              <td class="n">{num(m.trophies)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  </>
);
