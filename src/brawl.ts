import type { Env } from "./env.ts";
import { cached, recordTrophies, rememberPlayers, type Cached } from "./store.ts";
import { apiTime, cleanName, normalizeTag } from "./tags.ts";
import { brawlCatalogApi, gameApi } from "./upstream.ts";

const GAME = "brawl-stars" as const;

type Named = { id: number; name: string };
type ApiBattlePlayer = { tag: string; name: string; brawler?: Named; brawlers?: Named[] };
export type ApiBrawlBattle = {
  battleTime: string;
  event?: { id?: number; mode?: string; modeId?: number; map?: string | null };
  battle: {
    mode?: string;
    type?: string;
    result?: string;
    rank?: number;
    trophyChange?: number;
    starPlayer?: { tag: string } | null;
    teams?: ApiBattlePlayer[][];
    players?: ApiBattlePlayer[];
  };
};
type ApiPlayer = {
  tag: string;
  name: string;
  icon?: { id: number };
  trophies: number;
  highestTrophies: number;
  expLevel: number;
  "3vs3Victories"?: number;
  soloVictories?: number;
  duoVictories?: number;
  rankedRankName?: string;
  rankedElo?: number;
  highestAllTimeRankedRankName?: string;
  club?: { tag?: string; name?: string };
  brawlers?: (Named & {
    power: number;
    trophies: number;
    highestTrophies: number;
    prestigeLevel?: number;
    gadgets?: Named[];
    starPowers?: Named[];
    gears?: Named[];
    hyperCharges?: Named[];
  })[];
};
type ApiRanked = { tag: string; name: string; rank: number; trophies: number; icon?: { id: number }; club?: { name?: string }; badgeId?: number; memberCount?: number };

export type OwnedBrawler = {
  id: number;
  name: string;
  power: number;
  trophies: number;
  highest: number;
  gadgets: number;
  starPowers: number;
  gears: number;
  hyper: boolean;
};
export type BrawlBattle = {
  time: number;
  mode: string;
  modeId?: number;
  map?: string;
  ranked: boolean;
  outcome: "win" | "loss" | "draw" | null;
  rank?: number;
  change?: number;
  brawler?: number;
  star: boolean;
  teams: { tag: string; name: string; brawler: number }[][];
};
export type BrawlPlayer = {
  tag: string;
  name: string;
  icon?: number;
  trophies: number;
  highest: number;
  wins3v3: number;
  winsShowdown: number;
  rankedName?: string;
  rankedElo?: number;
  rankedBest?: string;
  club?: { tag: string; name: string };
  brawlers: OwnedBrawler[];
  battles: BrawlBattle[];
};
export type BrawlClub = {
  tag: string;
  name: string;
  description: string;
  badge?: number;
  type: string;
  required: number;
  trophies: number;
  members: { tag: string; name: string; role: string; trophies: number; icon?: number }[];
};
export type Brawler = {
  id: number;
  name: string;
  rarity: string;
  color: string;
  role: string;
  description: string;
  gadgets: { id: number; name: string; description: string }[];
  starPowers: { id: number; name: string; description: string }[];
};
export type BrawlEvent = { id: number; mode: string; modeId?: number; map: string; start: number; end: number };
export type Ranked = { rank: number; tag: string; name: string; score: number; icon?: number; detail?: string };

