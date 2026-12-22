import * as brawl from "./brawl.ts";
import * as clash from "./clash.ts";
import { DAY_MS, dayOf, type Env, type Game } from "./env.ts";
import { apiTime } from "./tags.ts";

/**
 * The stats sample: every half hour, read the battle logs of a few leaderboard players and
 * count both sides of each new battle. Pages sum the last seven days.
 */
export const SAMPLE_INTERVAL_MS = 30 * 60_000;
export const SAMPLE_PLAYERS = 10;
export const WINDOW_DAYS = 7;
/** Battles older than this are ignored, so `battles` only has to remember a few days. */
const MAX_BATTLE_AGE_MS = 2 * DAY_MS;

export type Kind = "battles" | "brawler" | "map" | "card" | "deck";
type Entry = { kind: Kind; key: string; won: boolean };
export type Observation = { id: string; time: number; entries: Entry[] };

export function observeBrawl(battle: brawl.ApiBrawlBattle, tag: string): Observation | null {
  const { teams, result, type } = battle.battle;
  if (teams?.length !== 2 || (result !== "victory" && result !== "defeat") || type === "friendly") return null;
  const mine = teams.findIndex((team) => team.some((p) => p.tag === `#${tag}`));
  if (mine < 0) return null;
  const winner = result === "victory" ? mine : 1 - mine;
  const mapId = battle.event?.id;
  const entries = teams.flatMap((team, index) =>
    team.flatMap((p): Entry[] => {
      if (!p.brawler?.id) return [];
      const won = index === winner;
      const own: Entry = { kind: "brawler", key: String(p.brawler.id), won };
      return mapId ? [own, { kind: "map", key: `${mapId}:${p.brawler.id}`, won }] : [own];
    }),
  );
  const first = teams.flat().map((p) => p.tag).sort()[0];
  return { id: `b${battle.battleTime}${first}`, time: apiTime(battle.battleTime), entries };
}

const CLASH_TYPES = new Set(["PvP", "pathOfLegend", "challenge", "tournament", "riverRacePvP"]);
/** Modes that hand out decks or bend the rules, so results say little about the deck. */
const CLASH_ODD_MODES = /draft|mirror|touchdown|rage|ramp|duel|megadeck|triplee?lixir/i;

/** Cards in a stable order; evolutions and heroes count as different cards from their base. */
export function deckKey(cards: { id: number; evolutionLevel?: number }[]): string {
  const suffix = { base: "", evolution: "e", hero: "h" } as const;
  return cards.map((c) => `${c.id}${suffix[clash.variantOf(c.evolutionLevel)]}`).sort().join("-");
}

export function parseDeckKey(key: string): { id: number; variant: clash.Variant }[] {
  return key.split("-").map((part) => ({
    id: Number.parseInt(part, 10),
    variant: part.endsWith("e") ? "evolution" : part.endsWith("h") ? "hero" : "base",
  }));
}

export function observeClash(battle: clash.ApiClashBattle): Observation | null {
  if (!CLASH_TYPES.has(battle.type ?? "") || CLASH_ODD_MODES.test(battle.gameMode?.name ?? "")) return null;
  if (battle.deckSelection && battle.deckSelection !== "collection") return null;
  if (battle.team?.length !== 1 || battle.opponent?.length !== 1) return null;
  const sides = [battle.team[0]!, battle.opponent[0]!];
  if (sides.some((s) => s.cards?.length !== 8) || sides[0]!.crowns === sides[1]!.crowns) return null;
  const entries = sides.flatMap((side, index): Entry[] => {
    const won = (side.crowns ?? 0) > (sides[1 - index]!.crowns ?? 0);
    return [
      { kind: "deck", key: deckKey(side.cards!), won },
      ...side.cards!.map((c): Entry => ({ kind: "card", key: String(c.id), won })),
    ];
  });
  return { id: `c${battle.battleTime}${sides.map((s) => s.tag).sort().join("")}`, time: apiTime(battle.battleTime), entries };
}

/** Adds battles that have not been counted yet. Returns how many were new. */
export async function count(env: Env, game: Game, observations: Observation[], now: number): Promise<number> {
  const recent = new Map(
    observations.filter((o) => o.time > now - MAX_BATTLE_AGE_MS && o.time <= now + DAY_MS).map((o) => [o.id, o]),
  );
  if (!recent.size) return 0;
  const { results } = await env.DB.prepare(
    `INSERT OR IGNORE INTO battles (id, day) SELECT value ->> 0, value ->> 1 FROM json_each(?) RETURNING id`,
  )
    .bind(JSON.stringify([...recent.values()].map((o) => [o.id, dayOf(o.time)])))
    .all<{ id: string }>();

  const totals = new Map<string, [Kind, number, string, number, number]>();
  const add = (kind: Kind, day: number, key: string, won: boolean) => {
    const id = `${kind}|${day}|${key}`;
    const row = totals.get(id) ?? [kind, day, key, 0, 0];
    row[3] += 1;
    if (won) row[4] += 1;
    totals.set(id, row);
  };
  for (const { id } of results) {
    const battle = recent.get(id);
    if (!battle) continue;
    const day = dayOf(battle.time);
    add("battles", day, "", false);
    for (const entry of battle.entries) add(entry.kind, day, entry.key, entry.won);
  }
  if (totals.size) {
    await env.DB.prepare(
      `INSERT INTO usage (game, kind, day, key, uses, wins)
       SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4 FROM json_each(?2) WHERE true
       ON CONFLICT (game, kind, day, key) DO UPDATE SET uses = uses + excluded.uses, wins = wins + excluded.wins`,
    )
      .bind(game, JSON.stringify([...totals.values()]))
      .run();
  }
  return results.length;
}

