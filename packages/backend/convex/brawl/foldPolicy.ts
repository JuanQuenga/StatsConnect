/**
 * Pure aggregation folding for battle-log ingest.
 *
 * Each battle folds one delta row per (map, brawler, trophy bucket). The
 * bucket rows partition the data — every pick has exactly one trophy bucket —
 * so the old "all + personal bucket" double fold was a fully redundant copy.
 * The "all" view is reconstructed by summing bucket rows at read time
 * (see bucketPolicy.ts), which halves the ingest fan-out: a fresh 3v3 battle
 * now folds 50 read/write pairs instead of ~100.
 */

export type TrophyBucket = "0-499" | "500-999" | "1000+";

export type StatDelta = {
  picks: number;
  wins: number;
  losses: number;
  starPlayer: number;
  firstBattleAt?: number;
  lastBattleAt?: number;
};

export type TeamStatDelta = StatDelta & {
  brawlerIds: number[];
};

export function newDelta(won: boolean | null, isStar: boolean, observedAt?: number): StatDelta {
  return {
    picks: 1,
    wins: won === true ? 1 : 0,
    losses: won === false ? 1 : 0,
    starPlayer: isStar ? 1 : 0,
    ...(observedAt !== undefined
      ? { firstBattleAt: observedAt, lastBattleAt: observedAt }
      : {}),
  };
}

export function newTeamDelta(won: boolean | null, brawlerIds: number[]): TeamStatDelta {
  return {
    ...newDelta(won, false),
    brawlerIds: [...brawlerIds],
  };
}

export function foldDelta<T extends StatDelta>(map: Map<string, T>, key: string, delta: T): void {
  const existing = map.get(key);
  if (!existing) {
    map.set(key, delta);
    return;
  }
  existing.picks += delta.picks;
  existing.wins += delta.wins;
  existing.losses += delta.losses;
  existing.starPlayer += delta.starPlayer;
  if (delta.firstBattleAt !== undefined) {
    existing.firstBattleAt = Math.min(existing.firstBattleAt ?? delta.firstBattleAt, delta.firstBattleAt);
  }
  if (delta.lastBattleAt !== undefined) {
    existing.lastBattleAt = Math.max(existing.lastBattleAt ?? delta.lastBattleAt, delta.lastBattleAt);
  }
}

export function teamHash(ids: number[]) {
  return [...ids].sort((a, b) => a - b).join("-");
}

export type FoldPerson = {
  brawlerId: number;
  bucket: TrophyBucket;
  won: boolean | null;
  isStar: boolean;
};

export type FoldTeam = {
  bucket: TrophyBucket;
  brawlerIds: number[];
  /** null only for draws in the matchup fold. */
  won: boolean | null;
  people: FoldPerson[];
};

export type FoldMaps = {
  brawlerDeltas: Map<string, StatDelta>;
  dailyBrawlerDeltas: Map<string, StatDelta>;
  teamDeltas: Map<string, TeamStatDelta>;
  matchupDeltas: Map<string, StatDelta>;
  dailyMatchupDeltas: Map<string, StatDelta>;
};

export function newFoldMaps(): FoldMaps {
  return {
    brawlerDeltas: new Map(),
    dailyBrawlerDeltas: new Map(),
    teamDeltas: new Map(),
    matchupDeltas: new Map(),
    dailyMatchupDeltas: new Map(),
  };
}

export type FoldInput = {
  mapId: number;
  trendDay: number | null;
  observedAt: number | null;
  /** Every participant with a valid brawler, both teams or a solo lobby. */
  people: FoldPerson[];
  /** Teams folded into lifetime team stats; decided results only. */
  statTeams: FoldTeam[] | null;
  /** Teams folded into matchup stats; draws included with won = null. */
  matchupTeams: FoldTeam[] | null;
};

export function foldBattle(maps: FoldMaps, input: FoldInput): void {
  const { mapId, trendDay, observedAt, people } = input;
  const decided = observedAt !== null && trendDay !== null;

  for (const person of people) {
    foldDelta(
      maps.brawlerDeltas,
      `${mapId}|${person.brawlerId}|${person.bucket}`,
      newDelta(person.won, person.isStar, decided ? observedAt! : undefined),
    );
    if (decided) {
      foldDelta(
        maps.dailyBrawlerDeltas,
        `${mapId}|${person.brawlerId}|${person.bucket}|${trendDay}`,
        newDelta(person.won, person.isStar, observedAt!),
      );
    }
  }

  for (const team of input.statTeams ?? []) {
    foldDelta(
      maps.teamDeltas,
      `${mapId}|${team.bucket}|${teamHash(team.brawlerIds)}`,
      {
        ...newTeamDelta(team.won, team.brawlerIds),
        ...(decided ? { lastBattleAt: observedAt! } : {}),
      },
    );
  }

  for (const team of input.matchupTeams ?? []) {
    for (const opponent of input.matchupTeams ?? []) {
      if (opponent === team) continue;
      for (const person of team.people) {
        for (const opponentBrawlerId of opponent.brawlerIds) {
          foldDelta(
            maps.matchupDeltas,
            `${mapId}|${person.bucket}|${person.brawlerId}|${opponentBrawlerId}`,
            newDelta(team.won, false),
          );
          if (decided) {
            foldDelta(
              maps.dailyMatchupDeltas,
              `${0}|${person.bucket}|${person.brawlerId}|${opponentBrawlerId}|${trendDay}`,
              newDelta(team.won, false, observedAt!),
            );
          }
        }
      }
    }
  }
}

// --- Deferred folding -----------------------------------------------------
//
// Ingest stores each new battle's FoldInput on its ledger row instead of
// updating the aggregate tables battle by battle. A scheduled rollup folds
// every pending battle in memory and writes each aggregate row once per run,
// so a (map, bucket, brawler, opponent) pair hit by fifty battles costs one
// read and one write instead of fifty.

