import { brawlerModelUrl, brawlerPortraitUrl, profileIconUrl } from "../apps/brawlstats/src/lib/artwork.ts";
import type { ProfileCardAnalytics, ProfileCardTranslationKey, ProfileCardTranslator } from "../apps/brawlstats/src/lib/profile-card.ts";
import type { PlayerProfile } from "../apps/brawlstats/src/lib/types.ts";
import {
  cardArtFallbacks,
  isUnreportedCard,
  NO_CLAN_BADGE_IMAGE,
  selectCardArt,
  UNKNOWN_CARD_IMAGE,
} from "../apps/clashcrown/src/lib/clash/assets.ts";
import type { Player } from "../apps/clashcrown/src/lib/clash/domain.ts";

export type BrowserRenderSummary = {
  width: number;
  height: number;
  totalLength: number;
  fontLoaded: boolean;
  inlineBase64?: string;
};

/**
 * Clan badges normally point at the API's CDN, which a canvas export cannot
 * read when its CORS headers are missing. The vendored badge set shares the
 * CDN's ids, so a failed remote badge recovers locally before giving up on a
 * neutral placeholder.
 */
export function clanBadgeSources(badge?: string): string[] {
  if (!badge) return [];
  const sources = [badge];
  const vendored = badge.match(/clan-?badges\/(\d+)\.(?:png|webp)/i);
  if (vendored && !badge.startsWith("/")) sources.push(`/images/clan-badges/${vendored[1]}.png`);
  if (!badge.startsWith("/")) sources.push(NO_CLAN_BADGE_IMAGE);
  return sources;
}

export type ProfileGame = "cr" | "bs";

export type ProfileRenderPayload =
  | { game: "cr"; player: Player }
  | { game: "bs"; player: PlayerProfile; analytics?: ProfileCardAnalytics };

export const PROFILE_IMAGE_WIDTH = 1600;
export const PROFILE_IMAGE_HEIGHT = 1000;
export const PROFILE_IMAGE_RENDER_VERSION = "1";
export const PROFILE_IMAGE_MAX_ARTWORK_BYTES = 8 * 1024 * 1024;
export const PROFILE_IMAGE_MIN_PNG_BYTES = 1024;
export const PROFILE_IMAGE_MAX_PNG_BYTES = 8 * 1024 * 1024;

export const PROFILE_IMAGE_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "api-assets.clashroyale.com",
  "cdn.brawlify.com",
  "brawlstars.inbox.supercell.com",
  "statsconnect.app",
  "cr.statsconnect.app",
  "bs.statsconnect.app",
]);

const ALLOWED_RASTER_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export const brawlCardEnglish: Readonly<Record<ProfileCardTranslationKey, string>> = {
  "common.trophies": "Trophies",
  "common.noClub": "No club",
  "common.brawlers": "Brawlers",
  "player.cardBest": "Best trophies",
  "player.threeWins": "3v3 wins",
  "player.power11": "Power 11 brawlers",
  "player.record30": "30-day record",
  "common.battles": "Battles",
  "player.cardTopBrawlers": "Top brawlers · by trophies",
  "player.notExposed": "Not exposed",
  "assistant.power": "Power {power}",
  "player.cardWinRate": "{rate}% win rate",
  "player.cardCta": "Get your own card · statsconnect.app/brawl-stars",
};

export const brawlCardTranslator: ProfileCardTranslator = (key, values = {}) =>
  Object.entries(values).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
    brawlCardEnglish[key] ?? key,
  );

export function brawlCardNumberFormat(value: number): string {
  return value.toLocaleString("en-US");
}

/** Validates an external artwork URL against the strict HTTPS host allowlist. */
export function validateRemoteArtworkUrl(source: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    return undefined;
  }
  if (
    url.protocol !== "https:" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== "" ||
    !PROFILE_IMAGE_ALLOWED_HOSTS.has(url.hostname)
  ) {
    return undefined;
  }
  return url;
}

/** Normalizes a first-party relative asset path and rejects traversal or non-path syntax. */
export function normalizeRelativeAssetPath(source: string): string | undefined {
  if (
    !source.startsWith("/") ||
    source.startsWith("//") ||
    source.includes("\\") ||
    source.includes("?") ||
    source.includes("#") ||
    /[\u0000-\u001f\u007f]/.test(source)
  ) {
    return undefined;
  }
  const stripped = source.replace(/^\/(?:clash-royale|brawl-stars|cr|bs)(?=\/)/, "");
  const segments = stripped.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return undefined;
  return stripped;
}

