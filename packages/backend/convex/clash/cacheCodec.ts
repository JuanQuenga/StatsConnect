import type { ApiBattle, ApiCard, ApiIconUrls, ApiPlayer } from "./lib/types";

const URL_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["https://api-assets.clashroyale.com/cardevolutions/300/", "~e/"],
  ["https://api-assets.clashroyale.com/cardheroes/300/", "~h/"],
  ["https://api-assets.clashroyale.com/cards/300/", "~c/"],
  ["https://api-assets.clashroyale.com/", "~/"],
];
const MAX_CACHED_BATTLES = 25;
const MAX_PARTICIPANTS_PER_SIDE = 2;

type CompactPlayerEnvelope = {
  _v: 1;
  p: ApiPlayer;
};

type CompactBattlesEnvelope = {
  _v: 1;
  i: Record<string, ApiIconUrls>;
  b: ApiBattle[];
};

function shortenUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  for (const [full, short] of URL_PREFIXES) {
    if (url.startsWith(full)) return `${short}${url.slice(full.length)}`;
  }
  return url;
}

function expandUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  for (const [full, short] of URL_PREFIXES) {
    if (url.startsWith(short)) return `${full}${url.slice(short.length)}`;
  }
  return url;
}

function compactIconUrls(urls: ApiIconUrls | undefined): ApiIconUrls | undefined {
  if (!urls) return undefined;
  const out: ApiIconUrls = {};
  if (urls.medium) out.medium = shortenUrl(urls.medium);
  if (urls.evolutionMedium) out.evolutionMedium = shortenUrl(urls.evolutionMedium);
  if (urls.heroMedium) out.heroMedium = shortenUrl(urls.heroMedium);
  if (urls.large) out.large = shortenUrl(urls.large);
  if (urls.small) out.small = shortenUrl(urls.small);
  return Object.keys(out).length ? out : undefined;
}

function expandIconUrls(urls: ApiIconUrls | undefined): ApiIconUrls | undefined {
  if (!urls) return undefined;
  const out: ApiIconUrls = {};
  if (urls.medium) out.medium = expandUrl(urls.medium);
  if (urls.evolutionMedium) out.evolutionMedium = expandUrl(urls.evolutionMedium);
  if (urls.heroMedium) out.heroMedium = expandUrl(urls.heroMedium);
  if (urls.large) out.large = expandUrl(urls.large);
  if (urls.small) out.small = expandUrl(urls.small);
  return Object.keys(out).length ? out : undefined;
}

function compactCard(card: ApiCard, iconTable?: Record<string, ApiIconUrls>): ApiCard {
  const icons = compactIconUrls(card.iconUrls);
  if (iconTable && icons && card.id !== undefined) {
    const key = String(card.id);
    if (!iconTable[key]) {
      iconTable[key] = icons;
    } else {
      // Preserve any variant URLs seen on another occurrence of the same card id.
      iconTable[key] = { ...icons, ...iconTable[key] };
    }
  }
  return {
    id: card.id,
    name: card.name,
    ...(card.level !== undefined ? { level: card.level } : {}),
    ...(card.maxLevel !== undefined ? { maxLevel: card.maxLevel } : {}),
    ...(card.starLevel !== undefined ? { starLevel: card.starLevel } : {}),
    ...(card.evolutionLevel !== undefined ? { evolutionLevel: card.evolutionLevel } : {}),
    ...(card.maxEvolutionLevel !== undefined ? { maxEvolutionLevel: card.maxEvolutionLevel } : {}),
    ...(card.count !== undefined ? { count: card.count } : {}),
    ...(card.elixirCost !== undefined ? { elixirCost: card.elixirCost } : {}),
    ...(card.rarity !== undefined ? { rarity: card.rarity } : {}),
    ...(!iconTable && icons ? { iconUrls: icons } : {}),
  };
}

function expandCard(card: ApiCard, iconTable?: Record<string, ApiIconUrls>): ApiCard {
  const rawIcons = card.iconUrls ?? (iconTable && card.id !== undefined ? iconTable[String(card.id)] : undefined);
  const iconUrls = expandIconUrls(rawIcons);
  return iconUrls ? { ...card, iconUrls } : card;
}

/**
 * Compacts an ApiPlayer for apiCache by shortening repeated Supercell CDN
 * prefixes and omitting unused high-weight fields (like raw `progress` maps),
 * while restoring the exact ApiPlayer fields read by web and iOS clients.
 */
