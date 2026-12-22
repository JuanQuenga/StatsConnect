import type { Ranked } from "./brawl.ts";
import type { Env } from "./env.ts";
import { cached, recordTrophies, rememberPlayers, type Cached } from "./store.ts";
import { apiTime, cleanName, normalizeTag } from "./tags.ts";
import { gameApi } from "./upstream.ts";

const GAME = "clash-royale" as const;
const MAX_LEVEL = 16;

export type ApiCard = {
  id: number;
  name: string;
  level?: number;
  maxLevel?: number;
  elixirCost?: number;
  rarity?: string;
  evolutionLevel?: number;
  iconUrls?: { medium?: string; evolutionMedium?: string; heroMedium?: string };
};
type ApiSide = { tag?: string; name?: string; crowns?: number; trophyChange?: number; cards?: ApiCard[] };
export type ApiClashBattle = {
  type?: string;
  battleTime?: string;
  gameMode?: { name?: string };
  deckSelection?: string;
  team?: ApiSide[];
  opponent?: ApiSide[];
};
type ApiSeason = { leagueNumber?: number; trophies?: number; rank?: number | null };
type ApiPlayer = {
  name: string;
  expLevel?: number;
  kingTowerLevel?: number;
  collectionLevel?: number;
  trophies?: number;
  bestTrophies?: number;
  wins?: number;
  losses?: number;
  threeCrownWins?: number;
  challengeMaxWins?: number;
  clan?: { tag?: string; name?: string };
  arena?: { name?: string };
  currentDeck?: ApiCard[];
  cards?: ApiCard[];
  currentPathOfLegendSeasonResult?: ApiSeason | null;
  bestPathOfLegendSeasonResult?: ApiSeason | null;
};

/** Which form of a card was played. */
export type Variant = "base" | "evolution" | "hero";
export type Card = { id: number; name: string; elixir?: number; rarity: string; level?: number; art: string; variant: Variant };
export type ClashBattle = {
  time: number;
  mode: string;
  outcome: "win" | "loss" | "draw";
  crowns: [number, number];
  change?: number;
  opponents: { tag: string; name: string }[];
  deck: Card[];
  opponentDeck: Card[];
};
export type ClashPlayer = {
  tag: string;
  name: string;
  trophies: number;
  best: number;
  arena?: string;
  kingLevel?: number;
  collection?: number;
  wins: number;
  losses: number;
  threeCrowns: number;
  challengeBest: number;
  league?: { number: number; rating: number; rank?: number };
  bestLeague?: { number: number; rating: number };
  clan?: { tag: string; name: string };
  deck: Card[];
  /** In-game level of every owned card, by card id. */
  owned: Record<number, number>;
  chests: { index: number; name: string }[];
  battles: ClashBattle[];
};
export type ClashClan = {
  tag: string;
  name: string;
  description: string;
  type: string;
  location?: string;
  score: number;
  warTrophies: number;
  required: number;
  donations: number;
  members: { tag: string; name: string; role: string; trophies: number; donations: number; seen: number }[];
};

export const LEAGUES = ["", "Master I", "Master II", "Master III", "Champion", "Grand Champion", "Royal Champion", "Ultimate Champion"];

/** File name shared by a card's base, evolution and hero art. */
function artKey(card: ApiCard): string {
  const url = card.iconUrls?.medium ?? card.iconUrls?.evolutionMedium ?? card.iconUrls?.heroMedium ?? "";
  return /\/300\/([\w-]+)\.png$/.exec(url)?.[1] ?? "";
}

/**
 * `evolutionLevel` in a deck slot is 1 for an evolution and 2 for a hero. 3 means the player
 * owns both and the API doesn't say which was played, so it is shown as the evolution.
 */
export function variantOf(level: number | undefined): Variant {
  return level === 2 ? "hero" : level ? "evolution" : "base";
}

export function cardArt(art: string, variant: Variant): string {
  const folder = variant === "hero" ? "cardheroes" : variant === "evolution" ? "cardevolutions" : "cards";
  return `https://api-assets.clashroyale.com/${folder}/300/${art}.png`;
}