/** Resolves a first-party relative asset path to its canonical public site URL (no redirect hops). */
export function publicAssetUrl(game: ProfileGame, source: string, origin = "https://statsconnect.app"): string | undefined {
  const normalized = normalizeRelativeAssetPath(source);
  if (!normalized) return undefined;
  const prefix = game === "cr" ? "/clash-royale" : "/brawl-stars";
  return `${origin.replace(/\/$/, "")}${prefix}${normalized}`;
}

/** Accepts raster image MIME types only (explicitly excludes image/svg+xml). */
export function isAllowedRasterImageContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mime = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return ALLOWED_RASTER_IMAGE_TYPES.has(mime);
}

export type ArtworkChain = {
  /** Ordered candidate sources matching what the browser canvas renderer requests. */
  sources: string[];
  /** Whether failing the entire chain degrades the visual card (preventing R2/Edge caching). */
  required: boolean;
  /** Sources that act only as last-resort placeholders and count as degraded when hit. */
  degradedFallbackSources?: ReadonlySet<string>;
};

function dedupeSources(sources: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const source of sources) {
    if (!source || seen.has(source)) continue;
    seen.add(source);
    result.push(source);
  }
  return result;
}

/**
 * Computes the exact artwork chains required by the Clash Royale or Brawl Stars
 * canvas card renderer so the Worker can pre-fetch and validate them before
 * opening a Browser Run session.
 */
export function collectProfileArtworkChains(profile: ProfileRenderPayload): ArtworkChain[] {
  if (profile.game === "cr") {
    const { player } = profile;
    const chains: ArtworkChain[] = [
      { sources: ["/images/share/trophy.png"], required: true },
      { sources: ["/images/icons/level.png"], required: true },
      { sources: ["/images/icons/elixir.png"], required: true },
    ];
    if (player.arenaImage) {
      chains.push({ sources: [player.arenaImage], required: true });
    }
    const badgeChain = dedupeSources(clanBadgeSources(player.clanBadge));
    if (badgeChain.length > 0) {
      const expectsRealBadge = Boolean(player.clanBadge && player.clanBadge !== NO_CLAN_BADGE_IMAGE);
      chains.push({
        sources: badgeChain,
        required: true,
        ...(expectsRealBadge ? { degradedFallbackSources: new Set([NO_CLAN_BADGE_IMAGE]) } : {}),
      });
    }
    for (const card of player.deck.slice(0, 8)) {
      const selected = selectCardArt(card);
      const sources = dedupeSources([
        selected.src,
        ...cardArtFallbacks({ name: card.name, variant: selected.variant }),
      ]);
      chains.push({
        sources,
        required: true,
        ...(!isUnreportedCard(card) ? { degradedFallbackSources: new Set([UNKNOWN_CARD_IMAGE]) } : {}),
      });
    }
    return chains;
  }

  const { player } = profile;
  const brawlers = [...(player.brawlers ?? [])].sort(
    (a, b) => b.trophies - a.trophies || b.highestTrophies - a.highestTrophies || a.id - b.id,
  );
  const topBrawlers = brawlers.slice(0, 5);
  const signature = topBrawlers[0];
  const chains: ArtworkChain[] = [
    { sources: [profileIconUrl(player.icon?.id)], required: true },
    { sources: ["/assets/img/icons/genicon_trophy.png"], required: true },
  ];
  if (signature) {
    chains.push({ sources: [brawlerModelUrl(signature.id)], required: true });
  }
  for (const brawler of topBrawlers) {
    chains.push({ sources: [brawlerPortraitUrl(brawler.id)], required: true });
  }
  return chains;
}

/**
 * Deterministic JSON projection of every field that affects the rendered PNG pixels.
 * Changes in non-visual fields (such as raw `fetchedAt` milliseconds on the same day,
 * chest queue, or non-top-5 brawler noise) keep the same fingerprint so revalidation
 * can refresh cache TTLs without launching Browser Run.
 */
