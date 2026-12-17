import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { createBufferedClashUpstream, GLOBAL_LOCATION_ID } from "./clashFetch";
import { battleObservations, dayKey, META_MODES, playerBattleObservation, type DeckObservation, type MetaMode, type PlayerBattleObservation } from "./lib/battles";
import { BACKGROUND_CRON_ENV, ROLLUP_ALL_WINDOWS, backgroundCronEnabled } from "../cronPolicy";
import { planCardSummaryPairs, refreshMsFromEnv } from "./summaryPolicy";
import { MAX_RANKING_SIZE, PRUNE_PHASES, type PrunePhase } from "./meta";

declare const process: { env: Record<string, string | undefined> };

/**
 * Fetching half of the battle-log pipeline. The official API exposes battles
 * only per player, so deck statistics are built by polling a rotating set of
 * player tags and folding what comes back into daily aggregates.
 *
 * Runs in the default Convex runtime — `fetch` is available there and none of
 * this needs Node built-ins.
 */

/** How long a claimed target stays off the queue while its fetch is in flight. */
const LEASE_MS = 5 * 60 * 1000;
/** Battle logs hold 25 battles, so polling faster than this mostly re-reads old rows. */
const REVISIT_SECONDS = 60 * 60;
/** Max decks per (day, mode) read for multi-day rollups via by_day_and_mode_and_uses. */
const WINDOW_DECKS_PER_MODE_DAY = 250;
const WINDOW_MIN_DAILY_USES = 2;
/** Retention transactions and wall-clock one prune tick may spend on a backlog. */
const PRUNE_MAX_CALLS = 300;
const PRUNE_MAX_RUN_MS = 5 * 60 * 1000;
/** Rolling 7-day span card summaries cover; matches cardDetail's max window. */
const CARD_SUMMARY_DAYS = 7;

function envNumber(name: string, fallback: number) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function envEnabled(name: string, fallback = true): boolean {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return !["0", "false", "off", "no"].includes(value.trim().toLowerCase());
}

async function reserveBudget(
  ctx: ActionCtx,
  job: "discover" | "crawl",
  requested: number,
  dailyLimit: number,
) {
  return ctx.runMutation(internal.clash.meta.reserveRequestBudget, {
    job,
    requested,
    dailyLimit,
  });
}

type RunResult = { note?: string; counters?: Record<string, number> };
const runResult = v.object({
  note: v.optional(v.string()),
  counters: v.optional(v.record(v.string(), v.number()))
});

type Sighting = { tag: string; name: string; clanTag?: string; clanName?: string; trophies?: number };

/**
 * Feeds the name → tag directory with whatever this job happened to see.
 *
 * Chunked because a single discovery pass can surface a thousand players and a
 * mutation is one transaction. Failures are swallowed: the directory is a
 * convenience built on the side of the pipeline, and it must never be the
 * reason a crawl or discovery run is recorded as failed.
 */
async function recordSightings(ctx: ActionCtx, sightings: Sighting[]) {
  const named = sightings.filter((item) => item.tag && item.name);
  for (let index = 0; index < named.length; index += 250) {
    try {
      await ctx.runMutation(internal.clash.players.record, { players: named.slice(index, index + 250) });
    } catch {
      return;
    }
  }
}

/** Wraps a job so every execution shows up on the beta page, success or not. */
async function run(ctx: ActionCtx, job: string, body: () => Promise<RunResult>): Promise<RunResult> {
  const id = await ctx.runMutation(internal.clash.meta.startRun, { job });
  try {
    const result = await body();
    await ctx.runMutation(internal.clash.meta.finishRun, {
      id,
      ok: true,
      note: result.note,
      counters: result.counters
    });
    return result;
  } catch (error) {
    await ctx.runMutation(internal.clash.meta.finishRun, {
      id,
      ok: false,
      note: error instanceof Error ? error.message : "Unknown failure"
    });
    throw error;
  }
}

/**
 * Heavy crons skip entirely on deployments that opt out, so dev pushes stop
 * paying for pipeline work production already does. Runs before run() so a
 * disabled tick writes nothing at all, not even a run log row.
 */
function cronDisabled(): RunResult | null {
  if (backgroundCronEnabled(process.env)) return null;
  return {
    note: `Disabled by ${BACKGROUND_CRON_ENV}.`,
    counters: { disabled: 1 },
  };
}

