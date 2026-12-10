import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  SiteNavigation,
  siteNavigationLanguages,
  type OmnisearchItem,
  type OmnisearchProvider,
  type SiteNavigationLinkAdapterProps,
} from "@statsconnect/site-nav";
import { useStatsConnectAuth } from "@statsconnect/auth";
import { brawlData } from "@/lib/game-data";
import { trophies } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { setLocale, supportedLocales, usePreferences, type Locale } from "@/lib/preferences";

export const statsConnectOrigin = import.meta.env.VITE_STATSCONNECT_ORIGIN?.trim();
export function BrawlStatsLink({ children, className, href, onNavigate }: SiteNavigationLinkAdapterProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Profile links such as `/players?tag=…` and `/clubs?tag=…` carry their
  // state in the query string; the router takes it as typed search params.
  const queryStart = href.indexOf("?");
  const to = queryStart === -1 ? href : href.slice(0, queryStart);
  const search = queryStart === -1 ? undefined : Object.fromEntries(new URLSearchParams(href.slice(queryStart + 1)));
  const active = !search && (href === "/" ? pathname === href : pathname.startsWith(href));

  return (
    <Link
      to={to as never}
      search={search as never}
      className={className}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
    >
      {children}
    </Link>
  );
}

/** Omnisearch name search: the player directory behind the profile search. */
export function useBrawlOmnisearchProviders(): readonly OmnisearchProvider[] {
  const queryClient = useQueryClient();
  return useMemo(() => [{
    game: "brawl-stars",
    search: async (query, signal) => {
      const response = await queryClient.fetchQuery(brawlData.playerSearch(query, 8, signal));
      return (response.players ?? []).map((player): OmnisearchItem => ({
        game: "brawl-stars",
        entity: "player",
        tag: player.tag,
        name: player.name,
        detail: [`Player · #${player.tag}`, player.clubName, typeof player.trophies === "number" ? `${trophies(player.trophies)} trophies` : null].filter(Boolean).join(" · "),
      }));
    },
  }], [queryClient]);
}

/** Omnisearch empty state: recent visits from the Personalization Store. */
export function useBrawlOmnisearchRecent(): OmnisearchItem[] {
  const preferences = usePreferences();
  return useMemo<OmnisearchItem[]>(() => preferences.recentProfiles.map((profile) => ({
    game: "brawl-stars",
    entity: "player",
    tag: profile.tag,
    name: profile.name || `#${profile.tag}`,
    detail: typeof profile.trophies === "number" ? `#${profile.tag} · ${trophies(profile.trophies)} trophies` : undefined,
  })), [preferences.recentProfiles]);
}

export function SiteNav() {
  const auth = useStatsConnectAuth();
  const { locale, t } = useI18n();
  const preferences = usePreferences();
  const omnisearchProviders = useBrawlOmnisearchProviders();
  const omnisearchRecent = useBrawlOmnisearchRecent();
  const links = [
    { href: "/", label: t("nav.home") },
    { href: "/meta", label: t("nav.meta") },
    { href: "/leaderboards", label: t("nav.leaderboards") },
    { href: "/brawlers", label: t("nav.brawlers") },
    { href: "/maps", label: t("nav.maps") },
    { href: "/progression", label: t("nav.progression") },
    { href: "/assistant", label: t("nav.assistant") },
  ];
  const mobileLinks = [
    ...links,
    { href: "/settings", label: t("nav.settings") },
    ...preferences.savedProfiles.slice(0, 5).map((profile) => ({
      href: `/players?tag=${encodeURIComponent(`#${profile.tag}`)}`,
      label: `${t("nav.savedProfiles")}: ${profile.name || `#${profile.tag}`}`,
    })),
  ];
  return (
    <SiteNavigation
      currentSite="brawl-stars"
      account={auth.account ? {
        avatarUrl: auth.account.image ?? undefined,
        displayName: auth.account.name,
        email: auth.account.email,
        onManage: auth.manageAccount,
        onSignOut: () => void auth.signOut(),
      } : undefined}
      authAction={auth.isConfigured && !auth.account && !auth.isLoading ? {
        label: "Sign in",
        onClick: () => void auth.signIn(),
      } : undefined}
      hubOrigin={statsConnectOrigin}
      profiles={auth.profiles}
      linkAdapter={BrawlStatsLink}
      links={links}
      mobileLinks={mobileLinks}
      language={{
        label: t("common.language"),
        value: locale,
        options: siteNavigationLanguages.filter((option) => supportedLocales.includes(option.value as Locale)),
        onChange: (value) => setLocale(value as Locale),
      }}
      omnisearch={{
        providers: omnisearchProviders,
        recent: omnisearchRecent,
        labels: { label: t("search.aria") },
      }}
    />
  );
}
