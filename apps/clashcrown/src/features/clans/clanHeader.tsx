import { useState } from "react";
import { Check, Share2, UserRoundPlus } from "lucide-react";
import { Badge, Button, type PlayerHeaderProps, type StatCardProps, type TabNavItem } from "@statsconnect/site-ui";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { NO_CLAN_BADGE_IMAGE } from "@/lib/clash/assets";
import type { Clan } from "@/lib/clash/domain";
import { useI18n } from "@/lib/i18n";
import { publicAsset } from "@/lib/publicAsset";
import { updatedLabel } from "@/features/players/profileHeader";

export type ClanTab = "overview" | "war" | "manage";

export function cleanClanTag(tag: string): string {
  return tag.replace(/^#/, "").toUpperCase();
}

/**
 * The clan's route tabs: the three routes that already exist, no URL changes.
 * `manage` is offered only for a live clan (the demo clan has no observations).
 */
export function useClanTabs(tag: string, active: ClanTab, { manage = true }: { manage?: boolean } = {}): TabNavItem[] {
  const { t } = useI18n();
  const base = `/clans/${cleanClanTag(tag)}`;
  const tabs: TabNavItem[] = [
    { label: t("profile.overview"), href: base, active: active === "overview" },
    { label: t("clan.warTab"), href: `${base}/war`, active: active === "war" },
  ];
  if (manage) tabs.push({ label: t("clan.manageTab"), href: `${base}/manage`, active: active === "manage" });
  return tabs;
}

/**
 * PlayerHeader props for a clan: badge, name, tag, type/location/league meta,
 * freshness and six stats (clan score, war trophies, members, required
 * trophies, donations per week, average member trophies).
 */
export function useClanHeader(clan: Clan, active: ClanTab, { routeTag, isDemo = false }: { routeTag?: string; isDemo?: boolean } = {}): PlayerHeaderProps {
  const { formatNumber, locale, t } = useI18n();
  const tabs = useClanTabs(routeTag ?? clan.tag, active, { manage: !isDemo });
  const members = clan.members.length;
  const averageTrophies = members ? Math.round(clan.members.reduce((total, member) => total + member.trophies, 0) / members) : undefined;
  const stats: StatCardProps[] = [
    { label: t("clan.score"), value: formatNumber(clan.score) },
    { label: t("clan.warTrophies"), value: formatNumber(clan.warTrophies), hint: clan.warLeague },
    { label: t("clan.membersStat"), value: `${formatNumber(members)} / 50` },
    { label: t("clan.required"), value: clan.requiredTrophies === undefined ? "—" : formatNumber(clan.requiredTrophies) },
    { label: t("clan.donationsWeek"), value: formatNumber(clan.donations) },
    { label: t("clan.averageTrophies"), value: averageTrophies === undefined ? "—" : formatNumber(averageTrophies) },
  ];
  return {
    name: clan.name,
    tag: `#${cleanClanTag(clan.tag)}`,
    game: "clash-royale",
    avatar: publicAsset(clan.badge || NO_CLAN_BADGE_IMAGE),
    meta: [
      clan.type ? `${t("clan.type")}: ${clanTypeLabel(clan.type, locale)}` : null,
      clan.location ?? null,
      updatedLabel(clan.fetchedAt, locale),
    ].filter(Boolean),
    badges: clan.fetchedAt ? undefined : <Badge tone="warning">Demo</Badge>,
    stats,
    tabs,
    tabsLabel: t("clan.sections"),
  };
}

/** A minimal header (name and tag only) while the clan profile is loading or unavailable. */
export function useFallbackClanHeader(tag: string, active: ClanTab, name?: string): PlayerHeaderProps {
  const { t } = useI18n();
  const tabs = useClanTabs(tag, active);
  return {
    name: name ?? `#${cleanClanTag(tag)}`,
    tag: name ? `#${cleanClanTag(tag)}` : undefined,
    game: "clash-royale",
    avatar: publicAsset(NO_CLAN_BADGE_IMAGE),
    tabs,
    tabsLabel: t("clan.sections"),
  };
}

function clanTypeLabel(type: string, locale: string): string {
  const spanish: Record<string, string> = { open: "Abierto", inviteOnly: "Solo invitación", closed: "Cerrado" };
  const english: Record<string, string> = { open: "Open", inviteOnly: "Invite only", closed: "Closed" };
  return (locale === "es" ? spanish : english)[type] ?? type;
}

/**
 * Save to dashboard: the clan's place in the Personalization Store (the
 * account-backed Profile Tracking contract covers players only). Sits in the
 * header's `trackAction` slot.
 */
export function SaveClanButton({ clan }: { clan: Pick<Clan, "tag" | "name"> }) {
  const { t } = useI18n();
  const personalization = usePersonalization();
  const key = cleanClanTag(clan.tag);
  const saved = personalization.profiles.some((profile) => profile.kind === "clans" && cleanClanTag(profile.tag) === key);
  const profile = { kind: "clans" as const, tag: clan.tag, name: clan.name };
  return (
    <span className="cr-action">
      <Button
        variant={saved ? "secondary" : "primary"}
        aria-pressed={saved}
        title={personalization.status === "synced" ? t("clan.dashboardSynced") : t("clan.onThisDevice")}
        icon={saved ? <Check /> : <UserRoundPlus />}
        onClick={() => void (saved ? personalization.untrack(profile.kind, profile.tag) : personalization.track(profile))}
      >
        {saved ? t("clan.saved") : t("clan.save")}
      </Button>
    </span>
  );
}

/** Clan leaders share one link in Discord and the whole roster lands here. */
export function ShareClanButton({ clan }: { clan: Pick<Clan, "tag" | "name"> }) {
  const { t } = useI18n();
  const [label, setLabel] = useState<string | null>(null);
  async function share() {
    // Share the clan page itself, from whichever clan subpage this header is on.
    const link = new URL(window.location.href);
    link.pathname = link.pathname.replace(/\/(war|manage)\/?$/, "");
    link.search = "";
    link.hash = "";
    const url = link.toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: `${clan.name} · StatsConnect Clash Royale`, text: `${clan.name} (#${cleanClanTag(clan.tag)})`, url });
        setLabel(t("clan.shared"));
      } else {
        await navigator.clipboard.writeText(url);
        setLabel(t("clan.linkCopied"));
      }
    } catch {
      setLabel(t("clan.notShared"));
    }
    window.setTimeout(() => setLabel(null), 1800);
  }
  return (
    <span className="cr-action">
      <Button onClick={() => void share()} icon={<Share2 />}>{t("clan.share")}</Button>
      {label ? <span className="cr-action__message" role="status" aria-live="polite">{label}</span> : null}
    </span>
  );
}
