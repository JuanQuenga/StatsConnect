import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "../_generated/server";
import type { MutationCtx } from "../_generated/server";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import { clashTables, crawlSource, metaMode } from "./schema";
import { dayKey, dayKeysBack, type DeckObservation, type MetaMode } from "./lib/battles";
import { cardSummaryFreezeAt } from "./summaryPolicy";

declare const process: { env: Record<string, string | undefined> };

/**
 * Database half of the battle-log pipeline. Everything here runs in the default
 * Convex runtime; the fetching lives in `crawler.ts`.
 */

const RETENTION_DAYS = 30;
/**
 * Every matchup reader looks back seven days (deck matchups, card summaries,
 * analytics), and matchup rows are the largest Clash table. Eight days keeps
 * the full window plus a day of slack.
 */
const MATCHUP_RETENTION_DAYS = 8;
/** Name search only needs players seen recently; `record` refreshes updatedAt on re-sighting. */
const PLAYER_DIRECTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Battle logs only go back 25 battles, so dedup keys older than this are dead weight. */
const SEEN_BATTLE_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;
const RANKING_WINDOWS = [1, 7] as const;
/** Matches the deck ranking's CLASH_MIN_DECK_USES default in `crawler.ts`. */
const MIN_TOWER_USES = 5;
const MIN_MATCHUP_USES = 5;
const PROFILE_HISTORY_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
const PLAYER_ACTIVITY_RETENTION_MS = 120 * 24 * 60 * 60 * 1000;
/**
 * The activity calendar reads the last 90 days. Rows store retentionAt as
 * battleTime + 120 days, so pruning 28 days early keeps 92 days of battles
 * without rewriting any stored row.
 */
const PLAYER_ACTIVITY_EARLY_PRUNE_MS = 28 * 24 * 60 * 60 * 1000;

const observation = v.object({
  fingerprint: v.string(),
  battleTime: v.number(),
  mode: metaMode,
  gameMode: v.string(),
  deckHash: v.string(),
  cardIds: v.array(v.number()),
  evolutionIds: v.array(v.number()),
  towerCardId: v.optional(v.number()),
  trophies: v.optional(v.number()),
  arenaId: v.optional(v.number()),
  arenaName: v.optional(v.string()),
  won: v.boolean(),
  crowns: v.number(),
  opponentCrowns: v.number()
});

const matchupResult = v.object({
  oppDeckHash: v.string(),
  cardIds: v.array(v.number()),
  uses: v.number(),
  wins: v.number(),
  winRate: v.number()
});

const playerBattleResult = v.union(v.literal("win"), v.literal("loss"), v.literal("draw"));

function isKnownDeck(cardIds: number[]) {
  return cardIds.length === 8 && cardIds.every((cardId) => Number.isInteger(cardId) && cardId > 0);
}

export async function bump(ctx: MutationCtx, name: string, delta: number) {
  if (!delta) return;
  const existing = await ctx.db
    .query("clashPipelineCounters")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (existing) await ctx.db.patch(existing._id, { value: existing.value + delta, updatedAt: Date.now() });
  else await ctx.db.insert("clashPipelineCounters", { name, value: delta, updatedAt: Date.now() });
}

