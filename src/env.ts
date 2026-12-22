export type Game = "brawl-stars" | "clash-royale";

export type Env = {
  DB: D1Database;
  LOOKUPS: RateLimit;
  VERSION: WorkerVersionMetadata;
  BRAWL_STARS_API_BASE_URL: string;
  BRAWL_STARS_API_TOKEN: string;
  CLASH_ROYALE_API_BASE_URL: string;
  CLASH_ROYALE_API_TOKEN: string;
};

export const DAY_MS = 86_400_000;
export const dayOf = (time: number) => Math.floor(time / DAY_MS);
