/**
 * Pure helpers for compact daily player snapshots.
 *
 * recordProfile compares the scalar fields of a day's snapshot and patches
 * the small snapshot document only when one of them changed.
 */

/** Every field the daily snapshot document carries. */
export type SnapshotScalars = {
  recordedAt: number;
  name: string;
  trophies: number;
  highestTrophies: number;
  expLevel: number;
  victory3v3: number;
  soloVictories: number;
  duoVictories: number;
  clubTag: string | undefined;
  clubName: string | undefined;
  iconId: number | undefined;
  brawlerCount: number;
  power11Count: number;
  rankedCurrent: number | undefined;
  rankedCurrentName: string | undefined;
  rankedSeasonBest: number | undefined;
  rankedSeasonBestName: string | undefined;
  rankedBest: number | undefined;
  rankedBestName: string | undefined;
};

const SCALAR_FIELDS = [
  "recordedAt",
  "name",
  "trophies",
  "highestTrophies",
  "expLevel",
  "victory3v3",
  "soloVictories",
  "duoVictories",
  "clubTag",
  "clubName",
  "iconId",
  "brawlerCount",
  "power11Count",
  "rankedCurrent",
  "rankedCurrentName",
  "rankedSeasonBest",
  "rankedSeasonBestName",
  "rankedBest",
  "rankedBestName",
] as const;

/** Same field-by-field comparison recordProfile has always used. */
export function snapshotScalarsChanged(
  existing: Partial<Record<(typeof SCALAR_FIELDS)[number], unknown>>,
  incoming: SnapshotScalars,
): boolean {
  return SCALAR_FIELDS.some((field) => existing[field] !== incoming[field]);
}