export function encodeCachedPlayer(player: ApiPlayer): string {
  const compact: ApiPlayer = {
    tag: player.tag,
    name: player.name,
    ...(player.expLevel !== undefined ? { expLevel: player.expLevel } : {}),
    ...(player.trophies !== undefined ? { trophies: player.trophies } : {}),
    ...(player.bestTrophies !== undefined ? { bestTrophies: player.bestTrophies } : {}),
    ...(player.wins !== undefined ? { wins: player.wins } : {}),
    ...(player.losses !== undefined ? { losses: player.losses } : {}),
    ...(player.battleCount !== undefined ? { battleCount: player.battleCount } : {}),
    ...(player.threeCrownWins !== undefined ? { threeCrownWins: player.threeCrownWins } : {}),
    ...(player.challengeCardsWon !== undefined ? { challengeCardsWon: player.challengeCardsWon } : {}),
    ...(player.challengeMaxWins !== undefined ? { challengeMaxWins: player.challengeMaxWins } : {}),
    ...(player.tournamentCardsWon !== undefined ? { tournamentCardsWon: player.tournamentCardsWon } : {}),
    ...(player.tournamentBattleCount !== undefined ? { tournamentBattleCount: player.tournamentBattleCount } : {}),
    ...(player.role !== undefined ? { role: player.role } : {}),
    ...(player.donations !== undefined ? { donations: player.donations } : {}),
    ...(player.donationsReceived !== undefined ? { donationsReceived: player.donationsReceived } : {}),
    ...(player.totalDonations !== undefined ? { totalDonations: player.totalDonations } : {}),
    ...(player.warDayWins !== undefined ? { warDayWins: player.warDayWins } : {}),
    ...(player.clanCardsCollected !== undefined ? { clanCardsCollected: player.clanCardsCollected } : {}),
    ...(player.starPoints !== undefined ? { starPoints: player.starPoints } : {}),
    ...(player.expPoints !== undefined ? { expPoints: player.expPoints } : {}),
    ...(player.totalExpPoints !== undefined ? { totalExpPoints: player.totalExpPoints } : {}),
    ...(player.legacyTrophyRoadHighScore !== undefined ? { legacyTrophyRoadHighScore: player.legacyTrophyRoadHighScore } : {}),
    ...(player.currentWinLoseStreak !== undefined ? { currentWinLoseStreak: player.currentWinLoseStreak } : {}),
    ...(player.arena ? { arena: player.arena } : {}),
    ...(player.clan
      ? {
          clan: {
            ...(player.clan.tag ? { tag: player.clan.tag } : {}),
            ...(player.clan.name ? { name: player.clan.name } : {}),
            ...(player.clan.badgeId !== undefined ? { badgeId: player.clan.badgeId } : {}),
            ...(player.clan.badgeUrls ? { badgeUrls: compactIconUrls(player.clan.badgeUrls) } : {}),
          },
        }
      : {}),
    ...(player.currentFavouriteCard ? { currentFavouriteCard: compactCard(player.currentFavouriteCard) } : {}),
    ...(player.currentPathOfLegendSeasonResult ? { currentPathOfLegendSeasonResult: player.currentPathOfLegendSeasonResult } : {}),
    ...(player.lastPathOfLegendSeasonResult ? { lastPathOfLegendSeasonResult: player.lastPathOfLegendSeasonResult } : {}),
    ...(player.bestPathOfLegendSeasonResult ? { bestPathOfLegendSeasonResult: player.bestPathOfLegendSeasonResult } : {}),
    ...(player.badges
      ? {
          badges: player.badges.map((badge) => ({
            ...(badge.name ? { name: badge.name } : {}),
            ...(badge.level !== undefined ? { level: badge.level } : {}),
            ...(badge.maxLevel !== undefined ? { maxLevel: badge.maxLevel } : {}),
            ...(badge.progress !== undefined ? { progress: badge.progress } : {}),
            ...(badge.iconUrls ? { iconUrls: compactIconUrls(badge.iconUrls) } : {}),
          })),
        }
      : {}),
    ...(player.achievements
      ? {
          achievements: player.achievements.map((achievement) => ({
            ...(achievement.name ? { name: achievement.name } : {}),
            ...(achievement.stars !== undefined ? { stars: achievement.stars } : {}),
            ...(achievement.value !== undefined ? { value: achievement.value } : {}),
            ...(achievement.target !== undefined ? { target: achievement.target } : {}),
            ...(achievement.info !== undefined ? { info: achievement.info } : {}),
          })),
        }
      : {}),
    ...(player.currentDeck ? { currentDeck: player.currentDeck.map((card) => compactCard(card)) } : {}),
    ...(player.currentDeckSupportCards
      ? { currentDeckSupportCards: player.currentDeckSupportCards.map((card) => compactCard(card)) }
      : {}),
    ...(player.cards ? { cards: player.cards.map((card) => compactCard(card)) } : {}),
    ...(player.supportCards ? { supportCards: player.supportCards.map((card) => compactCard(card)) } : {}),
  };
  return JSON.stringify({ _v: 1, p: compact } satisfies CompactPlayerEnvelope);
}