export const reserveRequestBudget = internalMutation({
  args: {
    job: v.union(v.literal("discover"), v.literal("crawl"), v.literal("clanWatch")),
    requested: v.number(),
    dailyLimit: v.number(),
  },
  returns: v.object({ granted: v.number(), used: v.number(), limit: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const day = dayKey(now);
    const requested = Math.max(0, Math.floor(args.requested));
    const limit = Math.max(0, Math.floor(args.dailyLimit));
    const row = await ctx.db
      .query("clashCrawlerBudgets")
      .withIndex("by_day_and_job", (query) => query.eq("day", day).eq("job", args.job))
      .unique();
    const used = row?.reserved ?? 0;
    const granted = Math.min(requested, Math.max(0, limit - used));

    if (row) {
      if (granted > 0) {
        await ctx.db.patch(row._id, { reserved: used + granted, updatedAt: now });
      }
    } else if (granted > 0) {
      await ctx.db.insert("clashCrawlerBudgets", {
        day,
        job: args.job,
        reserved: granted,
        updatedAt: now,
      });
    }

    return { granted, used: used + granted, limit };
  },
});

// --- Crawl queue ----------------------------------------------------------

export const upsertTargets = internalMutation({
  args: {
    targets: v.array(v.object({ tag: v.string(), source: crawlSource, priority: v.number() }))
  },
  handler: async (ctx, args) => {
    let added = 0;
    for (const target of args.targets) {
      const tag = target.tag.trim().replaceAll(" ", "").replace(/^#/, "").toUpperCase();
      const existing = await ctx.db
        .query("clashCrawlTargets")
        .withIndex("by_tag", (q) => q.eq("tag", tag))
        .unique();

      if (existing) {
        // Re-appearing at the top of a leaderboard revives a target that had
        // been disabled for repeated failures.
        await ctx.db.patch(existing._id, {
          source: target.source,
          priority: Math.min(existing.priority, target.priority),
          disabled: false,
          consecutiveFailures: 0
        });
        continue;
      }

      await ctx.db.insert("clashCrawlTargets", {
        tag,
        source: target.source,
        priority: target.priority,
        nextDueAt: Date.now(),
        consecutiveFailures: 0,
        disabled: false
      });
      added += 1;
    }
    await bump(ctx, "clashCrawlTargets", added);
    return { added, seen: args.targets.length };
  }
});

/**
 * Hands out the next batch of due targets and immediately pushes their due time
 * forward, so an overlapping cron run picks up different tags.
 */
export const claimTargets = internalMutation({
  args: { limit: v.number(), leaseMs: v.number() },
  handler: async (ctx, args) => {
    const now = Date.now();
    const due = await ctx.db
      .query("clashCrawlTargets")
      .withIndex("by_due", (q) => q.eq("disabled", false).lte("nextDueAt", now))
      .take(Math.min(args.limit, 50));

    for (const target of due) {
      await ctx.db.patch(target._id, { nextDueAt: now + args.leaseMs });
    }

    return due.map((target) => ({ id: target._id, tag: target.tag, lastBattleTime: target.lastBattleTime }));
  }
});

// --- Ingest ---------------------------------------------------------------

export const ingestBattles = internalMutation({
  args: {
    targetId: v.optional(v.id("clashCrawlTargets")),
    observations: v.array(observation),
    newestBattleTime: v.optional(v.number()),
    /** Seconds until this target is polled again. */
    revisitSeconds: v.number(),
    failed: v.optional(v.boolean())
  },
  returns: v.object({ battles: v.number(), observations: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();

    if (args.targetId) {
      const target = await ctx.db.get(args.targetId);
      if (target) {
        const failures = args.failed ? target.consecutiveFailures + 1 : 0;
        await ctx.db.patch(args.targetId, {
          lastFetchedAt: now,
          consecutiveFailures: failures,
          // Three strikes usually means the tag was deleted or renamed.
          disabled: failures >= 3,
          nextDueAt: now + args.revisitSeconds * 1000,
          lastBattleTime: args.observations.reduce(
            (newest, item) => Math.max(newest, item.battleTime),
            Math.max(target.lastBattleTime ?? 0, args.newestBattleTime ?? 0)
          )
        });
      }
    }

    if (args.failed) {
      await bump(ctx, "playerFetchFailures", 1);
      return { battles: 0, observations: 0 };
    }
    await bump(ctx, "playerFetches", 1);

    // Aggregates assume eight-card decks (the rankings derive deck totals from
    // card uses / 8), so a battle with any malformed side is dropped whole.
    const malformed = new Set(
      args.observations.filter((item) => !isKnownDeck(item.cardIds)).map((item) => item.fingerprint)
    );
    const observations = args.observations.filter((item) => !malformed.has(item.fingerprint));

    // One battle produces two observations sharing a fingerprint. Keep the
    // whole battle if it is new, so both decks are counted or neither is.
    const fingerprints = [...new Set(observations.map((item) => item.fingerprint))];
    const fresh: string[] = [];
    for (const fingerprint of fingerprints) {
      const seen = await ctx.db
        .query("clashSeenBattles")
        .withIndex("by_fingerprint", (q) => q.eq("fingerprint", fingerprint))
        .unique();
      if (!seen) fresh.push(fingerprint);
    }
    if (!fresh.length) return { battles: 0, observations: 0 };

    const freshSet = new Set(fresh);
    const accepted = observations.filter((item) => freshSet.has(item.fingerprint));

    for (const fingerprint of fresh) {
      const time = accepted.find((item) => item.fingerprint === fingerprint)?.battleTime ?? now;
      await ctx.db.insert("clashSeenBattles", { fingerprint, battleTime: time });
    }

    // Fold in memory first: 50 observations touch the same ~120 card rows, and
    // a transaction should not write the same document fifty times.
    type DeckDelta = {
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
    const deckDeltas = new Map<string, DeckDelta>();
    const cardDeltas = new Map<string, { day: number; mode: MetaMode; cardId: number; uses: number; wins: number }>();
    const towerDeltas = new Map<
      string,
      { day: number; mode: MetaMode; towerCardId: number; uses: number; wins: number }
    >();
    type MatchupDelta = {
      day: number;
      mode: MetaMode;
      deckHash: string;
      oppDeckHash: string;
      cardIds: number[];
      oppCardIds: number[];
      uses: number;
      wins: number;
    };
    const matchupDeltas = new Map<string, MatchupDelta>();

    for (const item of accepted) {
      const day = dayKey(item.battleTime);
      const mode = item.mode as MetaMode;
      const deckKey = `${day}:${mode}:${item.deckHash}`;
      const deck = deckDeltas.get(deckKey) ?? {
        day,
        mode,
        deckHash: item.deckHash,
        cardIds: item.cardIds,
        evolutionIds: item.evolutionIds,
        uses: 0,
        wins: 0,
        crowns: 0,
        trophySum: 0,
        trophySamples: 0,
        arenaIds: new Set<number>(),
        arenaNames: new Set<string>()
      };
      deck.uses += 1;
      deck.wins += item.won ? 1 : 0;
      deck.crowns += item.crowns;
      if (item.trophies !== undefined) {
        deck.trophySum += item.trophies;
        deck.trophySamples += 1;
      }
      if (item.arenaId !== undefined) deck.arenaIds.add(item.arenaId);
      if (item.arenaName) deck.arenaNames.add(item.arenaName);
      deckDeltas.set(deckKey, deck);

      for (const cardId of item.cardIds) {
        const cardKey = `${day}:${mode}:${cardId}`;
        const card = cardDeltas.get(cardKey) ?? { day, mode, cardId, uses: 0, wins: 0 };
        card.uses += 1;
        card.wins += item.won ? 1 : 0;
        cardDeltas.set(cardKey, card);
      }

      // Older battle logs and reconnects can lack a Tower Troop reading
      // entirely; skip rather than folding it under a sentinel id so the
      // aggregate never counts a troop that was never observed.
      if (item.towerCardId !== undefined) {
        const towerKey = `${day}:${mode}:${item.towerCardId}`;
        const tower = towerDeltas.get(towerKey) ?? { day, mode, towerCardId: item.towerCardId, uses: 0, wins: 0 };
        tower.uses += 1;
        tower.wins += item.won ? 1 : 0;
        towerDeltas.set(towerKey, tower);
      }
    }

    // Each fresh battle contributes both ordered perspectives exactly once.
    // The parser normally guarantees two eight-card sides; keep the guard here
    // as well so malformed or future observations never pollute the matchup table.
    const observationsByBattle = new Map<string, DeckObservation[]>();
    for (const item of accepted) {
      const sides = observationsByBattle.get(item.fingerprint) ?? [];
      sides.push(item);
      observationsByBattle.set(item.fingerprint, sides);
    }
    for (const sides of observationsByBattle.values()) {
      if (sides.length !== 2) continue;
      const [left, right] = sides;
      if (!isKnownDeck(left.cardIds) || !isKnownDeck(right.cardIds)) continue;

      for (const [self, opponent] of [
        [left, right],
        [right, left]
      ] as const) {
        const day = dayKey(self.battleTime);
        const matchupKey = `${day}:${self.mode}:${self.deckHash}:${opponent.deckHash}`;
        const matchup = matchupDeltas.get(matchupKey) ?? {
          day,
          mode: self.mode as MetaMode,
          deckHash: self.deckHash,
          oppDeckHash: opponent.deckHash,
          cardIds: self.cardIds,
          oppCardIds: opponent.cardIds,
          uses: 0,
          wins: 0
        };
        matchup.uses += 1;
        matchup.wins += self.won ? 1 : 0;
        matchupDeltas.set(matchupKey, matchup);
      }
    }

    for (const delta of deckDeltas.values()) {
      const existing = await ctx.db
        .query("deckStats")
        .withIndex("by_day_and_mode_and_deck", (q) =>
          q.eq("day", delta.day).eq("mode", delta.mode).eq("deckHash", delta.deckHash)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          uses: existing.uses + delta.uses,
          wins: existing.wins + delta.wins,
          crowns: existing.crowns + delta.crowns,
          trophySum: (existing.trophySum ?? 0) + delta.trophySum,
          trophySamples: (existing.trophySamples ?? 0) + delta.trophySamples,
          arenaIds: [...new Set([...(existing.arenaIds ?? []), ...delta.arenaIds])],
          arenaNames: [...new Set([...(existing.arenaNames ?? []), ...delta.arenaNames])]
        });
      } else {
        await ctx.db.insert("deckStats", {
          ...delta,
          arenaIds: [...delta.arenaIds],
          arenaNames: [...delta.arenaNames]
        });
      }
    }

    for (const delta of cardDeltas.values()) {
      const existing = await ctx.db
        .query("cardStats")
        .withIndex("by_day_and_mode_and_card", (q) =>
          q.eq("day", delta.day).eq("mode", delta.mode).eq("cardId", delta.cardId)
        )
        .unique();

      if (existing) await ctx.db.patch(existing._id, { uses: existing.uses + delta.uses, wins: existing.wins + delta.wins });
      else await ctx.db.insert("cardStats", delta);
    }

    for (const delta of towerDeltas.values()) {
      const existing = await ctx.db
        .query("towerStats")
        .withIndex("by_day_and_mode_and_tower", (q) =>
          q.eq("day", delta.day).eq("mode", delta.mode).eq("towerCardId", delta.towerCardId)
        )
        .unique();

      if (existing) await ctx.db.patch(existing._id, { uses: existing.uses + delta.uses, wins: existing.wins + delta.wins });
      else await ctx.db.insert("towerStats", delta);
    }

    for (const delta of matchupDeltas.values()) {
      const existing = await ctx.db
        .query("matchupStats")
        .withIndex("by_day_and_mode_and_deck_hash_and_opp_deck_hash", (q) =>
          q
            .eq("day", delta.day)
            .eq("mode", delta.mode)
            .eq("deckHash", delta.deckHash)
            .eq("oppDeckHash", delta.oppDeckHash)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          uses: existing.uses + delta.uses,
          wins: existing.wins + delta.wins
        });
      } else {
        await ctx.db.insert("matchupStats", delta);
      }
    }

    // Late battles for a day whose card summary already froze mark it dirty,
    // once per rebuild cycle, so materializeCardDay rebuilds that (mode, day)
    // after its refresh window instead of on every late arrival.
    const touched = new Map([...deckDeltas.values()].map((delta) => [`${delta.mode}:${delta.day}`, delta]));
    for (const { mode, day } of touched.values()) {
      if (now < cardSummaryFreezeAt(day)) continue;
      const marker = await ctx.db
        .query("cardSummaryRuns")
        .withIndex("by_mode_and_day", (q) => q.eq("mode", mode).eq("day", day))
        .unique();
      if (marker && marker.dirtySince === undefined && marker.computedAt >= cardSummaryFreezeAt(day)) {
        await ctx.db.patch(marker._id, { dirtySince: now });
      }
    }

    await bump(ctx, "battlesIngested", fresh.length);
    await bump(ctx, "observationsIngested", accepted.length);

    return { battles: fresh.length, observations: accepted.length };
  }
});

