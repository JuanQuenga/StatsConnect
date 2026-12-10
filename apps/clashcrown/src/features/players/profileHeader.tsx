import { Badge, entityNamesFor, type PlayerHeaderProps, type StatCardProps, type TabNavItem } from "@statsconnect/site-ui";
import { leagueImage, NO_CLAN_BADGE_IMAGE } from "@/lib/clash/assets";
import type { Player } from "@/lib/clash/domain";
import { useI18n, type Locale } from "@/lib/i18n";
import { publicAsset } from "@/lib/publicAsset";

export type ProfileTab = "overview" | "history" | "upgrades";

/** The profile's route tabs: the three routes that already exist, no URL changes. */
export function useProfileTabs(tag: string, active: ProfileTab): TabNavItem[] {
  const { t } = useI18n();
  const base = `/players/${tag.replace(/^#/, "").toUpperCase()}`;
  return [
    { label: t("profile.overview"), href: base, active: active === "overview" },
    { label: t("profile.history"), href: `${base}/history`, active: active === "history" },
    { label: t("profile.upgrades"), href: `${base}/upgrades`, active: active === "upgrades" },
  ];
}

export function readPlayerStat(stats: Record<string, string>, label: string): number | undefined {
  const raw = stats[label];
  if (raw === undefined) return undefined;
  const value = Number(raw.replace(/[^\d.-]/g, ""));
  return Number.isFinite(value) ? value : undefined;
}

export function updatedLabel(fetchedAt: number | undefined, locale: Locale): string {
  if (!fetchedAt) return locale === "es" ? "datos de demostración" : "demo data";
  const minutes = Math.max(0, Math.floor((Date.now() - fetchedAt) / 60_000));
  if (locale === "es") return minutes < 1 ? "actualizado ahora" : `actualizado hace ${minutes} min`;
  return minutes < 1 ? "updated just now" : `updated ${minutes}m ago`;
}

/**
 * PlayerHeader props for a live profile: name, tag, clan (labelled from the
 * skin's `entityNames`), standing, freshness and the six stat slots
 * (trophies, best, career win rate, wins, three-crown wins, cards found).
 */
export function usePlayerHeader(player: Player, active: ProfileTab): PlayerHeaderProps {
  const { formatNumber, locale, t } = useI18n();
  const tabs = useProfileTabs(player.tag, active);
  const wins = readPlayerStat(player.stats, "Wins");
  const losses = readPlayerStat(player.stats, "Losses");
  const decided = (wins ?? 0) + (losses ?? 0);
  const threeCrowns = readPlayerStat(player.stats, "3 crown wins");
  const cardsFound = player.cardCollectionAvailable === false ? undefined : player.cards.filter((card) => card.owned !== false).length;
  const league = player.pathOfLegends?.current;
  const standing = league
    ? `${locale === "es" ? "Liga" : "League"} ${league.leagueNumber ?? "—"}${league.rank ? ` · #${formatNumber(league.rank)}` : ""}`
    : player.arena;
  const hasClan = Boolean(player.clan && player.clan !== "No clan");
  const names = entityNamesFor("clash-royale");

  const stats: StatCardProps[] = [
    { label: t("profile.trophies"), value: player.trophies === undefined ? "—" : formatNumber(player.trophies) },
    { label: t("profile.best"), value: player.bestTrophies === undefined ? "—" : formatNumber(player.bestTrophies) },
    { label: t("profile.winRate"), value: decided ? `${(((wins ?? 0) / decided) * 100).toFixed(1)}%` : "—", hint: decided ? `${formatNumber(wins ?? 0)}W · ${formatNumber(losses ?? 0)}L` : undefined },
    { label: t("profile.wins"), value: wins === undefined ? "—" : formatNumber(wins) },
    { label: t("profile.threeCrowns"), value: threeCrowns === undefined ? "—" : formatNumber(threeCrowns), hint: wins && threeCrowns !== undefined ? `${((threeCrowns / wins) * 100).toFixed(1)}%` : undefined },
    { label: locale === "es" ? "Cartas encontradas" : "Cards found", value: cardsFound === undefined ? "—" : formatNumber(cardsFound) },
  ];

  return {
    name: player.name,
    tag: `#${player.tag.replace(/^#/, "")}`,
    game: "clash-royale",
    avatar: publicAsset(league ? leagueImage(league.leagueNumber) : player.arenaImage),
    group: hasClan
      ? { name: player.clan, href: player.clanTag ? `/clans/${player.clanTag.replace(/^#/, "")}` : undefined, icon: publicAsset(player.clanBadge ?? NO_CLAN_BADGE_IMAGE) }
      : { name: names ? `${locale === "es" ? "Sin" : "No"} ${names.group.toLowerCase()}` : t("profile.noClan") },
    meta: [
      standing,
      player.level !== undefined ? `${t("profile.level")} ${player.level}` : null,
      updatedLabel(player.fetchedAt, locale),
    ].filter(Boolean),
    badges: player.fetchedAt ? undefined : <Badge tone="warning">Demo</Badge>,
    stats,
    tabs,
    tabsLabel: t("player.sections"),
  };
}
