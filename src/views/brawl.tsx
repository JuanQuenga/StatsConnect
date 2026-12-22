import type { FC } from "hono/jsx";
import type { BrawlBattle, BrawlClub, BrawlEvent, Brawler, BrawlPlayer, Ranked } from "../brawl.ts";
import type { Usage } from "../stats.ts";
import type { Cached, TrophyPoint } from "../store.ts";
import { clubPath, playerPath } from "../tags.ts";
import {
  ago, BrawlerIcon, brawlImage, Empty, FormStrip, Freshness, num, Section, signed, Slot, Stats, TrophyChart, WinRate,
} from "./ui.tsx";

const GAME = "brawl-stars" as const;
export type Names = Map<number, string>;

function endsIn(end: number, now: number): string {
  const hours = Math.max(1, Math.round((end - now) / 3_600_000));
  return hours < 48 ? `${hours}h left` : `${Math.round(hours / 24)}d left`;
}

export const Rotation: FC<{ events: BrawlEvent[]; best: Map<number, Usage[]>; names: Names; now: number }> = ({ events, best, names, now }) => (
  <ul class="rotation">
    {events.map((event) => (
      <li>
        <img class="map" src={brawlImage.map(event.id)} alt="" width="60" height="84" loading="lazy" />
        <div>
          <h3>{event.map}</h3>
          <p>{event.mode}, {endsIn(event.end, now)}</p>
        </div>
        <span class="picks">
          {(best.get(event.id) ?? []).map((row) => {
            const id = Number(row.key);
            return <a href={`/brawl-stars/brawlers/${id}`}><BrawlerIcon id={id} name={names.get(id) ?? "Brawler"} size={52} /></a>;
          })}
        </span>
      </li>
    ))}
  </ul>
);

