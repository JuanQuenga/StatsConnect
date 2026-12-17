import { dayKey, type DeckObservation, type MetaMode } from "./lib/battles";

export const FOLD_CHUNK_BATTLES = 500;
/** Aggregate rows applied per fold mutation so each stays well under Convex's 1s / 4096-query limits. */
export const CLASH_FOLD_CHUNK_ENTRIES = 300;
export const CLASH_FLUSH_BATCH_SIZE = 50;

export type ClashFoldEntry =
  | {
      table: "deck";
      day: number;
      mode: MetaMode;
      deckHash: string;
      cardIds: number[];
      evolutionIds: number[];
      uses: number;
      wins: number;
      crowns: number;
      trophySum: number;
      trophySamples: number;
      arenaIds: number[];
      arenaNames: string[];
    }
  | {
      table: "card";
      day: number;
      mode: MetaMode;
      cardId: number;
      uses: number;
      wins: number;
    }
  | {
      table: "tower";
      day: number;
      mode: MetaMode;
      towerCardId: number;
      uses: number;
      wins: number;
    }
  | {
      table: "matchup";
      day: number;
      mode: MetaMode;
      deckHash: string;
      oppDeckHash: string;
      cardIds: number[];
      oppCardIds: number[];
      uses: number;
      wins: number;
    }
  | {
      table: "touched";
      mode: MetaMode;
      day: number;
    };

export type DeckDelta = {
  day: number;
  mode: MetaMode;
  deckHash: string;
  cardIds: number[];
  evolutionIds: number[];
  uses: number;
  wins: number;
  crowns: number;
  trophySum: number;
  trophySamples: number;
  arenaIds: Set<number>;
  arenaNames: Set<string>;
};

export type CardDelta = {
  day: number;
  mode: MetaMode;
  cardId: number;
  uses: number;
  wins: number;
};

export type TowerDelta = {
  day: number;
  mode: MetaMode;
  towerCardId: number;
  uses: number;
  wins: number;
};

export type MatchupDelta = {
  day: number;
  mode: MetaMode;
  deckHash: string;
  oppDeckHash: string;
  cardIds: number[];
  oppCardIds: number[];
  uses: number;
  wins: number;
};

export type ClashFoldDeltas = {
  deckDeltas: Map<string, DeckDelta>;
  cardDeltas: Map<string, CardDelta>;
  towerDeltas: Map<string, TowerDelta>;
  matchupDeltas: Map<string, MatchupDelta>;
  touched: Map<string, { mode: MetaMode; day: number }>;
};

export function encodeClashFoldInput(observations: DeckObservation[]): string {
  return JSON.stringify(observations);
}

export function decodeClashFoldInput(payload: string | undefined): DeckObservation[] {
  if (!payload) return [];
  try {
    const parsed: unknown = JSON.parse(payload);
    return Array.isArray(parsed) ? (parsed as DeckObservation[]) : [];
  } catch {
    return [];
  }
}

export function newClashFoldDeltas(): ClashFoldDeltas {
  return {
    deckDeltas: new Map(),
    cardDeltas: new Map(),
    towerDeltas: new Map(),
    matchupDeltas: new Map(),
    touched: new Map(),
  };
}

export function accumulateObservations(
  acc: ClashFoldDeltas,
  accepted: DeckObservation[],
): void {
  const { deckDeltas, cardDeltas, towerDeltas, matchupDeltas, touched } = acc;

  for (const item of accepted) {
    const day = dayKey(item.battleTime);
    touched.set(`${item.mode}:${day}`, { mode: item.mode, day });

    const deckKey = `${day}:${item.mode}:${item.deckHash}`;
    const existing = deckDeltas.get(deckKey);
    const hasTrophies = item.trophies !== undefined;
    if (existing) {
      existing.uses += 1;
      existing.wins += item.won ? 1 : 0;
      existing.crowns += item.crowns;
      existing.trophySum += hasTrophies ? item.trophies! : 0;
      existing.trophySamples += hasTrophies ? 1 : 0;
      if (item.arenaId !== undefined) existing.arenaIds.add(item.arenaId);
      if (item.arenaName !== undefined) existing.arenaNames.add(item.arenaName);
    } else {
      deckDeltas.set(deckKey, {
        day,
        mode: item.mode,
        deckHash: item.deckHash,
        cardIds: item.cardIds,
        evolutionIds: item.evolutionIds,
        uses: 1,
        wins: item.won ? 1 : 0,
        crowns: item.crowns,
        trophySum: hasTrophies ? item.trophies! : 0,
        trophySamples: hasTrophies ? 1 : 0,
        arenaIds: new Set(item.arenaId !== undefined ? [item.arenaId] : []),
        arenaNames: new Set(item.arenaName !== undefined ? [item.arenaName] : []),
      });
    }

    for (const cardId of item.cardIds) {
      const cardKey = `${day}:${item.mode}:${cardId}`;
      const card = cardDeltas.get(cardKey) ?? { day, mode: item.mode, cardId, uses: 0, wins: 0 };
      card.uses += 1;
      card.wins += item.won ? 1 : 0;
      cardDeltas.set(cardKey, card);
    }

    if (item.towerCardId !== undefined) {
      const towerKey = `${day}:${item.mode}:${item.towerCardId}`;
      const tower = towerDeltas.get(towerKey) ?? {
        day,
        mode: item.mode,
        towerCardId: item.towerCardId,
        uses: 0,
        wins: 0,
      };
      tower.uses += 1;
      tower.wins += item.won ? 1 : 0;
      towerDeltas.set(towerKey, tower);
    }
  }

  const observationsByBattle = new Map<string, DeckObservation[]>();
  for (const item of accepted) {
    const sides = observationsByBattle.get(item.fingerprint) ?? [];
    sides.push(item);
    observationsByBattle.set(item.fingerprint, sides);
  }
  for (const sides of observationsByBattle.values()) {
    if (sides.length !== 2) continue;
    const [left, right] = sides;
    const day = dayKey(left.battleTime);
    for (const [self, opp] of [[left, right], [right, left]] as const) {
      const matchupKey = `${day}:${self.mode}:${self.deckHash}:${opp.deckHash}`;
      const matchup = matchupDeltas.get(matchupKey) ?? {
        day,
        mode: self.mode,
        deckHash: self.deckHash,
        oppDeckHash: opp.deckHash,
        cardIds: self.cardIds,
        oppCardIds: opp.cardIds,
        uses: 0,
        wins: 0,
      };
      matchup.uses += 1;
      matchup.wins += self.won ? 1 : 0;
      matchupDeltas.set(matchupKey, matchup);
    }
  }
}

