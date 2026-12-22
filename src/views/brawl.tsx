import type { FC } from "hono/jsx";
import type { BrawlBattle, BrawlClub, BrawlEvent, Brawler, BrawlPlayer, Ranked } from "../brawl.ts";
import type { Usage } from "../stats.ts";
import type { Cached, TrophyPoint } from "../store.ts";
import { clubPath, playerPath } from "../tags.ts";
import {
  ago, BrawlerIcon, brawlImage, Empty, FormStrip, Freshness, num, Section, signed, Stats, TrophyChart, WinRate,
} from "./ui.tsx";

const GAME = "brawl-stars" as const;
export type Names = Map<number, string>;

/** "ends in 3h" is the useful part of a rotation slot. */
function endsIn(end: number, now: number): string {
  const hours = Math.max(1, Math.round((end - now) / 3_600_000));
  return hours < 48 ? `${hours}h left` : `${Math.round(hours / 24)}d left`;
}

export const Rotation: FC<{ events: BrawlEvent[]; best: Map<number, Usage[]>; names: Names; now: number }> = ({ events, best, names, now }) => (
  <ul class="rotation">
    {events.map((event) => {
      const top = best.get(event.id) ?? [];
      return (
        <li>
          <img class="map" src={brawlImage.map(event.id)} alt="" width="54" height="80" loading="lazy" />
          <div>
            <h3>{event.map}</h3>
            <p>{event.mode} <span class="dim">{endsIn(event.end, now)}</span></p>
          </div>
          <span class="picks">
            {top.map((row) => {
              const id = Number(row.key);
              return <a href={`/brawl-stars/brawlers/${id}`}><BrawlerIcon id={id} name={names.get(id) ?? "Brawler"} size={44} /></a>;
            })}
          </span>
        </li>
      );
    })}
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
      <thead><tr><th>Brawler</th><th class="wide">Class</th><th>Win rate</th><th class="n">Battles</th></tr></thead>
      <tbody>
        {rows.map(({ brawler, stat }) => (
          <tr data-name={`${brawler.name} ${brawler.rarity} ${brawler.role}`.toLowerCase()}>
            <td>
              <a class="who" href={`/brawl-stars/brawlers/${brawler.id}`}>
                <BrawlerIcon id={brawler.id} name="" />
                <span>{brawler.name}<small style={`color:${brawler.color}`}>{brawler.rarity}</small></span>
              </a>
            </td>
            <td class="wide dim">{brawler.role}</td>
            <td>{stat ? <WinRate wins={stat.wins} uses={stat.uses} /> : <span class="dim">Not sampled yet</span>}</td>
            <td class="n">{stat ? num(stat.uses) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

export const RankingTable: FC<{ rows: Ranked[]; type: "players" | "clubs" }> = ({ rows, type }) => (
  <table class="table">
    <thead><tr><th class="n">#</th><th>{type === "players" ? "Player" : "Club"}</th><th class="n">Trophies</th></tr></thead>
    <tbody>
      {rows.map((row) => (
        <tr>
          <td class="n rank">{row.rank}</td>
          <td>
            <a class="who" href={type === "players" ? playerPath(GAME, row.tag) : clubPath(GAME, row.tag)}>
              <img src={type === "players" ? brawlImage.icon(row.icon) : brawlImage.club(row.icon)} alt="" width="36" height="36" loading="lazy" />
              <span>{row.name}{row.detail ? <small>{row.detail}</small> : null}</span>
            </a>
          </td>
          <td class="n">{num(row.score)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const Battle: FC<{ battle: BrawlBattle; me: string; names: Names }> = ({ battle, me, names }) => (
  <li class={`battle ${battle.outcome ?? "none"}`}>
    <div class="battle-head">
      {battle.brawler ? <BrawlerIcon id={battle.brawler} name={names.get(battle.brawler) ?? "Brawler"} size={48} /> : null}
      <div>
        <b>
          {battle.rank ? `Finished #${battle.rank}` : battle.outcome === "win" ? "Won" : battle.outcome === "loss" ? "Lost" : battle.outcome === "draw" ? "Drew" : "Played"}
          {battle.change ? <em class={battle.change > 0 ? "up" : "down"}>{signed(battle.change)}</em> : null}
          {battle.star ? <em class="star">Star player</em> : null}
        </b>
        <span>{battle.ranked ? "Ranked " : ""}{battle.mode}{battle.map ? ` on ${battle.map}` : ""}</span>
      </div>
      <time datetime={new Date(battle.time).toISOString()}>{ago(battle.time)}</time>
    </div>
    {battle.teams.length === 2 ? (
      <div class="teams">
        {battle.teams.map((team) => (
          <span>
            {team.map((p) => (
              <a href={playerPath(GAME, p.tag)} class={p.tag === me ? "me" : undefined} title={p.name}>
                <BrawlerIcon id={p.brawler} name={`${p.name}, ${names.get(p.brawler) ?? "brawler"}`} size={32} />
              </a>
            ))}
          </span>
        ))}
      </div>
    ) : null}
  </li>
);

export const PlayerView: FC<{ player: Cached<BrawlPlayer>; history: TrophyPoint[]; names: Names }> = ({ player: { data: p, at, stale }, history, names }) => {
  const maxed = p.brawlers.filter((b) => b.power === 11).length;
  return (
    <>
      <div class="profile" data-recent={JSON.stringify({ game: GAME, tag: p.tag, name: p.name })}>
        <img src={brawlImage.icon(p.icon)} alt="" width="88" height="88" />
        <div>
          <h1>{p.name}</h1>
          <p>
            <button class="tag" type="button" data-copy={`#${p.tag}`}>#{p.tag}</button>
            {p.club ? <a href={clubPath(GAME, p.club.tag)}>{p.club.name}</a> : <span class="dim">No club</span>}
          </p>
          <Freshness at={at} stale={stale} />
        </div>
      </div>
      <Stats
        items={[
          ["Trophies", num(p.trophies), `Best ${num(p.highest)}`],
          p.rankedName ? ["Ranked", p.rankedName, p.rankedBest ? `Best ${p.rankedBest}` : undefined] : null,
          ["3v3 wins", num(p.wins3v3)],
          ["Showdown wins", num(p.winsShowdown)],
          ["Brawlers", num(p.brawlers.length), `${maxed} at power 11`],
        ]}
      />
      <TrophyChart points={history} />
      <div class="split">
        <Section title="Recent battles">
          {p.battles.length ? (
            <>
              <FormStrip outcomes={p.battles.map((b) => b.outcome)} />
              <ol class="battles">{p.battles.map((battle) => <Battle battle={battle} me={p.tag} names={names} />)}</ol>
            </>
          ) : <Empty>No recent battles. The game only shares a player's last 25.</Empty>}
        </Section>
        <Section title="Brawlers" note="Highest trophies first">
          <ul class="roster">
            {p.brawlers.map((b, index) => (
              <li class={index >= 24 ? "extra" : undefined}>
                <a href={`/brawl-stars/brawlers/${b.id}`}>
                  <BrawlerIcon id={b.id} name="" size={44} />
                  <span>{b.name}<small>{num(b.trophies)} trophies</small></span>
                  <b class={b.power === 11 ? "max" : undefined} title={`${b.gadgets} gadgets, ${b.starPowers} star powers, ${b.gears} gears${b.hyper ? ", hypercharge" : ""}`}>
                    {b.power}
                  </b>
                </a>
              </li>
            ))}
          </ul>
          {p.brawlers.length > 24 ? <button class="more" type="button" data-more>Show all {p.brawlers.length}</button> : null}
        </Section>
      </div>
    </>
  );
};

export const ClubView: FC<{ club: Cached<BrawlClub> }> = ({ club: { data: c, at, stale } }) => (
  <>
    <div class="profile">
      <img src={brawlImage.club(c.badge)} alt="" width="88" height="88" />
      <div>
        <h1>{c.name}</h1>
        <p><button class="tag" type="button" data-copy={`#${c.tag}`}>#{c.tag}</button></p>
        <Freshness at={at} stale={stale} />
      </div>
    </div>
    {c.description ? <p class="blurb">{c.description}</p> : null}
    <Stats
      items={[
        ["Trophies", num(c.trophies)],
        ["Members", `${c.members.length}/30`],
        ["Required", num(c.required)],
        ["Joining", c.type],
      ]}
    />
    <Section title="Members">
      <table class="table">
        <thead><tr><th class="n">#</th><th>Player</th><th class="n">Trophies</th></tr></thead>
        <tbody>
          {c.members.map((m, index) => (
            <tr>
              <td class="n rank">{index + 1}</td>
              <td>
                <a class="who" href={playerPath(GAME, m.tag)}>
                  <img src={brawlImage.icon(m.icon)} alt="" width="36" height="36" loading="lazy" />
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

export const BrawlerView: FC<{ brawler: Brawler; usage?: Usage; battles: number; maps: (Usage & { map: string })[] }> = ({ brawler: b, usage, battles, maps }) => (
  <>
    <div class="profile">
      <img src={brawlImage.brawler(b.id)} alt="" width="112" height="112" />
      <div>
        <h1>{b.name}</h1>
        <p><span style={`color:${b.color}`}>{b.rarity}</span> <span class="dim">{b.role}</span></p>
      </div>
    </div>
    {b.description ? <p class="blurb">{b.description}</p> : null}
    {usage ? (
      <Stats
        items={[
          ["Win rate", <WinRate wins={usage.wins} uses={usage.uses} />],
          ["Picked in", `${((usage.uses / Math.max(1, battles)) * 100).toFixed(1)}%`, `${num(usage.uses)} picks in ${num(battles)} battles`],
        ]}
      />
    ) : <Empty>This brawler hasn't appeared in this week's sample yet.</Empty>}
    <div class="split">
      <Section title="Abilities">
        <ul class="abilities">
          {[...b.gadgets.map((a) => ({ ...a, kind: "Gadget", src: brawlImage.gadget(a.id) })),
            ...b.starPowers.map((a) => ({ ...a, kind: "Star power", src: brawlImage.starPower(a.id) }))].map((a) => (
            <li>
              <img src={a.src} alt="" width="44" height="44" loading="lazy" />
              <div><b>{a.name}</b> <small>{a.kind}</small>{a.description ? <p>{a.description}</p> : null}</div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="On today's maps" note="Win rate over the last 7 days">
        {maps.length ? (
          <table class="table">
            <tbody>
              {maps.map((row) => (
                <tr><td>{row.map}</td><td><WinRate wins={row.wins} uses={row.uses} /></td><td class="n">{num(row.uses)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>Not enough battles on today's maps yet.</Empty>}
      </Section>
    </div>
  </>
);