/** Walks through the leaderboard a few players at a time, so each run reads different logs. */
export function pickSample<T>(players: T[], now: number): T[] {
  if (players.length <= SAMPLE_PLAYERS) return players;
  const start = (Math.floor(now / SAMPLE_INTERVAL_MS) * SAMPLE_PLAYERS) % players.length;
  return [...players, ...players].slice(start, start + SAMPLE_PLAYERS);
}

async function sampleGame(env: Env, game: Game, now: number): Promise<number> {
  const ranking = await (game === "brawl-stars" ? brawl.loadPlayerRanking(env) : clash.loadPlayerRanking(env));
  const logs = await Promise.allSettled(
    pickSample(ranking.data, now).map(async ({ tag }) =>
      game === "brawl-stars"
        ? (await brawl.loadBattleLog(env, tag)).map((b) => observeBrawl(b, tag))
        : (await clash.loadBattleLog(env, tag)).map(observeClash),
    ),
  );
  const observations = logs.flatMap((log) => (log.status === "fulfilled" ? log.value : [])).filter((o) => o !== null);
  return count(env, game, observations, now);
}

async function prune(env: Env, now: number): Promise<void> {
  const today = dayOf(now);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM cache WHERE expires_at < ?").bind(now - DAY_MS),
    env.DB.prepare("DELETE FROM battles WHERE day < ?").bind(today - 4),
    env.DB.prepare("DELETE FROM usage WHERE day < ?").bind(today - WINDOW_DAYS),
    env.DB.prepare("DELETE FROM trophies WHERE day < ?").bind(today - 90),
    env.DB.prepare("DELETE FROM players WHERE seen_at < ?").bind(now - 120 * DAY_MS),
  ]);
}

export async function runScheduled(env: Env, now: number): Promise<void> {
  const [bs, cr] = await Promise.allSettled([sampleGame(env, "brawl-stars", now), sampleGame(env, "clash-royale", now)]);
  for (const [game, run] of [["brawl-stars", bs], ["clash-royale", cr]] as const) {
    if (run.status === "fulfilled") console.log(`${game}: counted ${run.value} new battles`);
    else console.error(`${game}: sample failed`, String(run.reason));
  }
  if (now % DAY_MS < SAMPLE_INTERVAL_MS) await prune(env, now);
}

export type Usage = { key: string; uses: number; wins: number };

/**
 * Best performers of the last week. Win rates are pulled toward 50% as if everyone had 20 more
 * even games, so two lucky wins don't top the list.
 */
export async function topUsage(
  env: Env,
  game: Game,
  kind: Kind,
  { minimum = 1, limit = 300, prefix = "" }: { minimum?: number; limit?: number; prefix?: string } = {},
): Promise<Usage[]> {
  const { results } = await env.DB.prepare(
    `SELECT key, SUM(uses) AS u, SUM(wins) AS w FROM usage
     WHERE game = ?1 AND kind = ?2 AND day > ?3 AND key >= ?4 AND key < ?5
     GROUP BY key HAVING u >= ?6 ORDER BY (w + 10.0) / (u + 20) DESC, u DESC LIMIT ?7`,
  )
    .bind(game, kind, dayOf(Date.now()) - WINDOW_DAYS, prefix, `${prefix}\u{10FFFF}`, minimum, limit)
    .all<{ key: string; u: number; w: number }>();
  return results.map((r) => ({ key: r.key, uses: r.u, wins: r.w }));
}

export async function battleCount(env: Env, game: Game): Promise<number> {
  return (await topUsage(env, game, "battles"))[0]?.uses ?? 0;
}

/** Best three brawlers for each map in one query. */
export async function topBrawlersByMap(env: Env, mapIds: number[]): Promise<Map<number, Usage[]>> {
  const { results } = await env.DB.prepare(
    `SELECT key, SUM(uses) AS u, SUM(wins) AS w FROM usage
     WHERE game = 'brawl-stars' AND kind = 'map' AND day > ?1
       AND CAST(key AS INTEGER) IN (SELECT value FROM json_each(?2))
     GROUP BY key HAVING u >= 5 ORDER BY (w + 10.0) / (u + 20) DESC, u DESC`,
  )
    .bind(dayOf(Date.now()) - WINDOW_DAYS, JSON.stringify(mapIds))
    .all<{ key: string; u: number; w: number }>();
  const byMap = new Map<number, Usage[]>();
  for (const row of results) {
    const [map, brawler] = row.key.split(":");
    const list = byMap.get(Number(map)) ?? [];
    if (list.length < 3) list.push({ key: brawler!, uses: row.u, wins: row.w });
    byMap.set(Number(map), list);
  }
  return byMap;
}
