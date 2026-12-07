import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, type MutationCtx } from "../_generated/server";
import { optionalBattleText } from "./ingestPolicy";
import { SEEN_BATTLE_MAX_AGE_MS } from "./pipelinePolicy";
import { trophyBucketFromTrophies } from "./stats";
import { encodeFoldInput, type FoldPerson, type FoldTeam } from "./foldPolicy";
import {
  createBrawlUpstreamIntake,
  normalizeBrawlTag as normalizedTag,
} from "./upstreamIntake";

type BattlePlayer = {
  tag?: string;
  name?: string;
  brawler?: { id?: number; name?: string; power?: number; trophies?: number };
};

type BattleLogItem = {
  battleTime?: string;
  event?: { id?: number; mode?: string; map?: unknown };
  battle?: {
    mode?: string;
    type?: string;
    result?: string;
    rank?: number;
    trophyChange?: number;
    starPlayer?: { tag?: string; brawler?: { id?: number } };
    teams?: BattlePlayer[][];
    players?: BattlePlayer[];
  };
};

const upstreamIntake = createBrawlUpstreamIntake();

function participants(battle: BattleLogItem["battle"]): Array<BattlePlayer & { teamIndex: number }> {
  if (!battle) return [];
  if (Array.isArray(battle.teams)) {
    return battle.teams.flatMap((team, teamIndex) =>
      (team || []).map((player) => ({ ...player, teamIndex })),
    );
  }
  if (Array.isArray(battle.players)) {
    return battle.players.map((player) => ({ ...player, teamIndex: 0 }));
  }
  return [];
}