export function decodeCachedPlayer(payload: string): ApiPlayer {
  const parsed = JSON.parse(payload) as ApiPlayer | CompactPlayerEnvelope;
  if (!parsed || typeof parsed !== "object" || !("_v" in parsed) || parsed._v !== 1) {
    return parsed as ApiPlayer;
  }
  const p = parsed.p;
  return {
    ...p,
    ...(p.clan?.badgeUrls ? { clan: { ...p.clan, badgeUrls: expandIconUrls(p.clan.badgeUrls) } } : {}),
    ...(p.currentFavouriteCard ? { currentFavouriteCard: expandCard(p.currentFavouriteCard) } : {}),
    ...(p.badges ? { badges: p.badges.map((b) => (b.iconUrls ? { ...b, iconUrls: expandIconUrls(b.iconUrls) } : b)) } : {}),
    ...(p.currentDeck ? { currentDeck: p.currentDeck.map((card) => expandCard(card)) } : {}),
    ...(p.currentDeckSupportCards
      ? { currentDeckSupportCards: p.currentDeckSupportCards.map((card) => expandCard(card)) }
      : {}),
    ...(p.cards ? { cards: p.cards.map((card) => expandCard(card)) } : {}),
    ...(p.supportCards ? { supportCards: p.supportCards.map((card) => expandCard(card)) } : {}),
  };
}

/**
 * Compacts an ApiBattle[] for apiCache: caps to 25 battles and 2 participants
 * per side (preventing multi-player Merge Tactics logs from exceeding Convex's
 * 1 MiB document limit), strips unread fields, and deduplicates card iconUrls
 * into a shared per-document lookup table.
 */
export function encodeCachedBattles(battles: ApiBattle[]): string {
  const icons: Record<string, ApiIconUrls> = {};
  const compactSide = (participants: ApiBattle["team"]) =>
    (participants ?? []).slice(0, MAX_PARTICIPANTS_PER_SIDE).map((participant) => ({
      ...(participant.tag !== undefined ? { tag: participant.tag } : {}),
      ...(participant.name !== undefined ? { name: participant.name } : {}),
      ...(participant.crowns !== undefined ? { crowns: participant.crowns } : {}),
      ...(participant.trophyChange !== undefined ? { trophyChange: participant.trophyChange } : {}),
      ...(participant.startingTrophies !== undefined ? { startingTrophies: participant.startingTrophies } : {}),
      ...(participant.kingTowerHitPoints !== undefined ? { kingTowerHitPoints: participant.kingTowerHitPoints } : {}),
      ...(participant.princessTowersHitPoints !== undefined
        ? { princessTowersHitPoints: participant.princessTowersHitPoints }
        : {}),
      ...(participant.clan?.name ? { clan: { name: participant.clan.name } } : {}),
      ...(participant.cards ? { cards: participant.cards.map((card) => compactCard(card, icons)) } : {}),
      ...(participant.supportCards
        ? { supportCards: participant.supportCards.map((card) => compactCard(card, icons)) }
        : {}),
    }));

  const compactBattles: ApiBattle[] = battles.slice(0, MAX_CACHED_BATTLES).map((battle) => ({
    ...(battle.type !== undefined ? { type: battle.type } : {}),
    ...(battle.battleTime !== undefined ? { battleTime: battle.battleTime } : {}),
    ...(battle.gameMode
      ? {
          gameMode: {
            ...(battle.gameMode.id !== undefined ? { id: battle.gameMode.id } : {}),
            ...(battle.gameMode.name !== undefined ? { name: battle.gameMode.name } : {}),
          },
        }
      : {}),
    team: compactSide(battle.team),
    opponent: compactSide(battle.opponent),
  }));

  return JSON.stringify({ _v: 1, i: icons, b: compactBattles } satisfies CompactBattlesEnvelope);
}

export function decodeCachedBattles(payload: string): ApiBattle[] {
  const parsed = JSON.parse(payload) as ApiBattle[] | CompactBattlesEnvelope;
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (!parsed || typeof parsed !== "object" || parsed._v !== 1 || !Array.isArray(parsed.b)) {
    return [];
  }
  const icons = parsed.i ?? {};
  const expandSide = (participants: ApiBattle["team"]) =>
    participants?.map((participant) => ({
      ...participant,
      ...(participant.cards ? { cards: participant.cards.map((card) => expandCard(card, icons)) } : {}),
      ...(participant.supportCards
        ? { supportCards: participant.supportCards.map((card) => expandCard(card, icons)) }
        : {}),
    }));

  return parsed.b.map((battle) => ({
    ...battle,
    ...(battle.team ? { team: expandSide(battle.team) } : {}),
    ...(battle.opponent ? { opponent: expandSide(battle.opponent) } : {}),
  }));
}