export const ingestPlayerActivity = internalMutation({
  args: {
    tag: v.string(),
    battles: v.array(v.object({
      fingerprint: v.string(),
      battleTime: v.number(),
      result: playerBattleResult
    }))
  },
  returns: v.object({ inserted: v.number(), seen: v.number() }),
  handler: async (ctx, args) => {
    const tag = args.tag.trim().replaceAll(" ", "").replace(/^#/, "").toUpperCase();
    let inserted = 0;

    for (const battle of args.battles.slice(0, 50)) {
      const existing = await ctx.db
        .query("clashPlayerBattles")
        .withIndex("by_tag_and_fingerprint", (q) => q.eq("tag", tag).eq("fingerprint", battle.fingerprint))
        .first();
      if (existing) continue;

      await ctx.db.insert("clashPlayerBattles", {
        tag,
        ...battle,
        retentionAt: battle.battleTime + PLAYER_ACTIVITY_RETENTION_MS
      });
      inserted += 1;
    }

    return { inserted, seen: Math.min(args.battles.length, 50) };
  }
});

// --- Rollup ---------------------------------------------------------------

export const deckStatsForDay = internalQuery({
  args: { day: v.number(), cursor: v.union(v.string(), v.null()), numItems: v.number() },
  handler: async (ctx, args) => {
    return ctx.db
      .query("deckStats")
      .withIndex("by_day", (q) => q.eq("day", args.day))
      .paginate({ cursor: args.cursor, numItems: args.numItems });
  }
});

/** Hard ceiling for the published deck board and the per-mode ranking read. */
export const MAX_RANKING_SIZE = 500;

const deckStatsDoc = v.object({
  _id: v.id("deckStats"),
  _creationTime: v.number(),
  ...clashTables.deckStats.validator.fields
});

/**
 * The first `limit` decks of one mode-day in ranking order (uses descending,
 * oldest first among equal uses) plus the mode's total deck uses, so the
 * 1-day ranking skips the long tail of decks seen only a few times.
 *
 * Rows come back in (uses, _creationTime) ascending order, the same order the
 * full by_day scan fed into the ranking's stable sort by uses.
 */
export const rankableDecksForDay = internalQuery({
  args: { day: v.number(), mode: metaMode, minUses: v.number(), limit: v.number() },
  returns: v.object({ rows: v.array(deckStatsDoc), totalUses: v.number(), docsRead: v.number() }),
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(Math.floor(args.limit), 1), MAX_RANKING_SIZE);
    const top = await ctx.db
      .query("deckStats")
      .withIndex("by_day_and_mode_and_uses", (q) =>
        q.eq("day", args.day).eq("mode", args.mode).gte("uses", args.minUses)
      )
      .order("desc")
      .take(limit);
    let rows = top.reverse();
    let docsRead = rows.length;
    if (rows.length === limit) {
      // Descending index order keeps the newest decks within the cutoff use
      // count, but the ranking breaks ties oldest first, so refill that count
      // in ascending creation order.
      const cutoff = rows[0].uses;
      const above = rows.filter((row) => row.uses > cutoff);
      const tied = await ctx.db
        .query("deckStats")
        .withIndex("by_day_and_mode_and_uses", (q) =>
          q.eq("day", args.day).eq("mode", args.mode).eq("uses", cutoff)
        )
        .take(limit - above.length);
      docsRead += tied.length;
      rows = [...tied, ...above];
    }
    // Every observation adds one deck use and eight card uses in the same
    // transaction (ingestBattles only accepts eight-card decks), so summed
    // card uses over eight is the mode's deck-use total.
    const cards = await ctx.db
      .query("cardStats")
      .withIndex("by_day_and_mode_and_card", (q) => q.eq("day", args.day).eq("mode", args.mode))
      .take(1_000);
    return {
      rows,
      totalUses: cards.reduce((total, row) => total + row.uses, 0) / 8,
      // Every document read, including discarded cutoff candidates and the
      // cardStats denominator rows, so run logs reflect real read volume.
      docsRead: docsRead + cards.length
    };
  }
});