export function profileRenderFingerprintInput(
  profile: ProfileRenderPayload,
  bundleHash: string,
  now: Date = new Date(),
): string {
  if (profile.game === "cr") {
    const { player } = profile;
    const ownedCards = player.cards.filter((card) => card.owned !== false).length;
    const showCardCollection = player.cardCollectionAvailable ?? player.cards.length > 0;
    const dateLabel = player.fetchedAt
      ? new Date(player.fetchedAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;
    const deck = player.deck.slice(0, 8).map((card) => {
      const selected = selectCardArt(card);
      return {
        name: card.name,
        elixir: card.elixir,
        level: card.level ?? null,
        rarity: card.rarity,
        variant: selected.variant ?? null,
        art: selected.src,
      };
    });
    const recentForm = player.battles.slice(0, 10).map((battle) => battle.result);
    return JSON.stringify({
      v: PROFILE_IMAGE_RENDER_VERSION,
      bundle: bundleHash,
      game: "cr",
      name: player.name,
      tag: player.tag.replace(/^#/, ""),
      level: player.level ?? null,
      clan: player.clan,
      clanBadge: player.clanBadge ?? null,
      trophies: player.trophies ?? null,
      bestTrophies: player.bestTrophies ?? null,
      wins: player.stats.Wins ?? null,
      threeCrownWins: player.stats["3 crown wins"] ?? null,
      arena: player.arena,
      arenaImage: player.arenaImage,
      ownedCards: showCardCollection ? ownedCards : null,
      deck,
      recentForm,
      dateLabel,
    });
  }

  const { player, analytics } = profile;
  const brawlers = [...(player.brawlers ?? [])].sort(
    (a, b) => b.trophies - a.trophies || b.highestTrophies - a.highestTrophies || a.id - b.id,
  );
  const topBrawlers = brawlers.slice(0, 5).map((brawler) => ({
    id: brawler.id,
    name: brawler.name,
    trophies: brawler.trophies,
    power: brawler.power,
  }));
  const summary = analytics?.summaries.find((row) => row.days === 30);
  return JSON.stringify({
    v: PROFILE_IMAGE_RENDER_VERSION,
    bundle: bundleHash,
    game: "bs",
    iconId: player.icon?.id ?? null,
    name: player.name,
    tag: player.tag,
    club: player.club?.name ?? null,
    trophies: player.trophies,
    highestTrophies: player.highestTrophies,
    threeWins: player["3vs3Victories"] ?? null,
    brawlerCount: player.brawlers ? player.brawlers.length : null,
    power11Count: player.brawlers ? player.brawlers.filter((brawler) => brawler.power >= 11).length : null,
    summary30:
      summary && summary.battles > 0
        ? { battles: summary.battles, wins: summary.wins, losses: summary.losses }
        : null,
    topBrawlers,
    stampDate: now.toISOString().slice(0, 10),
  });
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

export async function computeProfileContentHash(
  profile: ProfileRenderPayload,
  bundleHash: string,
  now: Date = new Date(),
): Promise<string> {
  return sha256Hex(profileRenderFingerprintInput(profile, bundleHash, now));
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export type PngValidationResult =
  | { ok: true; width: number; height: number }
  | { ok: false; reason: string };

/** Verifies PNG magic bytes, IHDR header, byte bounds, and exact 1600x1000 card dimensions. */
export function validateRenderedPng(bytes: Uint8Array): PngValidationResult {
  if (bytes.byteLength < PROFILE_IMAGE_MIN_PNG_BYTES) {
    return { ok: false, reason: "PNG is unexpectedly small" };
  }
  if (bytes.byteLength > PROFILE_IMAGE_MAX_PNG_BYTES) {
    return { ok: false, reason: "PNG exceeds maximum byte limit" };
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      return { ok: false, reason: "Invalid PNG signature" };
    }
  }
  // IHDR chunk always starts immediately after the 8-byte signature (length at 8..11, type at 12..15).
  if (
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return { ok: false, reason: "Missing IHDR chunk" };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width !== PROFILE_IMAGE_WIDTH || height !== PROFILE_IMAGE_HEIGHT) {
    return { ok: false, reason: `Unexpected PNG dimensions ${width}x${height}` };
  }
  return { ok: true, width, height };
}
