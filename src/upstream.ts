import type { Env, Game } from "./env.ts";

/** The game API answered, and there is no such player, clan or club. */
export class NotFoundError extends Error {}
/** The game API is down, throttled or rejected our key. */
export class UpstreamError extends Error {}

async function getJson(url: string, token?: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    throw new UpstreamError(`Request failed: ${error instanceof Error ? error.name : "unknown"}`);
  }
  if (response.status === 404) {
    await response.body?.cancel();
    throw new NotFoundError("Not found");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new UpstreamError(`Game API returned ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    throw new UpstreamError("Game API returned invalid JSON");
  }
}

/** Official Supercell API for one game, through the RoyaleAPI fixed-IP proxy. */
export function gameApi<T>(env: Env, game: Game, path: string): Promise<T> {
  return (game === "brawl-stars"
    ? getJson(env.BRAWL_STARS_API_BASE_URL + path, env.BRAWL_STARS_API_TOKEN)
    : getJson(env.CLASH_ROYALE_API_BASE_URL + path, env.CLASH_ROYALE_API_TOKEN)) as Promise<T>;
}

/** Community catalog with the brawler descriptions and rarities the official API leaves out. */
export function brawlCatalogApi<T>(path: string): Promise<T> {
  return getJson(`https://api.brawlapi.com/v1${path}`) as Promise<T>;
}