export const writeDeckRankings = internalMutation({
  args: {
    windowDays: v.number(),
    mode: metaMode,
    rows: v.array(
      v.object({
        deckHash: v.string(),
        cardIds: v.array(v.number()),
        evolutionIds: v.array(v.number()),
        uses: v.number(),
        wins: v.number(),
        winRate: v.number(),
        usageRate: v.number(),
        averageTrophies: v.optional(v.number()),
        trophySamples: v.optional(v.number()),
        arenaIds: v.optional(v.array(v.number())),
        arenaNames: v.optional(v.array(v.string()))
      })
    )
  },
  returns: v.object({ written: v.number() }),
  handler: async (ctx, args) => {
    const stale = await ctx.db
      .query("deckRankings")
      .withIndex("by_window_and_mode", (q) => q.eq("windowDays", args.windowDays).eq("mode", args.mode))
      .take(500);
    for (const row of stale) await ctx.db.delete(row._id);

    const computedAt = Date.now();
    for (const [index, row] of args.rows.entries()) {
      await ctx.db.insert("deckRankings", {
        ...row,
        windowDays: args.windowDays,
        mode: args.mode,
        rank: index + 1,
        computedAt
      });
    }
    return { written: args.rows.length };
  }
});

// --- Retention ------------------------------------------------------------