/** Materialises the freshest stale card-summary pairs, bounded per tick. */
async function materializeCardSummaries(ctx: ActionCtx) {
  const pairs = await ctx.runQuery(internal.clash.summaries.cardSummaryPairs, {
    days: CARD_SUMMARY_DAYS,
    modes: [...META_MODES],
    now: Date.now(),
  });
  const planned = planCardSummaryPairs(pairs, Date.now(), undefined, refreshMsFromEnv(process.env));
  let materialized = 0;
  for (const pair of planned) {
    const result = await ctx.runMutation(internal.clash.summaries.materializeCardDay, {
      mode: pair.mode,
      day: pair.day,
      now: Date.now(),
    });
    if (!result.skipped) materialized += 1;
  }
  return { pairs: planned.length, materialized };
}

// --- Discovery ------------------------------------------------------------

/**
 * Refills the crawl queue.
 *
 * Supercell retired the trophy-road player leaderboard — every
 * `/locations/{id}/rankings/players` variant now answers 404 or an empty list —
 * so the event boards behind `/leaderboards` are the only live player ranking.
 * They are a few hundred players deep and skew to the very top, so the rosters
 * of the top clans fill out the rest of the queue. Clan rankings still work,
 * and a clan roster is the largest batch of active tags the API will hand over
 * in one request.
 *
 * Rank becomes crawl priority, so the most relevant players are polled first.
 */