function battleTimestamp(value?: string): number | null {
  const match = String(value || "").match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return null;
  const timestamp = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}Z`);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function utcDayStart(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function personalResult(battle: BattleLogItem["battle"]): "victory" | "defeat" | "draw" | "unknown" {
  if (battle?.result === "victory" || battle?.result === "defeat" || battle?.result === "draw") return battle.result;
  if (battle?.rank === 1) return "victory";
  if (typeof battle?.rank === "number" && battle.rank > 1) return "defeat";
  return "unknown";
}

async function ingestBattleLogItemsCore(
  ctx: MutationCtx,
  now: number,
  items: BattleLogItem[],
  focusTag?: string,
): Promise<number> {
  let inserted = 0;
  const focus = normalizedTag(focusTag || null);

  for (const raw of items) {
    if (focus) {
      const focusPlayer = participants(raw.battle).find((person) => normalizedTag(person.tag || null) === focus);
      const timestamp = battleTimestamp(raw.battleTime);
      if (focusPlayer && timestamp !== null && raw.battleTime) {
        const playerTag = focus.slice(1);
        const mode = String(raw.event?.mode || raw.battle?.mode || "unknown");
        const dedupeKey = `${raw.battleTime}|${mode}|${focusPlayer.brawler?.id ?? 0}`;
        // The dedupe key starts with the battle time, so the history index
        // narrows the lookup to this player's battles in the same second.
        const sameSecond = await ctx.db
          .query("playerBattles")
          .withIndex("by_player_and_battle_time", (q) =>
            q.eq("playerTag", playerTag).eq("battleTimestamp", timestamp),
          )
          .take(16);
        const existingPlayerBattle = sameSecond.some((row) => row.dedupeKey === dedupeKey);
        if (!existingPlayerBattle) {
          const mapId = Number(raw.event?.id);
          const rank = Number(raw.battle?.rank);
          const trophyChange = Number(raw.battle?.trophyChange);
          const brawlerId = Number(focusPlayer.brawler?.id);
          const brawlerPower = Number(focusPlayer.brawler?.power);
          const brawlerTrophies = Number(focusPlayer.brawler?.trophies);
          await ctx.db.insert("playerBattles", {
            playerTag,
            dedupeKey,
            battleTime: raw.battleTime,
            battleTimestamp: timestamp,
            ingestedAt: Date.now(),
            mapId: Number.isFinite(mapId) && mapId > 0 ? mapId : undefined,
            mapName: optionalBattleText(raw.event?.map),
            mode,
            battleType: raw.battle?.type,
            result: personalResult(raw.battle),
            rank: Number.isFinite(rank) && rank > 0 ? rank : undefined,
            trophyChange: Number.isFinite(trophyChange) ? trophyChange : undefined,
            brawlerId: Number.isFinite(brawlerId) && brawlerId > 0 ? brawlerId : undefined,
            brawlerName: focusPlayer.brawler?.name,
            brawlerPower: Number.isFinite(brawlerPower) && brawlerPower > 0 ? brawlerPower : undefined,
            brawlerTrophies: Number.isFinite(brawlerTrophies) ? brawlerTrophies : undefined,
            starPlayer: normalizedTag(raw.battle?.starPlayer?.tag || null) === focus,
          });
        }
      }
    }

    const mapId = Number(raw.event?.id);
    if (!Number.isFinite(mapId) || mapId <= 0) continue;

    const people = participants(raw.battle);
    const tags = people
      .map((p) => normalizedTag(p.tag || null))
      .filter((tag): tag is string => Boolean(tag))
      .sort();
    const battleTime = String(raw.battleTime || "");
    if (!battleTime || tags.length === 0) continue;
    const observedAt = battleTimestamp(battleTime);
    // The dedupe ledger forgets battles after a week, so an older battle
    // (a dormant player's log on its first crawl) could be counted twice.
    // Leave it out of the meta aggregates; it is still in the focus
    // player's own history above.
    if (observedAt !== null && observedAt < now - SEEN_BATTLE_MAX_AGE_MS) continue;
    const trendDay = observedAt === null ? null : utcDayStart(observedAt);

    const dedupeKey = `${battleTime}|${tags.join(",")}`;
    const existing = await ctx.db
      .query("brawlSeenBattles")
      .withIndex("by_dedupe", (q) => q.eq("dedupeKey", dedupeKey))
      .unique();
    if (existing) continue;

    const brawlerIds = people
      .map((p) => Number(p.brawler?.id))
      .filter((id) => Number.isFinite(id) && id > 0);

    const focusPlayer = focus ? people.find((p) => normalizedTag(p.tag || null) === focus) : people[0];
    const focusTrophies = Number(focusPlayer?.brawler?.trophies || 0);
    const bucket = trophyBucketFromTrophies(focusTrophies);
    const starBrawlerId = Number(raw.battle?.starPlayer?.brawler?.id) || undefined;
    const result = raw.battle?.result;
    const mode = String(raw.event?.mode || raw.battle?.mode || "unknown");

    const focusTeamIndex = focusPlayer?.teamIndex ?? 0;
    const focusResult = result === "victory" || result === "defeat" ? result : null;
    const focusOutcome = result === "victory" ? true : result === "defeat" ? false : result === "draw" ? null : undefined;
    const rawTeams = Array.isArray(raw.battle?.teams) ? raw.battle.teams : undefined;

    const foldPeople: FoldPerson[] = [];
    for (const person of people) {
      const brawlerId = Number(person.brawler?.id);
      if (!Number.isFinite(brawlerId) || brawlerId <= 0) continue;
      let won: boolean | null = null;
      if (focusResult && rawTeams) {
        const focusWon = focusResult === "victory";
        won = person.teamIndex === focusTeamIndex ? focusWon : !focusWon;
      } else if (focusResult && focus && normalizedTag(person.tag || null) === focus) {
        won = focusResult === "victory";
      }
      foldPeople.push({
        brawlerId,
        bucket: trophyBucketFromTrophies(Number(person.brawler?.trophies || 0)),
        won,
        isStar: starBrawlerId === brawlerId,
      });
    }

    // Teams are derived twice because the lifetime team fold skips draws
    // while the matchup fold records them with neither side credited.
    const foldTeams = (kind: "stats" | "matchups"): FoldTeam[] | null => {
      if (!rawTeams || rawTeams.length < 2) return null;
      if (kind === "stats" && !focusResult) return null;
      if (kind === "matchups" && focusOutcome === undefined) return null;
      const teams: FoldTeam[] = [];
      for (const [teamIndex, team] of rawTeams.entries()) {
        const members: FoldPerson[] = [];
        for (const person of team || []) {
          const brawlerId = Number(person.brawler?.id);
          if (!Number.isFinite(brawlerId) || brawlerId <= 0) continue;
          members.push({
            brawlerId,
            bucket: trophyBucketFromTrophies(Number(person.brawler?.trophies || 0)),
            won: null,
            isStar: false,
          });
        }
        const ids = members.map((member) => member.brawlerId).sort((a, b) => a - b);
        const avgTrophies =
          (team || []).reduce((sum, p) => sum + Number(p.brawler?.trophies || 0), 0) /
          Math.max(1, team?.length || 1);
        if (kind === "stats") {
          if (ids.length < 2) continue;
          const focusWon = focusResult === "victory";
          teams.push({
            bucket: trophyBucketFromTrophies(avgTrophies),
            brawlerIds: ids,
            won: teamIndex === focusTeamIndex ? focusWon : !focusWon,
            people: members,
          });
        } else {
          const outcome: boolean | null =
            focusOutcome === undefined || focusOutcome === null ? null : focusOutcome;
          const won =
            outcome === null ? null : teamIndex === focusTeamIndex ? outcome : !outcome;
          teams.push({
            bucket: trophyBucketFromTrophies(avgTrophies),
            brawlerIds: ids,
            won,
            people: members,
          });
        }
      }
      return teams;
    };

    // The aggregate tables are not touched here. The ledger row carries the
    // battle's fold input and brawl/rollupNode:foldPending folds every pending
    // battle in one pass, writing each aggregate row once per run instead
    // of once per battle.
    await ctx.db.insert("brawlSeenBattles", {
      dedupeKey,
      mapId,
      mode,
      battleType: raw.battle?.type,
      result,
      trophyBucket: bucket,
      brawlerIds,
      starBrawlerId,
      battleTime,
      ingestedAt: now,
      fold: encodeFoldInput({
        mapId,
        trendDay,
        observedAt,
        people: foldPeople,
        statTeams: foldTeams("stats"),
        matchupTeams: foldTeams("matchups"),
      }),
    });
    inserted += 1;
  }

  return inserted;
}

export const ingestBattleLogItems = internalMutation({
  args: {
    items: v.array(v.any()),
    focusTag: v.optional(v.string()),
  },
  returns: v.object({ inserted: v.number() }),
  handler: async (ctx, args): Promise<{ inserted: number }> => {
    const inserted = await ingestBattleLogItemsCore(
      ctx,
      Date.now(),
      args.items as BattleLogItem[],
      args.focusTag,
    );
    return { inserted };
  },
});

export const ingestBattleLogBatch = internalMutation({
  args: {
    batches: v.array(
      v.object({
        focusTag: v.optional(v.string()),
        items: v.array(v.any()),
      }),
    ),
  },
  returns: v.object({ inserted: v.number(), counts: v.array(v.number()) }),
  handler: async (ctx, args): Promise<{ inserted: number; counts: number[] }> => {
    const now = Date.now();
    const counts: number[] = [];
    let inserted = 0;
    for (const batch of args.batches) {
      const count = await ingestBattleLogItemsCore(
        ctx,
        now,
        batch.items as BattleLogItem[],
        batch.focusTag,
      );
      counts.push(count);
      inserted += count;
    }
    return { inserted, counts };
  },
});

export const ingestFromPlayerTag = internalAction({
  args: { tag: v.string() },
  returns: v.object({ inserted: v.number() }),
  handler: async (ctx, args): Promise<{ inserted: number }> => {
    const tag = normalizedTag(args.tag);
    if (!tag) return { inserted: 0 };
    const result = await upstreamIntake.official.battleLog(tag);
    if (!result.ok) throw new Error(result.error.message);
    return await ctx.runMutation(internal.brawl.ingest.ingestBattleLogItems, {
      items: result.value.items,
      focusTag: tag,
    });
  },
});

export const seedFromRankings = internalAction({
  args: {},
  returns: v.object({ processed: v.number() }),
  handler: async (ctx): Promise<{ processed: number }> => {
    if (!upstreamIntake.official.isConfigured()) {
      console.log("Skipping meta seed: BRAWL_STARS_API_TOKEN not set");
      return { processed: 0 };
    }

    const cursor = await ctx.runQuery(internal.brawl.stats.getCursor, { key: "rankings-global-players" });
    const offset = cursor?.offset || 0;
    const batchSize = 5;

    const rankings = await upstreamIntake.official.rankings({
      country: "global",
      kind: "players",
      limit: 50,
    });
    if (!rankings.ok) throw new Error(rankings.error.message);
    const tags = rankings.value.tags;

    if (!tags.length) return { processed: 0 };

    const start = offset % tags.length;
    const slice = [...tags, ...tags].slice(start, start + batchSize);
    let processed = 0;

    for (const tag of slice) {
      try {
        await ctx.runAction(internal.brawl.ingest.ingestFromPlayerTag, { tag });
        processed += 1;
      } catch (error) {
        console.error("Failed to ingest battle log for", tag, error);
      }
    }

    await ctx.runMutation(internal.brawl.stats.setCursor, {
      key: "rankings-global-players",
      offset: (start + batchSize) % tags.length,
    });

    return { processed };
  },
});

export const ingestBattleLog = internalAction({
  args: {
    items: v.array(v.any()),
    focusTag: v.optional(v.string()),
  },
  returns: v.object({ inserted: v.number() }),
  handler: async (ctx, args): Promise<{ inserted: number }> => {
    return await ctx.runMutation(internal.brawl.ingest.ingestBattleLogItems, args);
  },
});