/**
 * Retention runs as separate transactions per phase. A Convex transaction may
 * read 16 MiB; one transaction that swept every table failed on the cached
 * API payloads (~80 KB each) and rolled back every other table's deletes with
 * it, so nothing was ever pruned. Phases group tables by row size, and each
 * read is sized so a phase stays far below the limit.
 */
export const PRUNE_PHASES = ["ledger", "aggregates", "payloads", "housekeeping"] as const;
export type PrunePhase = (typeof PRUNE_PHASES)[number];

const prunePhase = v.union(
  v.literal("ledger"),
  v.literal("aggregates"),
  v.literal("payloads"),
  v.literal("housekeeping")
);

/**
 * Deletes one batch for one phase and reports whether more remains, so the
 * caller can keep going instead of blowing the transaction limit.
 */
export const pruneBatch = internalMutation({
  args: { phase: prunePhase },
  returns: v.object({ deleted: v.number(), more: v.boolean() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let deleted = 0;
    let more = false;
    const remove = async (rows: Array<{ _id: Id<TableNames> }>, limit: number) => {
      for (const row of rows) await ctx.db.delete(row._id);
      deleted += rows.length;
      if (rows.length === limit) more = true;
    };
    const dayCutoff = dayKey(now - RETENTION_DAYS * 86_400_000);
    const matchupCutoff = dayKey(now - MATCHUP_RETENTION_DAYS * 86_400_000);

    if (args.phase === "ledger") {
      const seenCutoff = now - SEEN_BATTLE_RETENTION_MS;
      await remove(
        await ctx.db
          .query("clashSeenBattles")
          .withIndex("by_battle_time", (q) => q.lt("battleTime", seenCutoff))
          .take(1_000),
        1_000
      );
      await remove(
        await ctx.db
          .query("clashPlayerBattles")
          .withIndex("by_retention_at", (q) => q.lt("retentionAt", now + PLAYER_ACTIVITY_EARLY_PRUNE_MS))
          .take(1_000),
        1_000
      );
      const before = deleted;
      await remove(
        await ctx.db
          .query("clashPlayerDirectory")
          .withIndex("by_updated_at", (q) => q.lt("updatedAt", now - PLAYER_DIRECTORY_RETENTION_MS))
          .take(1_000),
        1_000
      );
      await bump(ctx, "directoryPlayers", before - deleted);
    }

    if (args.phase === "aggregates") {
      await remove(
        await ctx.db.query("deckStats").withIndex("by_day", (q) => q.lt("day", dayCutoff)).take(500),
        500
      );
      await remove(
        await ctx.db.query("matchupStats").withIndex("by_day_and_mode", (q) => q.lt("day", matchupCutoff)).take(1_000),
        1_000
      );
      await remove(
        await ctx.db.query("cardStats").withIndex("by_day", (q) => q.lt("day", dayCutoff)).take(500),
        500
      );
      await remove(
        await ctx.db.query("towerStats").withIndex("by_day", (q) => q.lt("day", dayCutoff)).take(500),
        500
      );
    }

    if (args.phase === "payloads") {
      // Cached API responses run to ~100 KB each; keep the batch tiny.
      await remove(
        await ctx.db.query("apiCache").withIndex("by_expires_at", (q) => q.lt("expiresAt", now)).take(8),
        8
      );
      // Card summaries carry two arrays of ~100 entries (~10 KB).
      await remove(
        await ctx.db.query("cardDaySummaries").withIndex("by_day", (q) => q.lt("day", dayCutoff)).take(64),
        64
      );
      await remove(
        await ctx.db.query("cardSummaryRuns").withIndex("by_day", (q) => q.lt("day", dayCutoff)).take(64),
        64
      );
    }

    if (args.phase === "housekeeping") {
      for (const windowDays of RANKING_WINDOWS) {
        for (const mode of ["ladder", "pathOfLegends", "challenge", "tournament", "clanWar"] as const) {
          const latest = await ctx.db
            .query("deckRankings")
            .withIndex("by_window_and_mode_and_computed_at", (q) =>
              q.eq("windowDays", windowDays).eq("mode", mode)
            )
            .order("desc")
            .first();
          if (!latest) continue;
          await remove(
            await ctx.db
              .query("deckRankings")
              .withIndex("by_window_and_mode_and_computed_at", (q) =>
                q.eq("windowDays", windowDays).eq("mode", mode).lt("computedAt", latest.computedAt)
              )
              .take(64),
            64
          );
        }
      }

      // The built-in by_creation_time index bounds the read to expired rows;
      // filtering after take(256) re-read the 256 oldest live rows every pass.
      const historyCutoff = now - PROFILE_HISTORY_RETENTION_MS;
      await remove(
        await ctx.db
          .query("profileHistory")
          .withIndex("by_creation_time", (q) => q.lt("_creationTime", historyCutoff))
          .take(256),
        256
      );

      const logCutoff = now - 7 * 86_400_000;
      await remove(
        await ctx.db
          .query("clashApiFetchLogs")
          .withIndex("by_fetched_at", (q) => q.lt("fetchedAt", logCutoff))
          .take(1_000),
        1_000
      );
      await remove(
        await ctx.db
          .query("clashPipelineRuns")
          .withIndex("by_started_at", (q) => q.lt("startedAt", logCutoff))
          .take(500),
        500
      );

      const budgetCutoff = dayKey(now - 2 * 86_400_000);
      await remove(
        await ctx.db.query("clashCrawlerBudgets").withIndex("by_day", (q) => q.lt("day", budgetCutoff)).take(32),
        32
      );
    }

    return { deleted, more };
  }
});

// --- Run log --------------------------------------------------------------

export const startRun = internalMutation({
  args: { job: v.string() },
  handler: async (ctx, args) =>
    ctx.db.insert("clashPipelineRuns", { job: args.job, startedAt: Date.now(), ok: false })
});

export const finishRun = internalMutation({
  args: {
    id: v.id("clashPipelineRuns"),
    ok: v.boolean(),
    note: v.optional(v.string()),
    counters: v.optional(v.record(v.string(), v.number()))
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      ok: args.ok,
      note: args.note,
      counters: args.counters,
      finishedAt: Date.now()
    });
  }
});