export const BrawlerTable: FC<{ brawlers: Brawler[]; usage: Usage[]; limit?: number }> = ({ brawlers, usage, limit }) => {
  const stats = new Map(usage.map((row, index) => [Number(row.key), { ...row, index }]));
  const rows = brawlers
    .map((brawler) => ({ brawler, stat: stats.get(brawler.id) }))
    .sort((a, b) => (a.stat?.index ?? 1e6) - (b.stat?.index ?? 1e6) || a.brawler.name.localeCompare(b.brawler.name))
    .slice(0, limit);
  return (
    <table class="table" data-filterable>
      <thead><tr><th>Brawler</th>{limit ? null : <th class="wide">Class</th>}<th>Win rate</th><th class="n">Picks</th></tr></thead>
      <tbody>
        {rows.map(({ brawler, stat }) => (
          <tr data-name={`${brawler.name} ${brawler.rarity} ${brawler.role}`.toLowerCase()}>
            <td>
              <a class="who" href={`/brawl-stars/brawlers/${brawler.id}`}>
                <BrawlerIcon id={brawler.id} name="" size={48} />
                <span>{brawler.name}<small><i class="dot" style={`background:${brawler.color}`} />{brawler.rarity}</small></span>
              </a>
            </td>
            {limit ? null : <td class="wide">{brawler.role || "–"}</td>}
            <td>{stat ? <WinRate wins={stat.wins} uses={stat.uses} /> : <span class="dim">Not sampled yet</span>}</td>
            <td class="n">{stat ? num(stat.uses) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const RankingTable: FC<{ rows: Ranked[]; type: "players" | "clubs" }> = ({ rows, type }) => (
  <table class="table ranking">
    <thead><tr><th>#</th><th>{type === "players" ? "Player" : "Club"}</th><th class="n">Trophies</th></tr></thead>
    <tbody>
      {rows.map((row) => (
        <tr>
          <td class="rank"><span>{row.rank}</span></td>
          <td>
            <a class="who" href={type === "players" ? playerPath(GAME, row.tag) : clubPath(GAME, row.tag)}>
              <img src={type === "players" ? brawlImage.icon(row.icon) : brawlImage.club(row.icon)} alt="" width="40" height="40" loading="lazy" />
              <span>{row.name}{row.detail ? <small>{row.detail}</small> : null}</span>
            </a>
          </td>
          <td class="n">{num(row.score)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const OUTCOME = { win: "Win", loss: "Loss", draw: "Draw" } as const;

const Battle: FC<{ battle: BrawlBattle; me: string; names: Names }> = ({ battle, me, names }) => (
  <li>
    <strong class={`result ${battle.outcome ?? "none"}`}>
      <span class="sr">{battle.outcome ? OUTCOME[battle.outcome] : "Played"} </span>
      {battle.change ? signed(battle.change) : battle.rank ? `#${battle.rank}` : battle.outcome ? OUTCOME[battle.outcome] : "–"}
    </strong>
    <div class="what">
      <b>{battle.map ?? battle.mode}</b>
      <span>
        {battle.ranked ? "Ranked " : ""}{battle.map ? battle.mode : ""}{battle.rank ? `, finished #${battle.rank}` : ""}
        {battle.star ? <em>Star player</em> : null}
      </span>
      <time datetime={new Date(battle.time).toISOString()}>{ago(battle.time)}</time>
    </div>
    <div class="teams">
      {battle.teams.length === 2
        ? battle.teams.map((team) => (
            <span>
              {team.map((p) => (
                <a href={playerPath(GAME, p.tag)} class={p.tag === me ? "me" : undefined}>
                  <BrawlerIcon id={p.brawler} name={`${p.name}, ${names.get(p.brawler) ?? "brawler"}`} size={38} />
                </a>
              ))}
            </span>
          ))
        : battle.brawler ? <span><BrawlerIcon id={battle.brawler} name={names.get(battle.brawler) ?? "Brawler"} size={38} /></span> : null}
    </div>
  </li>
);

const FIRST_ROWS = 24;

export const PlayerBand: FC<{ player: Cached<BrawlPlayer> }> = ({ player: { data: p, at, stale } }) => (
  <div class="head person" data-recent={JSON.stringify({ game: GAME, tag: p.tag, name: p.name })}>
    <span class="plate"><img src={brawlImage.icon(p.icon)} alt="" width="104" height="104" /></span>
    <div>
      <h1>{p.name}</h1>
      <p>
        <button class="tag" type="button" data-copy={`#${p.tag}`}>#{p.tag}</button>
        {p.club ? <a href={clubPath(GAME, p.club.tag)}>{p.club.name}</a> : <span>No club</span>}
        <Freshness at={at} stale={stale} />
      </p>
    </div>
    <p class="score"><b>{num(p.trophies)}</b> trophies</p>
  </div>
);

export const PlayerView: FC<{ player: BrawlPlayer; history: TrophyPoint[]; brawlers: Brawler[] }> = ({ player: p, history, brawlers }) => {
  const names: Names = new Map(brawlers.map((b) => [b.id, b.name]));
  const owned = new Set(p.brawlers.map((b) => b.id));
  const missing = brawlers.filter((b) => !owned.has(b.id));
  const total = p.brawlers.length + missing.length;
  const maxed = p.brawlers.filter((b) => b.power === 11).length;
  return (
    <>
      <Stats
        items={[
          ["Best trophies", num(p.highest)],
          p.rankedName ? ["Ranked", p.rankedName, p.rankedBest ? `Best ${p.rankedBest}` : undefined] : null,
          ["3v3 wins", num(p.wins3v3)],
          ["Showdown wins", num(p.winsShowdown)],
          ["At power 11", `${maxed} of ${p.brawlers.length}`],
        ]}
      />
      <TrophyChart points={history} />
      <Section title="Brawler collection" note={missing.length ? `${p.brawlers.length} of ${total} collected` : `All ${total} collected`}>
        <ol class="album">
          {p.brawlers.map((b, index) => (
            <Slot number={index + 1} name={b.name} note={`${num(b.trophies)} trophies`} href={`/brawl-stars/brawlers/${b.id}`} max={b.power === 11} extra={index >= FIRST_ROWS}>
              <BrawlerIcon id={b.id} name="" size={76} />
              <span class="power" title={`Power ${b.power}: ${b.gadgets} gadgets, ${b.starPowers} star powers, ${b.gears} gears${b.hyper ? ", hypercharge" : ""}`}>{b.power}</span>
            </Slot>
          ))}
          {missing.map((b, index) => (
            <Slot number={p.brawlers.length + index + 1} name={b.name} href={`/brawl-stars/brawlers/${b.id}`} extra={p.brawlers.length + index >= FIRST_ROWS} />
          ))}
        </ol>
        {total > FIRST_ROWS ? <button class="button" type="button" data-more>Show all {total}</button> : null}
      </Section>
      <Section title="Recent battles" note={p.battles.length ? <FormStrip outcomes={p.battles.map((b) => b.outcome)} /> : undefined}>
        {p.battles.length ? (
          <ol class="battles">{p.battles.map((battle) => <Battle battle={battle} me={p.tag} names={names} />)}</ol>
        ) : <Empty>No recent battles. The game only shares a player's last 25.</Empty>}
      </Section>
    </>
  );
};

export const ClubBand: FC<{ club: Cached<BrawlClub> }> = ({ club: { data: c, at, stale } }) => (
  <div class="head person">
    <span class="plate"><img src={brawlImage.club(c.badge)} alt="" width="104" height="104" /></span>
    <div>
      <h1>{c.name}</h1>
      <p><button class="tag" type="button" data-copy={`#${c.tag}`}>#{c.tag}</button><Freshness at={at} stale={stale} /></p>
    </div>
    <p class="score"><b>{num(c.trophies)}</b> trophies</p>
  </div>
);

export const ClubView: FC<{ club: BrawlClub }> = ({ club: c }) => (
  <>
    {c.description ? <p class="blurb">{c.description}</p> : null}
    <Stats items={[["Members", `${c.members.length} of 30`], ["Joining", c.type], ["Trophies to join", num(c.required)]]} />
    <Section title="Members">
      <table class="table ranking">
        <thead><tr><th>#</th><th>Player</th><th class="n">Trophies</th></tr></thead>
        <tbody>
          {c.members.map((m, index) => (
            <tr>
              <td class="rank"><span>{index + 1}</span></td>
              <td>
                <a class="who" href={playerPath(GAME, m.tag)}>
                  <img src={brawlImage.icon(m.icon)} alt="" width="40" height="40" loading="lazy" />
                  <span>{m.name}<small>{m.role}</small></span>
                </a>
              </td>
              <td class="n">{num(m.trophies)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  </>
);

export const BrawlerBand: FC<{ brawler: Brawler }> = ({ brawler: b }) => (
  <div class="head person">
    <span class="plate"><img src={brawlImage.brawler(b.id)} alt="" width="128" height="128" /></span>
    <div>
      <h1>{b.name}</h1>
      <p>{b.rarity}{b.role ? ` ${b.role.toLowerCase()}` : ""}</p>
    </div>
  </div>
);

export const BrawlerView: FC<{ brawler: Brawler; usage?: Usage; battles: number; maps: (Usage & { map: string })[] }> = ({ brawler: b, usage, battles, maps }) => (
  <>
    {b.description ? <p class="blurb">{b.description}</p> : null}
    {usage ? (
      <Stats
        items={[
          ["Win rate this week", <WinRate wins={usage.wins} uses={usage.uses} />],
          ["Picked", num(usage.uses), `times in ${num(battles)} battles`],
        ]}
      />
    ) : <Empty>This brawler hasn't appeared in this week's sample yet.</Empty>}
    <div class="split">
      <Section title="Abilities">
        <ul class="abilities">
          {[...b.gadgets.map((a) => ({ ...a, kind: "Gadget", src: brawlImage.gadget(a.id) })),
            ...b.starPowers.map((a) => ({ ...a, kind: "Star power", src: brawlImage.starPower(a.id) }))].map((a) => (
            <li>
              <img src={a.src} alt="" width="48" height="48" loading="lazy" />
              <div><b>{a.name}</b> <small>{a.kind}</small>{a.description ? <p>{a.description}</p> : null}</div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="On live maps" note="Last 7 days">
        {maps.length ? (
          <table class="table">
            <thead><tr><th>Map</th><th>Win rate</th><th class="n">Picks</th></tr></thead>
            <tbody>
              {maps.map((row) => (
                <tr><td>{row.map}</td><td><WinRate wins={row.wins} uses={row.uses} /></td><td class="n">{num(row.uses)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Not enough battles on the current maps yet.</Empty>}
      </Section>
    </div>
  </>
);