/** The API shouts names ("EL PRIMO", "8-BIT"). */
export function brawlerName(name: string): string {
  return name.toLowerCase().replace(/(^|[\s\-.&])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** "brawlBall" -> "Brawl Ball", "knockout5V5" -> "Knockout 5v5". */
export function modeName(mode: string | undefined): string {
  if (!mode || mode === "unknown") return "Special event";
  const spaced = mode.replace(/(\d+)V(\d+)/i, " $1v$2").replace(/([a-z])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function mapBattle(entry: ApiBrawlBattle, tag: string): BrawlBattle {
  const { battle, event } = entry;
  const groups = battle.teams ?? battle.players?.map((player) => [player]) ?? [];
  const teams = groups.map((team) =>
    team.map((p) => ({ tag: p.tag.replace("#", ""), name: cleanName(p.name), brawler: p.brawler?.id ?? p.brawlers?.[0]?.id ?? 0 })),
  );
  // Showdown reports a finishing place instead of a result; the top half gains trophies.
  const outcome =
    battle.result === "victory" ? "win"
    : battle.result === "defeat" ? "loss"
    : battle.result === "draw" ? "draw"
    : battle.rank !== undefined && teams.length > 1 ? (battle.rank <= teams.length / 2 ? "win" : "loss")
    : null;
  return {
    time: apiTime(entry.battleTime),
    mode: modeName(event?.mode ?? battle.mode),
    modeId: event?.modeId,
    map: event?.map ?? undefined,
    ranked: battle.type === "soloRanked" || battle.type === "teamRanked",
    outcome,
    rank: battle.rank,
    change: battle.trophyChange,
    brawler: teams.flat().find((p) => p.tag === tag)?.brawler || undefined,
    star: battle.starPlayer?.tag === `#${tag}`,
    teams: teams.length === 2 ? teams : [],
  };
}

export function loadPlayer(env: Env, tag: string): Promise<Cached<BrawlPlayer>> {
  return cached(env, `bs:player:${tag}`, 300, async () => {
    const [player, log] = await Promise.all([
      gameApi<ApiPlayer>(env, GAME, `/players/%23${tag}`),
      gameApi<{ items?: ApiBrawlBattle[] }>(env, GAME, `/players/%23${tag}/battlelog`).catch(() => ({ items: [] })),
    ]);
    const clubTag = normalizeTag(player.club?.tag);
    const result: BrawlPlayer = {
      tag,
      name: cleanName(player.name),
      icon: player.icon?.id,
      trophies: player.trophies,
      highest: player.highestTrophies,
      wins3v3: player["3vs3Victories"] ?? 0,
      winsShowdown: (player.soloVictories ?? 0) + (player.duoVictories ?? 0),
      rankedName: player.rankedRankName ? brawlerName(player.rankedRankName).replace(/\b[ivx]+$/i, (n) => n.toUpperCase()) : undefined,
      rankedElo: player.rankedElo,
      rankedBest: player.highestAllTimeRankedRankName
        ? brawlerName(player.highestAllTimeRankedRankName).replace(/\b[ivx]+$/i, (n) => n.toUpperCase())
        : undefined,
      club: clubTag ? { tag: clubTag, name: cleanName(player.club?.name ?? "") } : undefined,
      brawlers: (player.brawlers ?? [])
        .map((b) => ({
          id: b.id,
          name: brawlerName(b.name),
          power: b.power,
          trophies: b.trophies,
          highest: b.highestTrophies,
          gadgets: b.gadgets?.length ?? 0,
          starPowers: b.starPowers?.length ?? 0,
          gears: b.gears?.length ?? 0,
          hyper: Boolean(b.hyperCharges?.length),
        }))
        .sort((a, b) => b.trophies - a.trophies),
      battles: (log.items ?? []).slice(0, 25).map((entry) => mapBattle(entry, tag)),
    };
    await Promise.all([
      rememberPlayers(env, GAME, [{ tag, name: result.name, trophies: result.trophies, club: result.club?.name }]),
      recordTrophies(env, GAME, [result]),
    ]);
    return result;
  });
}

export function loadClub(env: Env, tag: string): Promise<Cached<BrawlClub>> {
  return cached(env, `bs:club:${tag}`, 900, async () => {
    type ApiClub = {
      name: string; description?: string; badgeId?: number; type?: string; requiredTrophies?: number; trophies: number;
      members?: { tag: string; name: string; role: string; trophies: number; icon?: { id: number } }[];
    };
    const club = await gameApi<ApiClub>(env, GAME, `/clubs/%23${tag}`);
    return {
      tag,
      name: cleanName(club.name),
      description: cleanName(club.description ?? ""),
      badge: club.badgeId,
      type: modeName(club.type),
      required: club.requiredTrophies ?? 0,
      trophies: club.trophies,
      members: (club.members ?? [])
        .map((m) => ({ tag: m.tag.replace("#", ""), name: cleanName(m.name), role: modeName(m.role), trophies: m.trophies, icon: m.icon?.id }))
        .sort((a, b) => b.trophies - a.trophies),
    };
  });
}

/** The catalog leaves numbers out as a bare "x" ("heals for x health"), so those sentences are dropped. */
export function withoutPlaceholders(text: string): string {
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => !/(^|[\s+-])x(?=[\s%.,!]|$)/i.test(sentence)).join(" ");
}

/** Every brawler, from the community catalog plus any the official API already has and the catalog doesn't. */
export function loadBrawlers(env: Env): Promise<Cached<Brawler[]>> {
  return cached(env, "bs:brawlers", 86_400, async () => {
    type Ability = Named & { description?: string };
    type Listed = Named & {
      rarity: { name: string; color: string }; class: { name: string }; description: string;
      gadgets: Ability[]; starPowers: Ability[];
    };
    const [catalog, official] = await Promise.all([
      brawlCatalogApi<{ list: Listed[] }>("/brawlers").catch(() => ({ list: [] as Listed[] })),
      gameApi<{ items: (Named & { gadgets?: Named[]; starPowers?: Named[] })[] }>(env, GAME, "/brawlers"),
    ]);
    const known = new Map(catalog.list.map((b) => [b.id, b]));
    const ability = (a: Ability) => ({ id: a.id, name: brawlerName(a.name), description: withoutPlaceholders(a.description ?? "") });
    return official.items
      .map((b): Brawler => {
        const info = known.get(b.id);
        return {
          id: b.id,
          name: brawlerName(b.name),
          rarity: info?.rarity.name ?? "New",
          color: /^#[0-9a-f]{6}$/i.test(info?.rarity.color ?? "") ? info!.rarity.color : "#a9b1c1",
          role: info?.class.name ?? "",
          description: info?.description ?? "",
          gadgets: (info?.gadgets ?? b.gadgets ?? []).map(ability),
          starPowers: (info?.starPowers ?? b.starPowers ?? []).map(ability),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

export function loadEvents(env: Env): Promise<Cached<BrawlEvent[]>> {
  return cached(env, "bs:events", 900, async () => {
    type ApiEvent = { startTime: string; endTime: string; event: { id: number; mode?: string; modeId?: number; map?: string | null } };
    const events = await gameApi<ApiEvent[]>(env, GAME, "/events/rotation");
    return events
      .filter((e) => e.event.map)
      .map((e) => ({
        id: e.event.id, mode: modeName(e.event.mode), modeId: e.event.modeId, map: e.event.map!,
        start: apiTime(e.startTime), end: apiTime(e.endTime),
      }));
  });
}

export function loadPlayerRanking(env: Env): Promise<Cached<Ranked[]>> {
  return cached(env, "bs:rank:players", 1_800, async () => {
    const { items } = await gameApi<{ items: ApiRanked[] }>(env, GAME, "/rankings/global/players?limit=200");
    const rows = items.map((p) => ({
      rank: p.rank, tag: p.tag.replace("#", ""), name: cleanName(p.name), score: p.trophies, icon: p.icon?.id,
      detail: p.club?.name ? cleanName(p.club.name) : undefined,
    }));
    const players = rows.map((r) => ({ tag: r.tag, name: r.name, trophies: r.score, club: r.detail }));
    await Promise.all([rememberPlayers(env, GAME, players), recordTrophies(env, GAME, players)]);
    return rows;
  });
}

export function loadClubRanking(env: Env): Promise<Cached<Ranked[]>> {
  return cached(env, "bs:rank:clubs", 1_800, async () => {
    const { items } = await gameApi<{ items: ApiRanked[] }>(env, GAME, "/rankings/global/clubs?limit=200");
    return items.map((c) => ({
      rank: c.rank, tag: c.tag.replace("#", ""), name: cleanName(c.name), score: c.trophies, icon: c.badgeId,
      detail: c.memberCount ? `${c.memberCount} members` : undefined,
    }));
  });
}

export function loadBattleLog(env: Env, tag: string): Promise<ApiBrawlBattle[]> {
  return gameApi<{ items?: ApiBrawlBattle[] }>(env, GAME, `/players/%23${tag}/battlelog`).then((log) => log.items ?? []);
}
