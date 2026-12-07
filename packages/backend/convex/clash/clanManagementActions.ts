import { anyApi } from "convex/server";
import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "../_generated/server";
import { backgroundCronEnabled } from "../cronPolicy";
import {
  clashData,
  ClashUpstreamError,
  createBufferedClashUpstream,
  type ClashUpstream,
  type ClashUpstreamResponse,
} from "./clashFetch";
import { normalizeTag } from "./lib/tag";
import type {
  ApiClanMember,
  ApiCurrentRiverRace,
  ApiRiverRaceClan,
  ApiRiverRaceLog,
  ApiRiverRaceParticipant
} from "./lib/types";

const managementApi = anyApi.clash.clanManagement;
const metaApi = anyApi.clash.meta;
const MAX_HISTORY_WEEKS = 7;

declare const process: { env: Record<string, string | undefined> };

function envNumber(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

function envEnabled(name: string, fallback = true): boolean {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return !["0", "false", "off", "no"].includes(value.trim().toLowerCase());
}

type PrepareResult = { shouldObserve: boolean; lastObservedAt: number | null };
type ObserveResult = { observed: boolean; observedAt: number | null };

type ObservationMember = {
  tag: string;
  name: string;
  role: string;
  trophies: number;
  donations: number;
  donationsReceived: number;
  lastSeenAt?: number;
};

type WarWeek = {
  weekKey: string;
  seasonId?: number;
  sectionIndex?: number;
  completed: boolean;
  members: Array<{
    tag: string;
    name: string;
    fame: number;
    repairPoints: number;
    boatAttacks: number;
    decksUsed: number;
    decksUsedToday?: number;
  }>;
};

function optionalWarData<T>(response: ClashUpstreamResponse<T>): T | null {
  if (response.ok) return response.data;
  if (response.kind === "http" && response.status === 404) return null;
  throw new ClashUpstreamError(response);
}

function parseApiTimestamp(value?: string): number | undefined {
  if (!value) return undefined;
  const compact = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.(\d{3}))?Z$/);
  if (compact) {
    return Date.UTC(
      Number(compact[1]),
      Number(compact[2]) - 1,
      Number(compact[3]),
      Number(compact[4]),
      Number(compact[5]),
      Number(compact[6]),
      Number(compact[7] ?? 0)
    );
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function cleanMember(member: ApiClanMember): ObservationMember | null {
  if (!member.tag || !member.name) return null;
  return {
    tag: member.tag.replace(/^#/, "").toUpperCase(),
    name: member.name,
    role: member.role ?? "member",
    trophies: member.trophies ?? 0,
    donations: member.donations ?? 0,
    donationsReceived: member.donationsReceived ?? 0,
    lastSeenAt: parseApiTimestamp(member.lastSeen)
  };
}

function cleanParticipants(participants?: ApiRiverRaceParticipant[]): WarWeek["members"] {
  return (participants ?? []).flatMap((member) => {
    if (!member.tag || !member.name) return [];
    return [{
      tag: member.tag.replace(/^#/, "").toUpperCase(),
      name: member.name,
      fame: member.fame ?? 0,
      repairPoints: member.repairPoints ?? 0,
      boatAttacks: member.boatAttacks ?? 0,
      decksUsed: member.decksUsed ?? 0,
      decksUsedToday: member.decksUsedToday
    }];
  });
}

function currentWeekKey(observedAt: number): string {
  const date = new Date(observedAt);
  const utcDay = date.getUTCDay() || 7;
  const monday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - utcDay + 1);
  return `current:${monday}`;
}

function ownClan(clans: ApiRiverRaceClan[] | undefined, clanTag: string): ApiRiverRaceClan | undefined {
  return clans?.find((clan) => clan.tag?.replace(/^#/, "").toUpperCase() === clanTag);
}

function mapWarWeeks(
  clanTag: string,
  current: ApiCurrentRiverRace | null,
  log: ApiRiverRaceLog | null,
  observedAt: number
): WarWeek[] {
  const weeks: WarWeek[] = [];
  const currentClan = current?.clan?.tag?.replace(/^#/, "").toUpperCase() === clanTag
    ? current.clan
    : ownClan(current?.clans, clanTag);
  if (currentClan) {
    weeks.push({
      weekKey: currentWeekKey(observedAt),
      sectionIndex: current?.sectionIndex,
      completed: false,
      members: cleanParticipants(currentClan.participants)
    });
  }

  for (const entry of (log?.items ?? []).slice(0, MAX_HISTORY_WEEKS)) {
    const clan = ownClan(entry.standings?.map((standing) => standing.clan).filter((item): item is ApiRiverRaceClan => Boolean(item)), clanTag);
    if (!clan || entry.seasonId === undefined || entry.sectionIndex === undefined) continue;
    weeks.push({
      weekKey: `season:${entry.seasonId}:section:${entry.sectionIndex}`,
      seasonId: entry.seasonId,
      sectionIndex: entry.sectionIndex,
      completed: true,
      members: cleanParticipants(clan.participants)
    });
  }
  return weeks;
}

async function observeOne(
  ctx: ActionCtx,
  inputTag: string,
  options: { refreshWatch: boolean; upstream?: ClashUpstream },
): Promise<ObserveResult> {
  const owned = options.upstream ? null : createBufferedClashUpstream(ctx);
  const upstream = options.upstream ?? owned!.upstream;
  const tag = normalizeTag(inputTag);
  const requestedAt = Date.now();
  const prepared = await ctx.runMutation(managementApi.prepareObservation, {
    tag,
    requestedAt,
    refreshWatch: options.refreshWatch,
  }) as PrepareResult;
  if (!prepared.shouldObserve) return { observed: false, observedAt: prepared.lastObservedAt };

  try {
    const [clanResponse, currentResponse, logResponse] = await Promise.all([
      upstream.clan(tag),
      upstream.currentRiverRace(tag),
      upstream.riverRaceLog(tag),
    ]);
    const clan = clashData(clanResponse);
    const current = optionalWarData(currentResponse);
    const log = optionalWarData(logResponse);
    const observedAt = Date.now();
    const members = (clan.memberList ?? []).flatMap((member) => {
      const clean = cleanMember(member);
      return clean ? [clean] : [];
    });
    await ctx.runMutation(managementApi.recordObservation, {
      clan: {
        tag,
        name: clan.name,
        clanScore: clan.clanScore ?? 0,
        warTrophies: clan.clanWarTrophies ?? 0,
        donationsPerWeek: clan.donationsPerWeek ?? 0,
        members
      },
      warWeeks: mapWarWeeks(tag, current, log, observedAt),
      observedAt,
      refreshWatch: options.refreshWatch,
    });
    return { observed: true, observedAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Clan observation failed.";
    await ctx.runMutation(managementApi.recordObservationFailure, { tag, failedAt: Date.now(), message });
    throw error;
  } finally {
    await owned?.flush();
  }
}

export const observe = action({
  args: { tag: v.string() },
  returns: v.object({ observed: v.boolean(), observedAt: v.union(v.number(), v.null()) }),
  handler: async (ctx, args): Promise<ObserveResult> => observeOne(ctx, args.tag, { refreshWatch: true })
});

export const pollTrackedClans = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (!backgroundCronEnabled(process.env) || !envEnabled("CLASH_CRAWLER_ENABLED") || !envEnabled("CLASH_CLAN_WATCH_ENABLED")) {
      return null;
    }
    const due = await ctx.runQuery(managementApi.dueTrackedClans, { now: Date.now(), limit: 3 }) as Array<{ tag: string }>;
    if (!due.length) return null;
    const budget = await ctx.runMutation(metaApi.reserveRequestBudget, {
      job: "clanWatch",
      requested: due.length * 3,
      dailyLimit: envNumber("CLASH_CLAN_WATCH_DAILY_REQUEST_BUDGET", 36),
    }) as { granted: number };
    const buffered = createBufferedClashUpstream(ctx);
    try {
      for (const clan of due.slice(0, Math.floor(budget.granted / 3))) {
        try {
          await observeOne(ctx, clan.tag, { refreshWatch: false, upstream: buffered.upstream });
        } catch {
          // Failure state and a one-hour retry were recorded by observeOne.
        }
      }
    } finally {
      await buffered.flush();
    }
    return null;
  }
});

export const pruneHistory = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (!backgroundCronEnabled(process.env)) return null;
    for (let batch = 0; batch < 4; batch += 1) {
      const result = await ctx.runMutation(managementApi.pruneSnapshots, { now: Date.now() }) as { hasMore: boolean };
      if (!result.hasMore) break;
    }
    return null;
  }
});