const BUCKETS: readonly TrophyBucket[] = ["0-499", "500-999", "1000+"];

function encodeWon(won: boolean | null): number {
  return won === true ? 1 : won === false ? 0 : -1;
}

function decodeWon(value: unknown): boolean | null {
  return value === 1 ? true : value === 0 ? false : null;
}

function bucketIndex(bucket: TrophyBucket): number {
  return Math.max(0, BUCKETS.indexOf(bucket));
}

function bucketAt(value: unknown): TrophyBucket {
  return BUCKETS[typeof value === "number" ? value : 0] ?? BUCKETS[0];
}

/** Compact JSON form of one battle's FoldInput, stored on its ledger row. */
export function encodeFoldInput(input: FoldInput): string {
  return JSON.stringify([
    input.mapId,
    input.trendDay,
    input.observedAt,
    input.people.map((person) => [
      person.brawlerId,
      bucketIndex(person.bucket),
      encodeWon(person.won),
      person.isStar ? 1 : 0,
    ]),
    input.statTeams?.map((team) => [bucketIndex(team.bucket), encodeWon(team.won), team.brawlerIds]) ?? null,
    input.matchupTeams?.map((team) => [
      bucketIndex(team.bucket),
      encodeWon(team.won),
      team.brawlerIds,
      team.people.map((person) => [person.brawlerId, bucketIndex(person.bucket)]),
    ]) ?? null,
  ]);
}

/** Inverse of encodeFoldInput; null for anything that is not a stored fold. */
export function decodeFoldInput(text: string | undefined): FoldInput | null {
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 6 || typeof parsed[0] !== "number") return null;
  const [mapId, trendDay, observedAt, people, statTeams, matchupTeams] = parsed as [
    number,
    number | null,
    number | null,
    unknown,
    unknown,
    unknown,
  ];
  if (!Array.isArray(people)) return null;
  const numbers = (value: unknown): number[] =>
    Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];
  return {
    mapId,
    trendDay: typeof trendDay === "number" ? trendDay : null,
    observedAt: typeof observedAt === "number" ? observedAt : null,
    people: (people as unknown[][]).map((person) => ({
      brawlerId: Number(person[0]),
      bucket: bucketAt(person[1]),
      won: decodeWon(person[2]),
      isStar: person[3] === 1,
    })),
    statTeams: Array.isArray(statTeams)
      ? (statTeams as unknown[][]).map((team) => ({
          bucket: bucketAt(team[0]),
          won: decodeWon(team[1]),
          brawlerIds: numbers(team[2]),
          people: [],
        }))
      : null,
    matchupTeams: Array.isArray(matchupTeams)
      ? (matchupTeams as unknown[][]).map((team) => ({
          bucket: bucketAt(team[0]),
          won: decodeWon(team[1]),
          brawlerIds: numbers(team[2]),
          people: (Array.isArray(team[3]) ? (team[3] as unknown[][]) : []).map((person) => ({
            brawlerId: Number(person[0]),
            bucket: bucketAt(person[1]),
            won: null,
            isStar: false,
          })),
        }))
      : null,
  };
}

/** Aggregate table one folded delta belongs to. */
export type FoldTable = "brawler" | "dailyBrawler" | "team" | "matchup" | "dailyMatchup";

export type FoldEntry = {
  table: FoldTable;
  key: string;
  picks: number;
  wins: number;
  losses: number;
  starPlayer: number;
  firstBattleAt?: number;
  lastBattleAt?: number;
  brawlerIds?: number[];
};

const FOLD_TABLES: ReadonlyArray<[FoldTable, keyof FoldMaps]> = [
  ["brawler", "brawlerDeltas"],
  ["dailyBrawler", "dailyBrawlerDeltas"],
  ["team", "teamDeltas"],
  ["matchup", "matchupDeltas"],
  ["dailyMatchup", "dailyMatchupDeltas"],
];

/**
 * Every folded delta as a flat list in a deterministic order (table, then
 * key). A rollup that restarts recomputes the same list from the same
 * battles, so chunk N always holds the same entries and is applied once.
 */
export function foldEntries(maps: FoldMaps): FoldEntry[] {
  const entries: FoldEntry[] = [];
  for (const [table, field] of FOLD_TABLES) {
    const deltas = maps[field] as Map<string, StatDelta & { brawlerIds?: number[] }>;
    for (const key of [...deltas.keys()].sort()) {
      const delta = deltas.get(key)!;
      entries.push({
        table,
        key,
        picks: delta.picks,
        wins: delta.wins,
        losses: delta.losses,
        starPlayer: delta.starPlayer,
        ...(delta.firstBattleAt !== undefined ? { firstBattleAt: delta.firstBattleAt } : {}),
        ...(delta.lastBattleAt !== undefined ? { lastBattleAt: delta.lastBattleAt } : {}),
        ...(delta.brawlerIds ? { brawlerIds: delta.brawlerIds } : {}),
      });
    }
  }
  return entries;
}

/** Groups a chunk's entries back into the per-table maps the store applies. */
export function entriesToMaps(entries: FoldEntry[]): FoldMaps {
  const maps = newFoldMaps();
  for (const entry of entries) {
    const { table, key, brawlerIds, ...delta } = entry;
    const field = FOLD_TABLES.find(([name]) => name === table)![1];
    if (field === "teamDeltas") {
      maps.teamDeltas.set(key, { ...delta, brawlerIds: brawlerIds ?? [] });
    } else {
      maps[field].set(key, delta);
    }
  }
  return maps;
}

/** Aggregate rows read and written per apply transaction of the Brawl fold. */
export const FOLD_CHUNK_ENTRIES = 1_000;