// --- Public read API ------------------------------------------------------

/**
 * Convex has no count operator, so counts come from a bounded read. `capped`
 * tells the UI to render "200+" rather than pretending the number is exact.
 */
function probe(rows: unknown[], cap: number) {
  return { count: rows.length, capped: rows.length >= cap };
}

export const pipelineStatus = query({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const counters = await ctx.db.query("clashPipelineCounters").take(20);
    const now = args.now;

    const dueRows = await ctx.db
      .query("clashCrawlTargets")
      .withIndex("by_due", (q) => q.eq("disabled", false).lte("nextDueAt", now))
      .take(200);

    const recentLogs = await ctx.db
      .query("clashApiFetchLogs")
      .withIndex("by_fetched_at", (q) => q.gte("fetchedAt", now - 60 * 60 * 1000))
      .take(500);

    const today = dayKey(now);
    const decksToday = await ctx.db
      .query("deckStats")
      .withIndex("by_day", (q) => q.eq("day", today))
      .take(500);

    const lastRuns = await ctx.db.query("clashPipelineRuns").withIndex("by_started_at").order("desc").take(10);
    const rankings = await ctx.db
      .query("deckRankings")
      .withIndex("by_window_and_mode_and_rank", (q) => q.eq("windowDays", 7))
      .first();

    return {
      now,
      counters: Object.fromEntries(counters.map((row) => [row.name, row.value])),
      due: probe(dueRows, 200),
      decksToday: probe(decksToday, 500),
      battlesToday: decksToday.reduce((total, row) => total + row.uses, 0),
      apiCalls: {
        lastHour: recentLogs.length,
        failures: recentLogs.filter((row) => !row.ok).length,
        capped: recentLogs.length >= 500
      },
      lastRuns,
      rankingsComputedAt: rankings?.computedAt ?? null
    };
  }
});

export const topDecks = query({
  args: { mode: metaMode, windowDays: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const windowDays = RANKING_WINDOWS.includes(args.windowDays as 1 | 7) ? args.windowDays! : 7;
    const rows = await ctx.db
      .query("deckRankings")
      .withIndex("by_window_and_mode_and_rank", (q) => q.eq("windowDays", windowDays).eq("mode", args.mode))
      .take(Math.min(args.limit ?? 20, 100));
    return { windowDays, decks: rows };
  }
});

const discoverySort = v.union(v.literal("rating"), v.literal("popularity"), v.literal("winRate"));
const discoveryDeck = v.object({
  deckHash: v.string(),
  rank: v.number(),
  cardIds: v.array(v.number()),
  evolutionIds: v.array(v.number()),
  uses: v.number(),
  wins: v.number(),
  winRate: v.number(),
  usageRate: v.number(),
  rating: v.number(),
  computedAt: v.number(),
  averageTrophies: v.union(v.number(), v.null()),
  trophySamples: v.number(),
  arenaIds: v.array(v.number()),
  arenaNames: v.array(v.string())
});

/** Wilson lower bound: conservative performance signal for uneven samples. */
function observedRating(wins: number, uses: number, usageRate: number, maxUsageRate: number) {
  if (!uses) return 0;
  const z = 1.96;
  const proportion = wins / uses;
  const denominator = 1 + (z * z) / uses;
  const centre = proportion + (z * z) / (2 * uses);
  const spread = z * Math.sqrt((proportion * (1 - proportion) + (z * z) / (4 * uses)) / uses);
  const lowerBound = (centre - spread) / denominator;
  const popularity = maxUsageRate ? Math.sqrt(usageRate / maxUsageRate) : 0;
  return Math.max(0, Math.min(1, lowerBound * 0.8 + popularity * 0.2));
}

