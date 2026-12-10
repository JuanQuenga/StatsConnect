import Link from "@/components/Link";
import Image from "@/components/Image";
import { supportedLocales, useI18n, type Locale, type MessageKey } from "@/lib/i18n";
import { useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import { useConvex } from "convex/react";
import {
  SiteNavigation,
  siteNavigationLanguages,
  type OmnisearchItem,
  type OmnisearchProvider,
  type SiteNavigationLinkAdapterProps,
} from "@statsconnect/site-nav";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { isConvexConfigured, searchClansAction, searchPlayersQuery } from "@/lib/convex";
import { useStatsConnectAuth } from "@statsconnect/auth";
import { CommunityLinks, CommunityRequest } from "@statsconnect/monetization";

const statsConnectOrigin = (
  import.meta.env.VITE_STATSCONNECT_ORIGIN?.trim() ||
  import.meta.env.NEXT_PUBLIC_STATSCONNECT_ORIGIN?.trim()
);
const creatorCode = import.meta.env.VITE_SUPERCELL_CREATOR_CODE?.trim();
let arenaRouteState: { pathname: string | null; transitionClass: string } = {
  pathname: null,
  transitionClass: "",
};

function arenaTransitionFor(pathname: string): string {
  if (pathname === arenaRouteState.pathname) return arenaRouteState.transitionClass;

  const previousPathname = arenaRouteState.pathname;
  const isHome = pathname === "/";
  const crossedHomeBoundary = previousPathname !== null && (previousPathname === "/") !== isHome;
  arenaRouteState = {
    pathname,
    transitionClass: crossedHomeBoundary
      ? isHome
        ? "arena-is-pulling-out"
        : "arena-is-pushing-in"
      : "",
  };

  return arenaRouteState.transitionClass;
}

export function ClashRoyaleLink({ children, className, href, onNavigate }: SiteNavigationLinkAdapterProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const active = href === "/" ? pathname === href : pathname.startsWith(href);

  return (
    <Link href={href} className={className} aria-current={active ? "page" : undefined} onClick={onNavigate}>
      {children}
    </Link>
  );
}

/**
 * Omnisearch name search for Clash Royale: the player directory (the same
 * query the profile search uses) plus the official clan search behind
 * `/clans/search`. Both go through the Platform Backend, which caches clan
 * searches for five minutes.
 */
export function useClashOmnisearchProviders(formatNumber: (value: number) => string): readonly OmnisearchProvider[] {
  const convex = useConvex();
  return useMemo(() => {
    if (!isConvexConfigured || !convex) return [];
    return [{
      game: "clash-royale",
      search: async (query, signal) => {
        // A `#tag` already gets "open tag" rows; only names go to clan search.
        const clanQuery = !query.startsWith("#") && query.length >= 3;
        const [players, clans] = await Promise.all([
          convex.query(searchPlayersQuery, { query, limit: 6 }),
          clanQuery
            ? convex.action(searchClansAction, { name: query, limit: 5 }).then(
                (payload) => payload.results.data.items ?? [],
                () => [],
              )
            : Promise.resolve([]),
        ]);
        if (signal.aborted) return [];
        const items: OmnisearchItem[] = players.players.map((hit) => ({
          game: "clash-royale",
          entity: "player",
          tag: hit.tag,
          name: hit.name,
          detail: [`Player · #${hit.tag}`, hit.clanName, hit.trophies ? `${formatNumber(hit.trophies)} trophies` : null].filter(Boolean).join(" · "),
        }));
        for (const clan of clans) {
          const tag = clan.tag.replace(/^#/, "");
          items.push({
            game: "clash-royale",
            entity: "group",
            tag,
            name: clan.name,
            detail: [`Clan · #${tag}`, typeof clan.members === "number" ? `${clan.members}/50` : null].filter(Boolean).join(" · "),
          });
        }
        if (clanQuery) {
          items.push({
            game: "clash-royale",
            entity: "group",
            tag: "",
            name: `All clans named “${query}”`,
            detail: "Clan search",
            path: `/clans/search?name=${encodeURIComponent(query)}`,
          });
        }
        return items;
      },
    }];
  }, [convex, formatNumber]);
}

/**
 * The shared Site Navigation for every Clash Royale route, in both the legacy
 * frame and the Network Shell frame.
 */
export function ClashSiteNavigation() {
  const auth = useStatsConnectAuth();
  const { formatNumber, locale, setLocale, t } = useI18n();
  const personalization = usePersonalization();
  const omnisearchProviders = useClashOmnisearchProviders(formatNumber);
  const omnisearchRecent = useMemo<OmnisearchItem[]>(() => personalization.recents.map((recent) => ({
    game: "clash-royale",
    entity: recent.kind === "clans" ? "group" : "player",
    tag: recent.tag,
    name: recent.name,
  })), [personalization.recents]);

  const navItems = [
    { href: "/", label: t("nav.home"), icon: <Image src="/images/icons/blue-wide.png" alt="" width={27} height={27} /> },
    { href: "/meta", label: t("nav.meta") },
    { href: "/leaderboards", label: t("nav.leaderboards"), mobileLabel: locale === "es" ? "Clasif." : "Ranks", icon: <Image src="/images/ui-icons/trophies.png" alt="" width={27} height={27} /> },
    { href: "/cards", label: t("nav.cards"), icon: <Image src="/images/icons/book-cards.png" alt="" width={27} height={27} /> },
    { href: "/decks", label: t("nav.decks"), mobileLabel: locale === "es" ? "Mazos" : "Decks", icon: <Image src="/images/icons/cardsq.png" alt="" width={27} height={27} /> },
    { href: "/history", label: "History" },
    { href: "/news", label: t("nav.news") },
    { href: "/tools", label: t("nav.tools") },
  ];

  return (
    <SiteNavigation
      currentSite="clash-royale"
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
      linkAdapter={ClashRoyaleLink}
      links={navItems}
      language={{
        label: t("locale.label"),
        value: locale,
        options: siteNavigationLanguages.filter((option) => supportedLocales.includes(option.value as Locale)),
        onChange: (value) => setLocale(value as Locale),
      }}
      omnisearch={{
        providers: omnisearchProviders,
        recent: omnisearchRecent,
        labels: locale === "es" ? { placeholder: "Jugador, clan o #etiqueta" } : undefined,
      }}
    />
  );
}

/**
 * The legacy arena frame (backdrop, castle wall footer) for routes that have
 * not moved to the Network Shell yet. Migrated routes are listed in
 * `src/lib/networkShell.ts` and get `NetworkFrame` from the root route instead.
 */
export function Layout({ children, variant = "profile" }: { children: React.ReactNode; variant?: "home" | "profile" }) {
  const { locale } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const arenaTransitionClass = arenaTransitionFor(pathname);

  return (
    <div className={`site-frame site-frame-clash ${variant === "home" ? "site-frame-home" : ""} ${arenaTransitionClass}`}>
      <div className="site-arena-backdrop" aria-hidden="true" />
      <a
        href="#maincontent"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <ClashSiteNavigation />
      <main id="maincontent" tabIndex={-1}>{children}</main>
      <CommunityRequest
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
        locale={locale}
      />
      <SiteFooter />
    </div>
  );
}

export const FOOTER_COLUMNS: ReadonlyArray<{ title: string; key?: MessageKey; links: ReadonlyArray<{ href: string; label: string }> }> = [
  {
    title: "Explore",
    key: "footer.explore",
    links: [
      { href: "/leaderboards", label: "Leaderboards" },
      { href: "/meta", label: "Meta Report" },
      { href: "/history", label: "History" },
    ],
  },
  {
    title: "Build",
    key: "footer.build",
    links: [
      { href: "/cards", label: "Card Library" },
      { href: "/decks", label: "Decks" },
      { href: "/tools", label: "Tools" },
    ],
  },
  {
    title: "Discover",
    key: "footer.discover",
    links: [
      { href: "/news", label: "News" },
      { href: "/tournaments", label: "Tournaments" },
    ],
  },
  {
    title: "StatsConnect",
    links: [
      { href: "https://statsconnect.app/about", label: "About" },
      { href: "https://statsconnect.app/faq", label: "FAQ" },
      { href: "https://statsconnect.app/privacy", label: "Privacy policy" },
      { href: "https://statsconnect.app/terms", label: "Terms" },
      { href: "https://statsconnect.app/contact", label: "Contact" },
    ],
  },
];

/** The classic r/ClashRoyale footer: link columns around the King on the
 *  arena wall, then the legal copy, then a clear band of lances and grass. */
function SiteFooter() {
  const { t, locale } = useI18n();
  const columns = FOOTER_COLUMNS.map((column) => (
    <div key={column.title} className="cr-footer-col">
      <strong>{column.title}</strong>
      <ul>
        {column.links.map((link) => (
          <li key={link.href}>
            {link.href.startsWith("http") ? <a href={link.href}>{link.label}</a> : <Link href={link.href}>{link.label}</Link>}
          </li>
        ))}
      </ul>
    </div>
  ));

  return (
    <footer className="cr-footer">
      <div className="cr-footer-columns">
        {columns.slice(0, 2)}
        <Image className="cr-footer-king" src="/images/theme/subreddit/footer-king-upscaled.webp" alt="" width={123} height={205} />
        {columns.slice(2)}
      </div>
      <div className="cr-footer-legal">
        <CommunityLinks
          supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
          monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
          supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
          locale={locale}
        />
        {creatorCode ? <p>Support this site in the Clash Royale Shop with creator code <strong>{creatorCode}</strong>.</p> : null}
        <p>
          {t("footer.disclaimer")} See Supercell&rsquo;s{" "}
          <a href="https://supercell.com/en/fan-content-policy/" target="_blank" rel="noreferrer noopener">
            Fan Content Policy
          </a>
          . © {new Date().getFullYear()} StatsConnect.
        </p>
      </div>
      <div className="cr-footer-lances" aria-hidden="true" />
    </footer>
  );
}