export const discover = internalAction({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const disabled = cronDisabled();
    if (disabled) return disabled;
    const { upstream, flush } = createBufferedClashUpstream(ctx);
    const limit = Math.min(args.limit ?? envNumber("CLASH_DISCOVER_LIMIT", 200), 1000);
    const configuredClanCount = Math.min(envNumber("CLASH_CLAN_SEED", 20), 100);

    try {
      return await run(ctx, "discover", async (): Promise<RunResult> => {
      if (!envEnabled("CLASH_CRAWLER_ENABLED")) {
        return { note: "Crawler disabled by CLASH_CRAWLER_ENABLED.", counters: { disabled: 1 } };
      }
      const perRunLimit = Math.min(envNumber("CLASH_DISCOVER_REQUEST_BUDGET_PER_RUN", 12), 100);
      const budget = await reserveBudget(
        ctx,
        "discover",
        Math.min(perRunLimit, 3 + configuredClanCount),
        envNumber("CLASH_DISCOVER_DAILY_REQUEST_BUDGET", 60),
      );
      if (budget.granted === 0) {
        return {
          note: `Daily discovery budget exhausted (${budget.used}/${budget.limit}).`,
          counters: { budgetDenied: 1 },
        };
      }

      const targets: Array<{ tag: string; source: "leaderboard" | "clan"; priority: number }> = [];
      const sightings: Sighting[] = [];
      let requests = 0;

      const boards = await upstream.leaderboards();
      requests += 1;
      // Many boards come back with a null name, and ids climb with each new
      // instance of an event, so the highest named id is the live one.
      const activeBoard = boards.ok
        ? (boards.data.items ?? []).filter((board) => board.name).sort((a, b) => b.id - a.id)[0]
        : undefined;

      if (activeBoard && requests < budget.granted) {
        const top = await upstream.leaderboard(activeBoard.id, limit);
        requests += 1;
        if (top.ok) {
          const observedAt = Date.now();
          await ctx.runMutation(internal.clash.history.recordLeaderboardSnapshot, {
            board: {
              key: `event:${activeBoard.id}`,
              kind: "event",
              name: activeBoard.name ?? `Leaderboard #${activeBoard.id}`,
              boardId: activeBoard.id
            },
            entries: (top.data.items ?? []).slice(0, 200).map((player, index) => ({
              rank: player.rank ?? index + 1,
              tag: player.tag.replace(/^#/, "").toUpperCase(),
              name: player.name,
              ...(player.score !== undefined && player.score !== 2147483647 ? { score: player.score } : {}),
              ...(player.trophies !== undefined ? { trophies: player.trophies } : {}),
              ...(player.clan?.tag ? { clanTag: player.clan.tag.replace(/^#/, "") } : {}),
              ...(player.clan?.name ? { clanName: player.clan.name } : {})
            })),
            observedAt
          });
          for (const [index, player] of (top.data.items ?? []).entries()) {
            if (!player.tag) continue;
            const tag = player.tag.replace(/^#/, "");
            targets.push({ tag, source: "leaderboard", priority: index });
            if (player.name) {
              sightings.push({
                tag,
                name: player.name,
                clanTag: player.clan?.tag,
                clanName: player.clan?.name,
                // Event scores are not trophies, so only persist the actual trophy field.
                trophies: player.trophies
              });
            }
          }
        }
      }

      // Clan rosters start after the Path of Legends board in priority order,
      // so the leaderboard players keep the front of the queue.
      const clans = requests < budget.granted
        ? await upstream.rankings("clans", GLOBAL_LOCATION_ID, configuredClanCount)
        : null;
      if (clans) requests += 1;

      if (clans?.ok) {
        let priority = limit;
        for (const clan of clans.data.items ?? []) {
          if (requests >= budget.granted) break;
          if (!clan.tag) continue;
          const roster = await upstream.clan(clan.tag);
          requests += 1;
          if (!roster.ok) continue;
          for (const member of roster.data.memberList ?? []) {
            if (!member.tag) continue;
            const tag = member.tag.replace(/^#/, "");
            targets.push({ tag, source: "clan", priority: priority++ });
            if (member.name) {
              sightings.push({
                tag,
                name: member.name,
                clanTag: roster.data.tag?.replace(/^#/, ""),
                clanName: roster.data.name,
                trophies: member.trophies
              });
            }
          }
        }
      }

      await recordSightings(ctx, sightings);

      if (!targets.length) {
        return {
          note: boards.ok ? "Leaderboards returned no players." : boards.message,
          counters: { discovered: 0, requests, reserved: budget.granted }
        };
      }

      const { added, seen } = await ctx.runMutation(internal.clash.meta.upsertTargets, { targets });
      return {
        note: `${added} new of ${seen} seen using ${requests}/${budget.granted} reserved requests`,
        counters: { discovered: seen, added, requests, reserved: budget.granted },
      };
    });
    } finally {
      await flush();
    }
  }
});

// --- Crawl ----------------------------------------------------------------

const CLASH_CRAWL_CONCURRENCY = 4;

async function mapWithConcurrency<Item, Result>(
  items: readonly Item[],
  concurrency: number,
  fn: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

export const crawl = internalAction({
  args: { batch: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const disabled = cronDisabled();
    if (disabled) return disabled;
    const { upstream, flush } = createBufferedClashUpstream(ctx);
    const batch = Math.min(args.batch ?? envNumber("CLASH_CRAWL_BATCH", 6), 50);

    try {
      return await run(ctx, "crawl", async (): Promise<RunResult> => {
        if (!envEnabled("CLASH_CRAWLER_ENABLED")) {
          return { note: "Crawler disabled by CLASH_CRAWLER_ENABLED.", counters: { disabled: 1 } };
        }
        const perRunLimit = Math.min(batch, envNumber("CLASH_CRAWL_REQUEST_BUDGET_PER_RUN", 6));
        const tick: {
          granted: number;
          used: number;
          limit: number;
          targets: Array<{ id: Id<"clashCrawlTargets">; tag: string; lastBattleTime?: number }>;
        } = await ctx.runMutation(internal.clash.meta.beginCrawlTick, {
          limit: perRunLimit,
          leaseMs: LEASE_MS,
          dailyLimit: envNumber("CLASH_CRAWL_DAILY_REQUEST_BUDGET", 1_000),
        });
        if (tick.granted === 0 && tick.used >= tick.limit) {
          return {
            note: `Daily crawl budget exhausted (${tick.used}/${tick.limit}).`,
            counters: { budgetDenied: 1 },
          };
        }
        if (!tick.targets.length) return { note: "No targets due.", counters: { fetched: 0, battles: 0 } };

        const sightings: Sighting[] = [];
        const fetched = await mapWithConcurrency(
          tick.targets,
          CLASH_CRAWL_CONCURRENCY,
          async (target) => {
            const response = await upstream.battleLog(target.tag);
            if (!response.ok) {
              return { target, failed: true as const };
            }

            const collected: DeckObservation[] = [];
            const playerActivity: PlayerBattleObservation[] = [];
            const localSightings: Sighting[] = [];
            let targetSnapshot: {
              player: {
                tag: string;
                name: string;
                trophies?: number;
                clanTag?: string;
                clanName?: string;
                currentDeck?: Array<{ id: number; level?: number; evolutionLevel?: number }>;
              };
              observedAt: number;
            } | undefined;

            for (const battle of response.data ?? []) {
              const parsed = battleObservations(battle);
              if (parsed.length && target.lastBattleTime && parsed[0].battleTime <= target.lastBattleTime) {
                continue;
              }
              const activity = playerBattleObservation(battle, target.tag);
              for (const participant of [...(battle.team ?? []), ...(battle.opponent ?? [])]) {
                if (!participant.tag || !participant.name) continue;
                const participantTag = participant.tag.replace(/^#/, "").toUpperCase();
                localSightings.push({
                  tag: participantTag,
                  name: participant.name,
                  clanTag: participant.clan?.tag?.replace(/^#/, ""),
                  clanName: participant.clan?.name,
                  trophies: participant.startingTrophies
                });
                if (!targetSnapshot && participantTag === target.tag.toUpperCase() && parsed[0]?.battleTime) {
                  targetSnapshot = {
                    player: {
                      tag: participantTag,
                      name: participant.name,
                      ...(participant.startingTrophies !== undefined ? { trophies: participant.startingTrophies } : {}),
                      ...(participant.clan?.tag ? { clanTag: participant.clan.tag.replace(/^#/, "") } : {}),
                      ...(participant.clan?.name ? { clanName: participant.clan.name } : {}),
                      ...(participant.cards?.length ? {
                        currentDeck: participant.cards.map((card) => ({
                          id: card.id,
                          ...(card.level !== undefined ? { level: card.level } : {}),
                          ...(card.evolutionLevel !== undefined ? { evolutionLevel: card.evolutionLevel } : {})
                        }))
                      } : {})
                    },
                    observedAt: parsed[0].battleTime
                  };
                }
              }
              collected.push(...parsed);
              if (activity && (!target.lastBattleTime || activity.battleTime > target.lastBattleTime)) {
                playerActivity.push(activity);
              }
            }

            return {
              target,
              failed: false as const,
              collected,
              playerActivity,
              localSightings,
              targetSnapshot: collected.length > 0 || !target.lastBattleTime ? targetSnapshot : undefined,
            };
          },
        );

        let failures = 0;
        const commitEntries: Array<{
          targetId: typeof tick.targets[number]["id"];
          failed: boolean;
          revisitSeconds: number;
          newestBattleTime?: number;
          observations: DeckObservation[];
        }> = [];
        const playerActivityBatches: Array<{ tag: string; battles: PlayerBattleObservation[] }> = [];

        for (const item of fetched) {
          if (item.failed) {
            failures += 1;
            commitEntries.push({
              targetId: item.target.id,
              failed: true,
              revisitSeconds: REVISIT_SECONDS,
              observations: [],
            });
            continue;
          }
          sightings.push(...item.localSightings);
          if (item.targetSnapshot) {
            await ctx.runMutation(internal.clash.history.recordPlayerSnapshot, {
              ...item.targetSnapshot,
              source: "battle_log"
            });
          }
          if (item.playerActivity.length > 0) {
            playerActivityBatches.push({ tag: item.target.tag, battles: item.playerActivity });
          }
          commitEntries.push({
            targetId: item.target.id,
            failed: false,
            revisitSeconds: REVISIT_SECONDS,
            ...(item.playerActivity.length
              ? { newestBattleTime: item.playerActivity.reduce((newest, battle) => Math.max(newest, battle.battleTime), 0) }
              : {}),
            observations: item.collected,
          });
        }

        const committed = await ctx.runMutation(internal.clash.meta.commitCrawlBatch, {
          entries: commitEntries,
          playerActivityBatches,
        });

        await recordSightings(ctx, sightings);

        return {
          note: `${tick.targets.length} tags, ${committed.battles} new battles${failures ? `, ${failures} failed` : ""}`,
          counters: {
            fetched: tick.targets.length,
            battles: committed.battles,
            observations: committed.observations,
            failures,
            named: sightings.length,
            reserved: tick.granted,
          }
        };
      });
    } finally {
      await flush();
    }
  }
});

// --- Rollup ---------------------------------------------------------------

type Aggregate = {
  deckHash: string;
  cardIds: number[];
  evolutionIds: number[];
  uses: number;
  wins: number;
  trophySum: number;
  trophySamples: number;
  arenaIds: Set<number>;
  arenaNames: Set<string>;
};

function foldDeckRow(decks: Map<string, Aggregate>, row: Doc<"deckStats">) {
  const entry = decks.get(row.deckHash) ?? {
    deckHash: row.deckHash,
    cardIds: row.cardIds,
    evolutionIds: row.evolutionIds,
    uses: 0,
    wins: 0,
    trophySum: 0,
    trophySamples: 0,
    arenaIds: new Set<number>(),
    arenaNames: new Set<string>()
  };
  entry.uses += row.uses;
  entry.wins += row.wins;
  entry.trophySum += row.trophySum ?? 0;
  entry.trophySamples += row.trophySamples ?? 0;
  for (const arenaId of row.arenaIds ?? []) entry.arenaIds.add(arenaId);
  for (const arenaName of row.arenaNames ?? []) entry.arenaNames.add(arenaName);
  decks.set(row.deckHash, entry);
}

/**
 * The 1-day board only publishes today's top `limit` decks with at least
 * `minUses` uses, so it reads exactly those through the uses index instead of
 * paging every deckStats row of the day (mostly decks seen once or twice)
 * every 30 minutes. The usage-rate denominator comes from cardStats.
 */
async function aggregateToday(ctx: ActionCtx, minUses: number, limit: number) {
  const byMode = new Map<MetaMode, Map<string, Aggregate>>();
  const totals = new Map<MetaMode, number>();
  const day = dayKey(Date.now());
  let rowsRead = 0;

  for (const mode of META_MODES) {
    // Annotated to break the TypeScript circularity between this action and
    // the query it calls.
    const result: { rows: Doc<"deckStats">[]; totalUses: number; docsRead: number } = await ctx.runQuery(
      internal.clash.meta.rankableDecksForDay,
      { day, mode, minUses, limit }
    );
    rowsRead += result.docsRead;
    const decks = new Map<string, Aggregate>();
    for (const row of result.rows) foldDeckRow(decks, row);
    byMode.set(mode, decks);
    totals.set(mode, result.totalUses);
  }

  return { byMode, totals, rowsRead, truncated: false };
}

/**
 * Multi-day deck ranking aggregation using the uses-descending index per
 * (day, mode) so we skip the long tail of 1-use decks instead of scanning
 * 60,000 rows through `deckStatsForDay`. Denominators come from `cardStats`.
 */
async function aggregateWindow(ctx: ActionCtx, days: number, limit: number) {
  const byMode = new Map<MetaMode, Map<string, Aggregate>>();
  const totals = new Map<MetaMode, number>();
  let rowsRead = 0;
  const perDayLimit = Math.min(Math.max(limit, WINDOW_DECKS_PER_MODE_DAY), MAX_RANKING_SIZE);

  for (let offset = 0; offset < days; offset += 1) {
    const day = dayKey(Date.now() - offset * 86_400_000);
    for (const mode of META_MODES) {
      const result: { rows: Doc<"deckStats">[]; totalUses: number; docsRead: number } = await ctx.runQuery(
        internal.clash.meta.rankableDecksForDay,
        { day, mode, minUses: WINDOW_MIN_DAILY_USES, limit: perDayLimit }
      );
      rowsRead += result.docsRead;
      const decks = byMode.get(mode) ?? new Map<string, Aggregate>();
      for (const row of result.rows) foldDeckRow(decks, row);
      byMode.set(mode, decks);
      totals.set(mode, (totals.get(mode) ?? 0) + result.totalUses);
    }
  }

  return { byMode, totals, rowsRead, truncated: false };
}

export const rollup = internalAction({
  args: { windows: v.optional(v.array(v.number())) },
  returns: runResult,
  handler: async (ctx, args) => {
    const disabled = cronDisabled();
    if (disabled) return disabled;
    // Integer and bounded: it sizes an index read and the rankings rewrite.
    const topN = Math.min(Math.max(Math.floor(envNumber("CLASH_RANKING_SIZE", 100)), 1), MAX_RANKING_SIZE);
    const minDeckUses = envNumber("CLASH_MIN_DECK_USES", 5);
    const requested = args.windows ?? [...ROLLUP_ALL_WINDOWS];
    const windows = [...new Set(requested)].filter((windowDays) =>
      (ROLLUP_ALL_WINDOWS as readonly number[]).includes(windowDays),
    );

    return run(ctx, "rollup", async (): Promise<RunResult> => {
      let folded = 0;
      let foldError: string | undefined;
      try {
        const foldResult = await ctx.runAction(internal.clash.foldNode.foldPending, {});
        folded = foldResult.battles;
      } catch (error) {
        // Pending battles stay in the ledger until the next run succeeds, but
        // surface the error in the run note so a stuck fold never goes unseen.
        foldError = error instanceof Error ? error.message : String(error);
      }

      let written = 0;
      let rowsRead = 0;
      const truncatedWindows: number[] = [];

      for (const windowDays of windows.length ? windows : [...ROLLUP_ALL_WINDOWS]) {
        const { byMode, totals, rowsRead: read, truncated } = windowDays === 1
          ? await aggregateToday(ctx, minDeckUses, topN)
          : await aggregateWindow(ctx, windowDays, topN);
        rowsRead += read;
        if (truncated) truncatedWindows.push(windowDays);

        for (const mode of META_MODES) {
          const decks = byMode.get(mode);
          const total = totals.get(mode) ?? 0;
          const rows = [...(decks?.values() ?? [])]
            // A deck seen once tells us nothing; requiring a floor keeps the
            // board from being dominated by noise on a young dataset.
            .filter((entry) => entry.uses >= minDeckUses)
            .sort((a, b) => b.uses - a.uses)
            .slice(0, topN)
            .map((entry) => ({
              deckHash: entry.deckHash,
              cardIds: entry.cardIds,
              evolutionIds: entry.evolutionIds,
              uses: entry.uses,
              wins: entry.wins,
              winRate: entry.uses ? entry.wins / entry.uses : 0,
              usageRate: total ? entry.uses / total : 0,
              ...(entry.trophySamples
                ? { averageTrophies: entry.trophySum / entry.trophySamples, trophySamples: entry.trophySamples }
                : {}),
              ...(entry.arenaIds.size ? { arenaIds: [...entry.arenaIds] } : {}),
              ...(entry.arenaNames.size ? { arenaNames: [...entry.arenaNames] } : {})
            }));

          const result = await ctx.runMutation(internal.clash.meta.writeDeckRankings, { windowDays, mode, rows });
          written += result.written;
        }
      }

      // Fresh rankings make fresh card summaries and meta report snapshots possible.
      let summaries = { pairs: 0, materialized: 0 };
      try {
        summaries = await materializeCardSummaries(ctx);
      } catch {
        // Summaries are a cache; a failed refresh must not fail the rollup.
      }

      try {
        for (const mode of ["ladder", "pathOfLegends"] as const) {
          for (const kind of ["cardReport", "deckReport", "towerReport"] as const) {
            await ctx.runMutation(internal.clash.fold.materializeMetaSnapshot, {
              kind,
              mode,
              windowDays: 7,
            });
          }
        }
      } catch {
        // Snapshots are optional accelerators over live queries.
      }

      const baseNote = `${written} ranking rows from ${rowsRead} daily aggregates (${folded} folded)`;
      const note = foldError ? `${baseNote}; fold error: ${foldError}` : baseNote;

      return {
        note,
        counters: {
          folded,
          written,
          rowsRead,
          truncated: truncatedWindows.length,
          summaryPairs: summaries.pairs,
          summaries: summaries.materialized,
          ...(foldError ? { foldFailed: 1 } : {}),
        },
      };
    });
  }
});

// --- Retention ------------------------------------------------------------

export const prune = internalAction({
  args: {},
  handler: async (ctx) => {
    const disabled = cronDisabled();
    if (disabled) return disabled;
    return run(ctx, "prune", async (): Promise<RunResult> => {
      let deleted = 0;
      let calls = 0;
      // Bounded by calls and wall-clock so a backlog cannot turn one cron tick
      // into an endless loop; the next tick picks up whatever is left. Each
      // phase and the history sweep keep running only while they report more.
      const deadline = Date.now() + PRUNE_MAX_RUN_MS;
      let pending: Array<PrunePhase | "history"> = [...PRUNE_PHASES, "history"];
      while (pending.length > 0 && calls < PRUNE_MAX_CALLS && Date.now() < deadline) {
        const next: Array<PrunePhase | "history"> = [];
        for (const phase of pending) {
          if (calls >= PRUNE_MAX_CALLS || Date.now() >= deadline) {
            next.push(phase);
            continue;
          }
          const result: { deleted: number; more: boolean } = phase === "history"
            ? await ctx.runMutation(internal.clash.history.pruneHistoryBatch, {})
            : await ctx.runMutation(internal.clash.meta.pruneBatch, { phase });
          calls += 1;
          deleted += result.deleted;
          if (result.more) next.push(phase);
        }
        pending = next;
      }
      if (pending.length > 0) {
        return {
          note: `${deleted} rows deleted; backlog remains in ${pending.join(", ")}`,
          counters: { deleted, calls, backlog: pending.length },
        };
      }
      return { note: `${deleted} rows deleted`, counters: { deleted, calls } };
    });
  }
});