function mapCard(card: ApiCard): Card {
  return {
    id: card.id,
    name: card.name,
    elixir: card.elixirCost,
    rarity: card.rarity ?? "common",
    // Rarities start at different API levels but all top out at the same in-game level.
    level: card.level && card.maxLevel ? card.level + MAX_LEVEL - card.maxLevel : undefined,
    art: artKey(card),
    variant: variantOf(card.evolutionLevel),
  };
}

const MODES: Record<string, string> = {
  PvP: "Trophy Road",
  pathOfLegend: "Ranked",
  riverRacePvP: "Clan War",
  riverRaceDuel: "Clan War duel",
  riverRaceDuelColosseum: "Clan War duel",
  challenge: "Challenge",
  tournament: "Tournament",
  clanMate: "Friendly",
  clanMate2v2: "Friendly 2v2",
  friendly: "Friendly",
  casual2v2: "2v2",
  casual1v1: "Casual",
};

export function mapBattle(battle: ApiClashBattle): ClashBattle | null {
  const me = battle.team?.[0];
  const them = battle.opponent?.[0];
  // Boat battles attack a building, so there is no opposing player to compare with.
  if (!me || !them || battle.type === "boatBattle") return null;
  const crowns: [number, number] = [me.crowns ?? 0, them.crowns ?? 0];
  return {
    time: apiTime(battle.battleTime),
    mode: MODES[battle.type ?? ""] ?? (/2v2/i.test(battle.gameMode?.name ?? "") ? "2v2" : "Special event"),
    outcome: crowns[0] > crowns[1] ? "win" : crowns[0] < crowns[1] ? "loss" : "draw",
    crowns,
    change: me.trophyChange,
    opponents: (battle.opponent ?? []).map((o) => ({ tag: (o.tag ?? "").replace("#", ""), name: cleanName(o.name ?? "") })),
    deck: (me.cards ?? []).slice(0, 8).map(mapCard),
    opponentDeck: (them.cards ?? []).slice(0, 8).map(mapCard),
  };
}

export function averageElixir(cards: { elixir?: number }[]): number {
  const costs = cards.map((c) => c.elixir).filter((e) => e !== undefined);
  return costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0;
}

export function copyDeckLink(ids: number[]): string {
  return `https://link.clashroyale.com/en/?clashroyale://copyDeck?deck=${ids.join(";")}`;
}

export function loadPlayer(env: Env, tag: string): Promise<Cached<ClashPlayer>> {
  return cached(env, `cr:player2:${tag}`, 300, async () => {
    const [player, log, chests] = await Promise.all([
      gameApi<ApiPlayer>(env, GAME, `/players/%23${tag}`),
      gameApi<ApiClashBattle[]>(env, GAME, `/players/%23${tag}/battlelog`).catch(() => []),
      gameApi<{ items?: { index: number; name: string }[] }>(env, GAME, `/players/%23${tag}/upcomingchests`).catch(() => ({ items: [] })),
    ]);
    const clanTag = normalizeTag(player.clan?.tag);
    const now = player.currentPathOfLegendSeasonResult;
    const best = player.bestPathOfLegendSeasonResult;
    const result: ClashPlayer = {
      tag,
      name: cleanName(player.name),
      trophies: player.trophies ?? 0,
      best: player.bestTrophies ?? 0,
      arena: player.arena?.name,
      kingLevel: player.kingTowerLevel ?? player.expLevel,
      collection: player.collectionLevel,
      wins: player.wins ?? 0,
      losses: player.losses ?? 0,
      threeCrowns: player.threeCrownWins ?? 0,
      challengeBest: player.challengeMaxWins ?? 0,
      league: now?.leagueNumber ? { number: now.leagueNumber, rating: now.trophies ?? 0, rank: now.rank ?? undefined } : undefined,
      bestLeague: best?.leagueNumber ? { number: best.leagueNumber, rating: best.trophies ?? 0 } : undefined,
      clan: clanTag ? { tag: clanTag, name: cleanName(player.clan?.name ?? "") } : undefined,
      deck: (player.currentDeck ?? []).map(mapCard),
      owned: Object.fromEntries((player.cards ?? []).map((c) => [c.id, mapCard(c).level ?? 0])),
      chests: (chests.items ?? []).map((c) => ({ index: c.index, name: c.name })),
      battles: log.map(mapBattle).filter((b) => b !== null).slice(0, 25),
    };
    await Promise.all([
      rememberPlayers(env, GAME, [{ tag, name: result.name, trophies: result.trophies, club: result.clan?.name }]),
      recordTrophies(env, GAME, [result]),
    ]);
    return result;
  });
}

