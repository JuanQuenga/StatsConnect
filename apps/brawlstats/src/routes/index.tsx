import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useConvex } from "convex/react";
import { makeFunctionReference } from "convex/server";
import { AdSenseUnit } from "@statsconnect/monetization";
import { seasonArtSources } from "virtual:statsconnect-season-art";
import { Clock } from "lucide-react";
import type { ReactNode } from "react";
import {
  Card,
  CardBody,
  CardHeader,
  GameLanding,
  HeroNews,
  LeaderboardTable,
  SectionHeader,
  StatCard,
  StatGrid,
  type NewsArticle,
} from "@statsconnect/site-ui";
import { HeroSearch } from "@/components/shell/HeroSearch";
import { profileHref } from "@/components/shell/RouterLink";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import {
  brawlerBorderUrl,
  brawlerPortraitUrl,
  clubBadgeUrl,
  eventModeId,
  gameModeImageUrl,
  mapImageUrl,
  profileIconUrl,
} from "@/lib/artwork";
import { eventModeColor } from "@/lib/content-colors";
import { brawlData } from "@/lib/game-data";
import { readableMode, relativeEnd, trophies } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { queryListState } from "@/lib/query-list-state";
import type { EventItem } from "@/lib/types";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => ({
    meta: [{ title: "StatsConnect · Brawl Stars statistics" }],
  }),
});

type ListState = ReturnType<typeof queryListState>;
type OfficialNewsPayload = { articles: NewsArticle[]; fetchedAt: number; stale: boolean; locale: "en" | "es"; sourceUrl: string };

const officialNewsAction = makeFunctionReference<"action", Record<string, never>, OfficialNewsPayload>("brawl/news:getOfficialNews");