/** Bounded search over the materialised top deck sample. */
export const discoverDecks = query({
  args: {
    mode: metaMode,
    windowDays: v.optional(v.number()),
    includeCardIds: v.optional(v.array(v.number())),
    excludeCardIds: v.optional(v.array(v.number())),
    minEvolutions: v.optional(v.number()),
    maxEvolutions: v.optional(v.number()),
    minTrophies: v.optional(v.number()),
    maxTrophies: v.optional(v.number()),
    arenaName: v.optional(v.string()),
    sort: v.optional(discoverySort),
    limit: v.optional(v.number())
  },
  returns: v.object({
    windowDays: v.number(),
    totalRanked: v.number(),
    matched: v.number(),
    computedAt: v.union(v.number(), v.null()),
    trophyCoverage: v.object({ decks: v.number(), samples: v.number() }),
    arenaCoverage: v.number(),
    trophyFilterApplied: v.boolean(),
    arenaFilterApplied: v.boolean(),
    decks: v.array(discoveryDeck)
  }),
  handler: async (ctx, args) => {
    const windowDays = RANKING_WINDOWS.includes(args.windowDays as 1 | 7) ? args.windowDays! : 7;
    const rows = await ctx.db
      .query("deckRankings")
      .withIndex("by_window_and_mode_and_rank", (q) => q.eq("windowDays", windowDays).eq("mode", args.mode))
      .take(100);
    const maxUsageRate = Math.max(0, ...rows.map((row) => row.usageRate));
    const trophyCoverage = {
      decks: rows.filter((row) => (row.trophySamples ?? 0) > 0).length,
      samples: rows.reduce((total, row) => total + (row.trophySamples ?? 0), 0)
    };
    const arenaCoverage = rows.filter((row) => (row.arenaNames?.length ?? 0) > 0).length;
    const wantsTrophies = args.minTrophies !== undefined || args.maxTrophies !== undefined;
    const normalizedArena = args.arenaName?.trim().toLowerCase() ?? "";
    const trophyFilterApplied = wantsTrophies && trophyCoverage.decks > 0;
    const arenaFilterApplied = Boolean(normalizedArena) && arenaCoverage > 0;
    const include = new Set(args.includeCardIds ?? []);
    const exclude = new Set(args.excludeCardIds ?? []);

    const decks = rows
      .map((row) => ({
        deckHash: row.deckHash,
        rank: row.rank,
        cardIds: row.cardIds,
        evolutionIds: row.evolutionIds,
        uses: row.uses,
        wins: row.wins,
        winRate: row.winRate,
        usageRate: row.usageRate,
        rating: observedRating(row.wins, row.uses, row.usageRate, maxUsageRate),
        computedAt: row.computedAt,
        averageTrophies: row.averageTrophies ?? null,
        trophySamples: row.trophySamples ?? 0,
        arenaIds: row.arenaIds ?? [],
        arenaNames: row.arenaNames ?? []
      }))
      .filter((row) => [...include].every((cardId) => row.cardIds.includes(cardId)))
      .filter((row) => [...exclude].every((cardId) => !row.cardIds.includes(cardId)))
      .filter((row) => row.evolutionIds.length >= Math.max(0, args.minEvolutions ?? 0))
      .filter((row) => row.evolutionIds.length <= Math.max(0, args.maxEvolutions ?? 8))
      .filter((row) => !trophyFilterApplied || (
        row.averageTrophies !== null &&
        row.averageTrophies >= (args.minTrophies ?? 0) &&
        row.averageTrophies <= (args.maxTrophies ?? Number.MAX_SAFE_INTEGER)
      ))
      .filter((row) => !arenaFilterApplied || row.arenaNames.some((name) => name.toLowerCase().includes(normalizedArena)));

    const sort = args.sort ?? "rating";
    decks.sort((left, right) => {
      if (sort === "popularity") return right.uses - left.uses || right.rating - left.rating;
      if (sort === "winRate") return right.winRate - left.winRate || right.uses - left.uses;
      return right.rating - left.rating || right.uses - left.uses;
    });

    return {
      windowDays,
      totalRanked: rows.length,
      matched: decks.length,
      computedAt: rows[0]?.computedAt ?? null,
      trophyCoverage,
      arenaCoverage,
      trophyFilterApplied,
      arenaFilterApplied,
      decks: decks.slice(0, Math.min(Math.max(args.limit ?? 100, 1), 100))
    };
  }
});

/**
 * Returns the strongest and weakest opponent decks for one deck over the
 * fixed seven-day matchup window. Pair rows are already ordered by the deck
 * being inspected, so each day is a bounded indexed read.
 */
export const deckMatchups = query({
  args: { deckHash: v.string() },
  returns: v.object({
    windowDays: v.number(),
    minUses: v.number(),
    best: v.array(matchupResult),
    worst: v.array(matchupResult)
  }),
  handler: async (ctx, args) => {
    const totals = new Map<
      string,
      { oppDeckHash: string; cardIds: number[]; uses: number; wins: number }
    >();

    for (const day of dayKeysBack(7)) {
      const rows = await ctx.db
        .query("matchupStats")
        .withIndex("by_day_and_deck_hash", (q) => q.eq("day", day).eq("deckHash", args.deckHash))
        .take(1000);

      for (const row of rows) {
        const entry = totals.get(row.oppDeckHash) ?? {
          oppDeckHash: row.oppDeckHash,
          cardIds: row.oppCardIds,
          uses: 0,
          wins: 0
        };
        entry.uses += row.uses;
        entry.wins += row.wins;
        totals.set(row.oppDeckHash, entry);
      }
    }

    const eligible = [...totals.values()]
      .filter((entry) => entry.uses >= MIN_MATCHUP_USES)
      .map((entry) => ({
        ...entry,
        winRate: entry.wins / entry.uses
      }));
    const byWinRate = (left: (typeof eligible)[number], right: (typeof eligible)[number]) =>
      right.winRate - left.winRate || right.uses - left.uses;

    return {
      windowDays: 7,
      minUses: MIN_MATCHUP_USES,
      best: [...eligible].sort(byWinRate).slice(0, 3),
      worst: [...eligible].sort((left, right) => byWinRate(right, left)).slice(0, 3)
    };
  }
});

