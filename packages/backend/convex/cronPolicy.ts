/**
 * Shared, dependency-free policy for the heavy background pipeline crons.
 *
 * Crons run on every deployment that pushes this tree, including short-lived
 * dev deployments. Each cron target checks this policy before doing work and
 * becomes a no-op when disabled. The default is enabled so production never
 * needs an env change; dev deployments opt out with BACKGROUND_CRON_ENABLED=0.
 */

export const BACKGROUND_CRON_ENV = "BACKGROUND_CRON_ENABLED";

const DISABLED_VALUES = new Set(["0", "false", "off", "no"]);

export function backgroundCronEnabled(env: Record<string, string | undefined>): boolean {
  const value = env[BACKGROUND_CRON_ENV];
  if (value === undefined) return true;
  return !DISABLED_VALUES.has(value.trim().toLowerCase());
}

/**
 * Deck rankings are rebuilt from per-day deckStats aggregates, so the 7-day
 * window re-reads seven days of rows on every run. Splitting the windows keeps
 * the 1-day board fresh on the existing 30-minute cadence while the expensive
 * 7-day scan, which reads up to 60,000 rows and moves slowly, runs twice a day.
 */
export const ROLLUP_ALL_WINDOWS = [1, 7] as const;
export const ROLLUP_FAST_INTERVAL_MINUTES = 1440;
export const ROLLUP_FULL_INTERVAL_MINUTES = 1440;

export type RollupCronKind = "fast" | "full";

/** Windows one cron invocation recomputes; both windows share a once-daily deferred fold & rollup tick. */
export function rollupWindowsForCron(_kind: RollupCronKind): number[] {
  return [...ROLLUP_ALL_WINDOWS];
}

/** Coarse validity so scheduling mistakes fail a test instead of the bill. */
export function rollupScheduleIsConsistent(): boolean {
  const union = new Set([
    ...rollupWindowsForCron("fast"),
    ...rollupWindowsForCron("full"),
  ]);
  const declared = new Set<number>(ROLLUP_ALL_WINDOWS);
  const same = union.size === declared.size && [...union].every((value) => declared.has(value));
  return (
    same &&
    ROLLUP_FULL_INTERVAL_MINUTES >= ROLLUP_FAST_INTERVAL_MINUTES &&
    ROLLUP_FULL_INTERVAL_MINUTES % ROLLUP_FAST_INTERVAL_MINUTES === 0
  );
}

/**
 * How often new Brawl battles are folded into the map, brawler, team and
 * matchup aggregates. Folding in bulk is what keeps ingest I/O low: the longer
 * the interval, the more battles share each aggregate row and the fewer rows
 * are rewritten. The cost is freshness: meta pages trail ingest by up to one
 * interval. Once a day keeps each daily aggregate row to a single write per day.
 */
export const BRAWL_FOLD_INTERVAL_HOURS = 24;
