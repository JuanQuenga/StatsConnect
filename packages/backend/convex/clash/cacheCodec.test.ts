import {
  decodeCachedBattles,
  decodeCachedPlayer,
  encodeCachedBattles,
  encodeCachedPlayer,
} from "./cacheCodec.ts";
import type { ApiBattle, ApiCard, ApiPlayer } from "./lib/types.ts";

function ok(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function equal(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
  }
}

function deepEqual(actual: unknown, expected: unknown, message: string): void {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(`${message}: expected ${right}, received ${left}`);
}

function makeCard(id: number, name: string): ApiCard {
  return {
    id,
    name,
    level: 11,
    maxLevel: 14,
    starLevel: 2,
    evolutionLevel: id % 2 === 0 ? 1 : 0,
    maxEvolutionLevel: 1,
    rarity: "epic",
    elixirCost: 4,
    iconUrls: {
      medium: `https://api-assets.clashroyale.com/cards/300/card-${id}-hash-0123456789abcdef.png`,
      evolutionMedium: `https://api-assets.clashroyale.com/cardevolutions/300/card-${id}-hash-0123456789abcdef.png`,
    },
  };
}

// Battles compaction: caps 25 battles + 2 participants/side, deduplicates iconUrls, round-trips losslessly.
const deck = Array.from({ length: 8 }, (_, idx) => makeCard(26000000 + idx, `Card ${idx}`));
const battles: ApiBattle[] = Array.from({ length: 30 }, (_, idx) => ({
  type: "PvP",
  battleTime: `20261217T1200${String(idx).padStart(2, "0")}.000Z`,
  gameMode: { id: 72000006, name: "Ladder" },
  arena: { id: 54000020, name: "Legendary Arena" },
  team: [
    { tag: "#AAA", name: "Alice", crowns: 2, trophyChange: 30, startingTrophies: 9000, clan: { tag: "#C1", name: "Clan A" }, cards: deck },
    { tag: "#BBB", name: "Bob", crowns: 2, cards: deck },
    { tag: "#CCC", name: "Extra3", crowns: 2, cards: deck },
  ],
  opponent: [
    { tag: "#DDD", name: "Dave", crowns: 1, trophyChange: -30, startingTrophies: 8990, clan: { tag: "#C2", name: "Clan B" }, cards: deck },
  ],
}));

const rawBattles = JSON.stringify(battles);
const compactBattles = encodeCachedBattles(battles);
ok(
  compactBattles.length < rawBattles.length * 0.35,
  `expected >65% battle compaction, got ${compactBattles.length} vs ${rawBattles.length}`,
);

const decodedBattles = decodeCachedBattles(compactBattles);
equal(decodedBattles.length, 25, "caps cached battles at 25");
equal(decodedBattles[0]?.team?.length, 2, "caps participants per side at 2");
equal(decodedBattles[0]?.team?.[0]?.cards?.[0]?.iconUrls?.medium, deck[0]?.iconUrls?.medium, "restores medium iconUrl");
equal(decodedBattles[0]?.team?.[0]?.cards?.[0]?.iconUrls?.evolutionMedium, deck[0]?.iconUrls?.evolutionMedium, "restores evolutionMedium iconUrl");
equal(decodedBattles[0]?.opponent?.[0]?.clan?.name, "Clan B", "preserves opponent clan name");
deepEqual(decodeCachedBattles(JSON.stringify(battles.slice(0, 1))), battles.slice(0, 1), "decodes legacy battle array");

// Player compaction: shortens Supercell CDN prefixes and restores exact URLs.
const cards = Array.from({ length: 120 }, (_, idx) => makeCard(26000000 + idx, `Card ${idx}`));
const player: ApiPlayer = {
  tag: "#2PP",
  name: "Ada",
  trophies: 9500,
  bestTrophies: 9800,
  expLevel: 65,
  clan: {
    tag: "#CLAN",
    name: "Stars",
    badgeId: 16000001,
    badgeUrls: { large: "https://api-assets.clashroyale.com/clans/16000001.png" },
  },
  currentFavouriteCard: cards[0],
  currentDeck: cards.slice(0, 8),
  cards,
};

const rawPlayer = JSON.stringify(player);
const compactPlayer = encodeCachedPlayer(player);
ok(
  compactPlayer.length < rawPlayer.length * 0.8,
  `expected player compaction, got ${compactPlayer.length} vs ${rawPlayer.length}`,
);

const decodedPlayer = decodeCachedPlayer(compactPlayer);
equal(decodedPlayer.name, "Ada", "preserves player name");
equal(decodedPlayer.trophies, 9500, "preserves trophies");
equal(decodedPlayer.cards?.length, 120, "preserves full card collection");
equal(decodedPlayer.cards?.[0]?.iconUrls?.medium, cards[0]?.iconUrls?.medium, "restores card iconUrl");
equal(decodedPlayer.clan?.badgeUrls?.large, player.clan?.badgeUrls?.large, "restores clan badgeUrl");
deepEqual(decodeCachedPlayer(rawPlayer), player, "decodes legacy unversioned player JSON");

console.log("ok - clash apiCache player and battles codec compaction");