/** Supercell's Brawl Stars blog. A news outage (or a backend without this action) simply hides the panel. */
function useOfficialNews() {
  const convex = useConvex();
  return useQuery({
    queryKey: ["brawl-official-news"],
    queryFn: () => convex.action(officialNewsAction, {}),
    enabled: Boolean(convex),
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
}

type RankRow = { key: string; rank: number; name: string; sub: string; icon: string; href: string; trophies: number };

function HomePage() {
  const { t, date, locale } = useI18n();
  const preferences = usePreferences();
  const catalogQuery = useQuery(brawlData.brawlers());
  const eventsQuery = useQuery(brawlData.events());
  const playersQuery = useQuery(brawlData.rankingPlayers("global", 8));
  const clubsQuery = useQuery(brawlData.rankingClubs("global", 8));
  const newsQuery = useOfficialNews();

  const newest = [...(catalogQuery.data || [])].sort((a, b) => b.id - a.id).slice(0, 6);
  const catalogState = queryListState(catalogQuery);
  const eventsState = queryListState(eventsQuery);
  const playersState = queryListState(playersQuery);
  const clubsState = queryListState(clubsQuery);
  const topPlayer = playersQuery.data?.[0];
  const topClub = clubsQuery.data?.[0];
  const activeEvents = eventsQuery.data || [];

  const playerRows: RankRow[] = (playersQuery.data || []).map((player, index) => ({
    key: player.tag,
    rank: index + 1,
    name: player.name,
    sub: player.club?.name || t("common.noClub"),
    icon: profileIconUrl(player.icon?.id),
    href: profileHref("/players", player.tag),
    trophies: player.trophies,
  }));
  const clubRows: RankRow[] = (clubsQuery.data || []).map((club, index) => ({
    key: club.tag,
    rank: index + 1,
    name: club.name || club.tag,
    sub: club.tag,
    icon: clubBadgeUrl(club.badgeId),
    href: profileHref("/clubs", club.tag),
    trophies: club.trophies,
  }));

  const rankTable = (rows: RankRow[], caption: string, entityHeader: string) => (
    <LeaderboardTable
      caption={caption}
      rows={rows}
      getRowKey={(row) => row.key}
      getRank={(row) => row.rank}
      entityHeader={entityHeader}
      entity={(row) => ({ name: row.name, sub: row.sub, icon: row.icon, href: row.href })}
      metrics={[{ key: "trophies", header: t("common.trophies"), value: (row) => row.trophies, format: (value) => trophies(value), primary: true }]}
      locale={locale}
      stickyHeader={false}
      expandLabel={(row) => t("common.showDetails", { name: row.name })}
      detailsLabel={t("common.details")}
    />
  );

  return (
    <GameLanding
      exploreHeading={t("home.explore")}
      hero={{
        title: "Brawl Stars",
        tagline: t("home.description"),
        heroArt: {
          base: seasonArtSources["brawl-stars"].hero,
          subject: seasonArtSources["brawl-stars"]["hero-subject"],
        },
        search: <HeroSearch />,
        searchContexts: [
          { label: t("common.players"), href: "/players" },
          { label: t("common.clubs"), href: "/clubs" },
          { label: t("home.mapsMeta"), href: "/maps" },
        ],
        recentLabel: t("settings.recent"),
        recent: preferences.recentProfiles.slice(0, 3).map((profile) => ({
          label: profile.name || `#${profile.tag}`,
          href: profileHref("/players", `#${profile.tag}`),
          icon: profileIconUrl(profile.iconId),
        })),
        featured: (
          <Card>
            <CardHeader title={t("home.liveData")} level={2} action={<Link to="/leaderboards" className="sc-link text-sm">{t("nav.leaderboards")}</Link>} />
            <CardBody>
              <StatGrid columns={3}>
                <StatCard label={t("home.topPlayer")} value={topPlayer ? trophies(topPlayer.trophies) : "—"} hint={topPlayer?.name} />
                <StatCard label={t("home.topClub")} value={topClub ? trophies(topClub.trophies) : "—"} hint={topClub?.name} />
                <StatCard label={t("home.activeEvents")} value={eventsState === "loading" ? "—" : String(activeEvents.length)} hint={newest[0] ? t("home.newestNamed", { name: newest[0].name }) : undefined} />
              </StatGrid>
            </CardBody>
          </Card>
        ),
        news: (
          <HeroNews
            label="Latest Brawl Stars news"
            articles={newsQuery.data?.articles ?? []}
            loading={newsQuery.isPending && !newsQuery.isError}
            formatDate={(value) => date(value, { month: "short", day: "numeric" })}
            locale={locale}
          />
        ),
      }}
      explore={[
        { label: t("nav.meta"), href: "/meta" },
        { label: t("nav.leaderboards"), href: "/leaderboards" },
        { label: t("nav.brawlers"), href: "/brawlers" },
        { label: t("nav.maps"), href: "/maps" },
        { label: t("nav.assistant"), href: "/assistant" },
        { label: t("nav.progression"), href: "/progression" },
      ]}
    >
      <section aria-labelledby="home-events">
        <SectionHeader id="home-events" title={t("home.activeEvents")} action={<Link to="/maps" className="sc-link text-sm">{t("home.allMaps")}</Link>} />
        <HomeListFeedback state={eventsState} error={eventsQuery.error} emptyTitle={t("home.noEvents")} emptyDetail={t("home.noEventsDetail")} />
        {eventsState === "ready" ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeEvents.slice(0, 6).map((item, index) => (
              <li key={`${item.event?.mode}-${item.event?.map}-${index}`}>
                <EventSlot item={item} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section aria-labelledby="home-newest">
        <SectionHeader id="home-newest" title={t("home.newest")} action={<Link to="/brawlers" className="sc-link text-sm">{t("common.brawlers")}</Link>} />
        <HomeListFeedback state={catalogState} error={catalogQuery.error} emptyTitle={t("maps.noBrawlers")} />
        {catalogState === "ready" ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {newest.map((brawler) => (
              <li key={brawler.id}>
                <Link
                  to="/brawlers/$brawlerId"
                  params={{ brawlerId: String(brawler.id) }}
                  className="group block overflow-hidden rounded-card border border-border bg-card transition-colors hover:border-input hover:bg-secondary"
                >
                  <figure>
                    <ImageWithFallback
                      src={brawlerPortraitUrl(brawler.id)}
                      fallbackSrc={brawlerBorderUrl(brawler.id)}
                      alt=""
                      loading="lazy"
                      className="aspect-[6/5] w-full bg-secondary object-cover"
                    />
                    <figcaption className="px-3 py-2">
                      <span className="block truncate font-semibold">{brawler.name}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: brawler.color }} aria-hidden />
                        <span className="truncate max-sm:line-clamp-2 max-sm:whitespace-normal">{brawler.rarity} · {brawler.role}</span>
                      </span>
                    </figcaption>
                  </figure>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <AdSenseUnit
        clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
        slotId={import.meta.env.VITE_ADSENSE_BRAWL_HOME_SLOT}
        serveAds={import.meta.env.PROD}
        className="mx-auto max-w-4xl px-4 text-muted-foreground sm:px-6"
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="home-players" className="min-w-0">
          <SectionHeader id="home-players" title={t("home.topPlayers")} action={<Link to="/leaderboards" className="sc-link text-sm">{t("nav.leaderboards")}</Link>} />
          <HomeListFeedback state={playersState} error={playersQuery.error} emptyTitle={t("leaderboard.empty")} />
          {playersState === "ready" ? rankTable(playerRows, t("home.topPlayers"), t("common.player")) : null}
        </section>

        <section aria-labelledby="home-clubs" className="min-w-0">
          <SectionHeader id="home-clubs" title={t("home.topClubs")} action={<Link to="/leaderboards" className="sc-link text-sm">{t("nav.leaderboards")}</Link>} />
          <HomeListFeedback state={clubsState} error={clubsQuery.error} emptyTitle={t("leaderboard.empty")} />
          {clubsState === "ready" ? rankTable(clubRows, t("home.topClubs"), t("common.clubs")) : null}
        </section>
      </div>
    </GameLanding>
  );
}

/** An event slot: the mode's in-game colour marks the edge, the map preview beside it. */
function EventSlot({ item }: { item: EventItem }) {
  const { t } = useI18n();
  const mode = item.event?.mode || "unknown";
  const mapId = item.event?.id;

  return (
    <Link
      to={mapId ? "/maps/$mapId" : "/maps"}
      params={mapId ? { mapId: String(mapId) } : undefined}
      className="flex items-center gap-3 overflow-hidden rounded-card border border-border border-l-2 bg-card p-2.5 transition-colors hover:border-input hover:bg-secondary"
      style={{ borderLeftColor: eventModeColor(mode) }}
    >
      {mapId ? (
        <img src={mapImageUrl(mapId)} alt="" loading="lazy" className="h-16 w-11 shrink-0 rounded-badge bg-secondary object-cover object-top" />
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-label uppercase text-muted-foreground">
          <img src={gameModeImageUrl(eventModeId(mode))} alt="" className="size-4" />
          <span className="truncate">{readableMode(mode)}</span>
        </p>
        <p className="mt-0.5 truncate font-semibold">{item.event?.map || t("home.mapUnavailable")}</p>
        <p className="mt-0.5 inline-flex items-center gap-1.5 text-caption text-sc-fg-3 tabular-nums">
          <Clock className="size-3" aria-hidden />
          {relativeEnd(item.endTime)}
        </p>
      </div>
    </Link>
  );
}

function HomeListFeedback({ state, error, emptyTitle, emptyDetail }: {
  state: ListState;
  error: Error | null;
  emptyTitle: string;
  emptyDetail?: string;
}): ReactNode {
  const { t } = useI18n();
  switch (state) {
    case "loading": return <PageStatus tone="loading">{t("home.loading")}</PageStatus>;
    case "error": return <PageStatus tone="error">{error?.message || t("home.loadError")}</PageStatus>;
    case "empty": return <EmptyState title={emptyTitle} detail={emptyDetail} />;
    case "ready": return null;
  }
}