export const topCards = query({
  args: { mode: metaMode, windowDays: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const windowDays = Math.min(Math.max(args.windowDays ?? 7, 1), RETENTION_DAYS);
    const totals = new Map<number, { cardId: number; uses: number; wins: number }>();
    let battles = 0;

    for (const day of dayKeysBack(windowDays)) {
      const rows = await ctx.db
        .query("cardStats")
        .withIndex("by_day_and_mode_and_card", (q) => q.eq("day", day).eq("mode", args.mode))
        .take(400);
      for (const row of rows) {
        const entry = totals.get(row.cardId) ?? { cardId: row.cardId, uses: 0, wins: 0 };
        entry.uses += row.uses;
        entry.wins += row.wins;
        totals.set(row.cardId, entry);
      }
      battles += rows.reduce((total, row) => total + row.uses, 0);
    }

    // Every deck holds eight cards, so total card uses over eight is the number
    // of decks observed — the denominator for usage rate.
    const decksObserved = battles / 8;
    const cards = [...totals.values()]
      .map((entry) => ({
        ...entry,
        winRate: entry.uses ? entry.wins / entry.uses : 0,
        usageRate: decksObserved ? entry.uses / decksObserved : 0
      }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, Math.min(args.limit ?? 40, 200));

    return { windowDays, decksObserved, cards };
  }
});

/**
 * Same shape and windowing as `topCards`, but for the Tower Troop a side
 * brought rather than one of the eight deck cards. This table only started
 * filling in once the fold above shipped, so `decksObserved` here can be far
 * smaller than the card table's for the same window — that is the honest
 * sample size, not a bug.
 */
export const topTowerTroops = query({
  args: { mode: metaMode, windowDays: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const windowDays = Math.min(Math.max(args.windowDays ?? 7, 1), RETENTION_DAYS);
    const totals = new Map<number, { towerCardId: number; uses: number; wins: number }>();
    let decksObserved = 0;

    for (const day of dayKeysBack(windowDays)) {
      const rows = await ctx.db
        .query("towerStats")
        .withIndex("by_day_and_mode_and_tower", (q) => q.eq("day", day).eq("mode", args.mode))
        .take(400);
      for (const row of rows) {
        const entry = totals.get(row.towerCardId) ?? { towerCardId: row.towerCardId, uses: 0, wins: 0 };
        entry.uses += row.uses;
        entry.wins += row.wins;
        totals.set(row.towerCardId, entry);
      }
      // A deck names exactly one Tower Troop, not eight cards, so summed uses
      // already are the deck count — no /8 like topCards' decksObserved.
      decksObserved += rows.reduce((total, row) => total + row.uses, 0);
    }

    const towerTroops = [...totals.values()]
      // Same five-use floor the deck ranking uses. There are only a handful of
      // Tower Troops, so this clears within minutes of the first crawl — but
      // without it the table's first render would publish a 100% win rate off
      // a single battle, which is the one thing this page will not do.
      .filter((entry) => entry.uses >= MIN_TOWER_USES)
      .map((entry) => ({
        ...entry,
        winRate: entry.uses ? entry.wins / entry.uses : 0,
        usageRate: decksObserved ? entry.uses / decksObserved : 0
      }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, Math.min(args.limit ?? 40, 200));

    return { windowDays, decksObserved, towerTroops };
  }
});

/**
 * Stats for one specific deck, by hash. `by_day_and_mode_and_deck` makes this a
 * single point read per day, so the deck builder can price an arbitrary
 * eight-card selection rather than only the decks that made the top-100 board.
 */
export const deckMeta = query({
  args: { deckHash: v.string(), mode: metaMode, windowDays: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const windowDays = Math.min(Math.max(args.windowDays ?? 7, 1), RETENTION_DAYS);
    let uses = 0;
    let wins = 0;
    let crowns = 0;

    for (const day of dayKeysBack(windowDays)) {
      const row = await ctx.db
        .query("deckStats")
        .withIndex("by_day_and_mode_and_deck", (q) =>
          q.eq("day", day).eq("mode", args.mode).eq("deckHash", args.deckHash)
        )
        .unique();
      if (!row) continue;
      uses += row.uses;
      wins += row.wins;
      crowns += row.crowns;
    }

    return {
      windowDays,
      uses,
      wins,
      winRate: uses ? wins / uses : 0,
      crownsPerGame: uses ? crowns / uses : 0
    };
  }
});

/** Lets the beta page queue a specific player without redeploying. */
export const seedTag = mutation({
  args: { tag: v.string(), key: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const expected = process.env.BETA_ADMIN_KEY;
    // Constant-time comparison so the admin key is not leakable via timing.
    const matches = expected !== undefined && expected.length === args.key.length &&
      [...expected].every((character, index) => character === args.key[index]);
    if (!matches) return { ok: false as const, message: "Invalid admin key." };

    const tag = args.tag.trim().toUpperCase().replace(/^#/, "");
    if (!/^[0289PYLQGRJCUV]{3,15}$/.test(tag)) return { ok: false as const, message: "That is not a valid player tag." };

    const existing = await ctx.db
      .query("clashCrawlTargets")
      .withIndex("by_tag", (q) => q.eq("tag", tag))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { nextDueAt: Date.now(), disabled: false, consecutiveFailures: 0 });
      return { ok: true as const, message: `#${tag} moved to the front of the queue.` };
    }

    await ctx.db.insert("clashCrawlTargets", {
      tag,
      source: "manual",
      priority: 0,
      nextDueAt: Date.now(),
      consecutiveFailures: 0,
      disabled: false
    });
    await bump(ctx, "clashCrawlTargets", 1);
    return { ok: true as const, message: `#${tag} queued.` };
  }
});

export type PipelineRun = Doc<"clashPipelineRuns">;
