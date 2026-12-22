import { DAY_MS, dayOf, type Env, type Game } from "./env.ts";
import { nameKey } from "./tags.ts";
import { NotFoundError } from "./upstream.ts";

export type Cached<T> = { data: T; at: number; stale: boolean };

const MISSING = "null";
const MISSING_TTL = 600;

/**
 * Reads `key` from D1, or loads and stores it. When a refresh fails, the old copy is
 * returned marked stale, so a game API outage degrades the site instead of breaking it.
 */
export async function cached<T>(env: Env, key: string, ttlSeconds: number, load: () => Promise<T>): Promise<Cached<T>> {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT body, fetched_at, expires_at FROM cache WHERE key = ?")
    .bind(key)
    .first<{ body: string; fetched_at: number; expires_at: number }>();
  if (row && row.expires_at > now) {
    if (row.body === MISSING) throw new NotFoundError("Not found");
    return { data: JSON.parse(row.body) as T, at: row.fetched_at, stale: false };
  }

  const save = (body: string, ttl: number) =>
    env.DB.prepare(
      `INSERT INTO cache (key, body, fetched_at, expires_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (key) DO UPDATE SET body = ?2, fetched_at = ?3, expires_at = ?4`,
    )
      .bind(key, body, now, now + ttl * 1_000)
      .run();

  let data: T;
  try {
    data = await load();
  } catch (error) {
    if (error instanceof NotFoundError) {
      await save(MISSING, MISSING_TTL);
      throw error;
    }
    if (row && row.body !== MISSING) return { data: JSON.parse(row.body) as T, at: row.fetched_at, stale: true };
    throw error;
  }
  await save(JSON.stringify(data), ttlSeconds);
  return { data, at: now, stale: false };
}

export type PlayerRow = { tag: string; name: string; trophies: number; club?: string | null };

/** Makes players findable by name. Unchanged rows are only rewritten once a week. 0 trophies means unknown. */
export async function rememberPlayers(env: Env, game: Game, players: PlayerRow[]): Promise<void> {
  if (!players.length) return;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO players (game, tag, name, name_key, trophies, club, seen_at)
     SELECT ?1, value ->> 0, value ->> 1, value ->> 2, value ->> 3, value ->> 4, ?3 FROM json_each(?2) WHERE true
     ON CONFLICT (game, tag) DO UPDATE SET
       name = excluded.name, name_key = excluded.name_key,
       trophies = CASE WHEN excluded.trophies > 0 THEN excluded.trophies ELSE players.trophies END,
       club = excluded.club, seen_at = excluded.seen_at
     WHERE players.name <> excluded.name OR players.seen_at < ?4
        OR (excluded.trophies > 0 AND excluded.trophies <> players.trophies)`,
  )
    .bind(
      game,
      JSON.stringify(players.map((p) => [p.tag, p.name, nameKey(p.name), p.trophies, p.club ?? null])),
      now,
      now - 7 * DAY_MS,
    )
    .run();
}

export async function searchPlayers(env: Env, game: Game, query: string): Promise<PlayerRow[]> {
  const key = nameKey(query);
  if (!key) return [];
  const { results } = await env.DB.prepare(
    `SELECT tag, name, trophies, club FROM players
     WHERE game = ?1 AND name_key >= ?2 AND name_key < ?3 ORDER BY trophies DESC LIMIT 20`,
  )
    .bind(game, key, `${key}\u{10FFFF}`)
    .all<PlayerRow>();
  return results;
}

export async function recordTrophies(env: Env, game: Game, players: { tag: string; trophies: number }[]): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO trophies (game, tag, day, trophies)
     SELECT ?1, value ->> 0, ?3, value ->> 1 FROM json_each(?2) WHERE true
     ON CONFLICT (game, tag, day) DO UPDATE SET trophies = excluded.trophies
     WHERE trophies.trophies <> excluded.trophies`,
  )
    .bind(game, JSON.stringify(players.map((p) => [p.tag, p.trophies])), dayOf(Date.now()))
    .run();
}

export type TrophyPoint = { day: number; trophies: number };

export async function trophyHistory(env: Env, game: Game, tag: string): Promise<TrophyPoint[]> {
  const { results } = await env.DB.prepare(
    "SELECT day, trophies FROM trophies WHERE game = ? AND tag = ? AND day >= ? ORDER BY day",
  )
    .bind(game, tag, dayOf(Date.now()) - 90)
    .all<TrophyPoint>();
  return results;
}