/** Deterministic flat list of aggregate entries for chunked application. */
export function clashFoldEntries(deltas: ClashFoldDeltas): ClashFoldEntry[] {
  const entries: ClashFoldEntry[] = [];
  for (const key of [...deltas.deckDeltas.keys()].sort()) {
    const d = deltas.deckDeltas.get(key)!;
    entries.push({
      table: "deck",
      day: d.day,
      mode: d.mode,
      deckHash: d.deckHash,
      cardIds: d.cardIds,
      evolutionIds: d.evolutionIds,
      uses: d.uses,
      wins: d.wins,
      crowns: d.crowns,
      trophySum: d.trophySum,
      trophySamples: d.trophySamples,
      arenaIds: [...d.arenaIds].sort((a, b) => a - b),
      arenaNames: [...d.arenaNames].sort(),
    });
  }
  for (const key of [...deltas.cardDeltas.keys()].sort()) {
    const c = deltas.cardDeltas.get(key)!;
    entries.push({ table: "card", day: c.day, mode: c.mode, cardId: c.cardId, uses: c.uses, wins: c.wins });
  }
  for (const key of [...deltas.towerDeltas.keys()].sort()) {
    const t = deltas.towerDeltas.get(key)!;
    entries.push({ table: "tower", day: t.day, mode: t.mode, towerCardId: t.towerCardId, uses: t.uses, wins: t.wins });
  }
  for (const key of [...deltas.matchupDeltas.keys()].sort()) {
    const m = deltas.matchupDeltas.get(key)!;
    entries.push({
      table: "matchup",
      day: m.day,
      mode: m.mode,
      deckHash: m.deckHash,
      oppDeckHash: m.oppDeckHash,
      cardIds: m.cardIds,
      oppCardIds: m.oppCardIds,
      uses: m.uses,
      wins: m.wins,
    });
  }
  for (const key of [...deltas.touched.keys()].sort()) {
    const t = deltas.touched.get(key)!;
    entries.push({ table: "touched", mode: t.mode, day: t.day });
  }
  return entries;
}

export function entriesToClashFoldDeltas(entries: ClashFoldEntry[]): ClashFoldDeltas {
  const deltas = newClashFoldDeltas();
  for (const entry of entries) {
    if (entry.table === "deck") {
      deltas.deckDeltas.set(`${entry.day}:${entry.mode}:${entry.deckHash}`, {
        day: entry.day,
        mode: entry.mode,
        deckHash: entry.deckHash,
        cardIds: entry.cardIds,
        evolutionIds: entry.evolutionIds,
        uses: entry.uses,
        wins: entry.wins,
        crowns: entry.crowns,
        trophySum: entry.trophySum,
        trophySamples: entry.trophySamples,
        arenaIds: new Set(entry.arenaIds),
        arenaNames: new Set(entry.arenaNames),
      });
    } else if (entry.table === "card") {
      deltas.cardDeltas.set(`${entry.day}:${entry.mode}:${entry.cardId}`, {
        day: entry.day,
        mode: entry.mode,
        cardId: entry.cardId,
        uses: entry.uses,
        wins: entry.wins,
      });
    } else if (entry.table === "tower") {
      deltas.towerDeltas.set(`${entry.day}:${entry.mode}:${entry.towerCardId}`, {
        day: entry.day,
        mode: entry.mode,
        towerCardId: entry.towerCardId,
        uses: entry.uses,
        wins: entry.wins,
      });
    } else if (entry.table === "matchup") {
      deltas.matchupDeltas.set(`${entry.day}:${entry.mode}:${entry.deckHash}:${entry.oppDeckHash}`, {
        day: entry.day,
        mode: entry.mode,
        deckHash: entry.deckHash,
        oppDeckHash: entry.oppDeckHash,
        cardIds: entry.cardIds,
        oppCardIds: entry.oppCardIds,
        uses: entry.uses,
        wins: entry.wins,
      });
    } else {
      deltas.touched.set(`${entry.mode}:${entry.day}`, { mode: entry.mode, day: entry.day });
    }
  }
  return deltas;
}