const ROLES: Record<string, string> = { leader: "Leader", coLeader: "Co-leader", elder: "Elder", member: "Member" };
const CLAN_TYPES: Record<string, string> = { open: "Open", inviteOnly: "Invite only", closed: "Closed" };

export function loadClan(env: Env, tag: string): Promise<Cached<ClashClan>> {
  return cached(env, `cr:clan:${tag}`, 900, async () => {
    type ApiClan = {
      name: string; description?: string; type?: string; location?: { name?: string }; clanScore?: number; clanWarTrophies?: number;
      requiredTrophies?: number; donationsPerWeek?: number;
      memberList?: { tag: string; name: string; role: string; trophies: number; donations?: number; lastSeen?: string }[];
    };
    const clan = await gameApi<ApiClan>(env, GAME, `/clans/%23${tag}`);
    return {
      tag,
      name: cleanName(clan.name),
      description: clan.description ?? "",
      type: CLAN_TYPES[clan.type ?? ""] ?? "Unknown",
      location: clan.location?.name,
      score: clan.clanScore ?? 0,
      warTrophies: clan.clanWarTrophies ?? 0,
      required: clan.requiredTrophies ?? 0,
      donations: clan.donationsPerWeek ?? 0,
      members: (clan.memberList ?? []).map((m) => ({
        tag: m.tag.replace("#", ""), name: cleanName(m.name), role: ROLES[m.role] ?? "Member",
        trophies: m.trophies, donations: m.donations ?? 0, seen: apiTime(m.lastSeen),
      })),
    };
  });
}

export function loadCards(env: Env): Promise<Cached<Card[]>> {
  return cached(env, "cr:cards", 86_400, async () => {
    const { items } = await gameApi<{ items: ApiCard[] }>(env, GAME, "/cards");
    return items.map((card) => ({ ...mapCard(card), variant: "base" as const })).sort((a, b) => a.name.localeCompare(b.name));
  });
}

export function loadPlayerRanking(env: Env): Promise<Cached<Ranked[]>> {
  return cached(env, "cr:rank:players", 1_800, async () => {
    const { items } = await gameApi<{ items: { tag: string; name: string; rank: number; eloRating?: number; clan?: { name?: string } }[] }>(
      env, GAME, "/locations/global/pathoflegend/players?limit=200",
    );
    const rows = items.map((p) => ({
      rank: p.rank, tag: p.tag.replace("#", ""), name: cleanName(p.name), score: p.eloRating ?? 0,
      detail: p.clan?.name ? cleanName(p.clan.name) : undefined,
    }));
    // Ranked rating is not a trophy count, so these rows only feed name search.
    await rememberPlayers(env, GAME, rows.map((r) => ({ tag: r.tag, name: r.name, trophies: 0, club: r.detail })));
    return rows;
  });
}

export function loadClanRanking(env: Env): Promise<Cached<Ranked[]>> {
  return cached(env, "cr:rank:clans", 1_800, async () => {
    const { items } = await gameApi<{ items: { tag: string; name: string; rank: number; clanScore?: number; members?: number }[] }>(
      env, GAME, "/locations/global/rankings/clans?limit=200",
    );
    return items.map((c) => ({
      rank: c.rank, tag: c.tag.replace("#", ""), name: cleanName(c.name), score: c.clanScore ?? 0,
      detail: c.members ? `${c.members} members` : undefined,
    }));
  });
}

export async function searchClans(env: Env, name: string): Promise<Ranked[]> {
  if (name.trim().length < 3) return [];
  const { items = [] } = await gameApi<{ items?: { tag: string; name: string; clanScore?: number; members?: number }[] }>(
    env, GAME, `/clans?limit=10&name=${encodeURIComponent(name.trim())}`,
  );
  return items.map((c, index) => ({
    rank: index + 1, tag: c.tag.replace("#", ""), name: cleanName(c.name), score: c.clanScore ?? 0, detail: `${c.members ?? 0} members`,
  }));
}

export function loadBattleLog(env: Env, tag: string): Promise<ApiClashBattle[]> {
  return gameApi<ApiClashBattle[]>(env, GAME, `/players/%23${tag}/battlelog`);
}
