import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Page,
  PageHeader,
  ProfilePage,
  RateBar,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  type DataTableColumn,
} from "@statsconnect/site-ui";
import { PlayerSearch as PlayerSearchBox } from "@/components/PlayerSearch";
import { ShareProfileButton, TrackProfileButton } from "@/components/ProfileActions";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { profileHref } from "@/components/shell/RouterLink";
import { brawlerBorderUrl, brawlerPortraitUrl, profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { formatPercent, normalizeTag, readableMode, trophies } from "@/lib/format";
import { rememberRecentProfile } from "@/lib/preferences";
import type { BattleLogItem, BrawlerCatalogItem, PlayerAnalytics, PlayerBattle, PlayerProfile, PlayerSearchResponse, PlayerSnapshot } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { downloadBrawlProfileCard } from "@/lib/profile-card";
import { AdSenseUnit, recordCommunitySuccess } from "@statsconnect/monetization";

type PlayerSearch = { tag?: string; q?: string };

export const Route = createFileRoute("/players")({
  validateSearch: (search: Record<string, unknown>): PlayerSearch => ({
    tag: typeof search.tag === "string" ? search.tag : undefined,
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  component: PlayersPage,
});

function PlayersPage() {
  const { t, number } = useI18n();
  const { tag: rawTag, q: rawQuery } = Route.useSearch();
  const tag = rawTag ? normalizeTag(rawTag) : null;
  const nameQuery = rawQuery?.trim() || "";

  const playerQuery = useQuery({
    ...brawlData.player(tag),
    enabled: Boolean(tag),
  });

  const directoryQuery = useQuery({
    ...brawlData.playerSearch(nameQuery, 25),
    enabled: !tag && nameQuery.length >= 2,
  });

  const historyQuery = useQuery({
    ...brawlData.playerHistory(tag),
    enabled: Boolean(tag && playerQuery.data),
  });

  const analyticsQuery = useInfiniteQuery({
    ...brawlData.playerAnalytics(tag),
    enabled: Boolean(tag && playerQuery.data),
  });

  const catalogQuery = useQuery({
    ...brawlData.brawlers(),
    enabled: Boolean(tag),
  });

  const player = playerQuery.data?.player;
  const battles = playerQuery.data?.battles || [];
  const historyData = historyQuery.data;
  const catalogData = catalogQuery.data;
  const analyticsPages = analyticsQuery.data?.pages;
  const history = useMemo(
    () => [...(historyData || [])].sort((a, b) => a.day - b.day),
    [historyData],
  );
  const catalog = useMemo(
    () => new Map((catalogData || []).map((item) => [item.id, item])),
    [catalogData],
  );
  const analytics = analyticsPages?.[0];
  const trackedBattles = useMemo(
    () => analyticsPages?.flatMap((page) => page.battles) || [],
    [analyticsPages],
  );

  // Depend on stable primitives: the player object identity changes on every
  // background refetch, which would otherwise rewrite localStorage each poll.
  const playerTag = player?.tag;
  const playerName = player?.name;
  const playerIconId = player?.icon?.id;
  const playerTrophies = player?.trophies;
  useEffect(() => {
    if (!playerTag) return;
    rememberRecentProfile({
      tag: playerTag,
      name: playerName,
      iconId: playerIconId,
      trophies: playerTrophies,
    });
  }, [playerTag, playerName, playerIconId, playerTrophies]);

  if (player) {
    return (
      <PlayerProfilePage
        player={player}
        history={history}
        analytics={analytics}
        trackedBattles={trackedBattles}
        liveBattles={battles}
        catalog={catalog}
        analyticsLoading={analyticsQuery.isLoading}
        fetchingMore={analyticsQuery.isFetchingNextPage}
        onLoadMore={() => analyticsQuery.fetchNextPage()}
      />
    );
  }

  return (
    <Page className="flex flex-col gap-5">
      <PageHeader title={t("player.title")} />
      <PlayerSearchBox initialValue={rawTag || nameQuery} className="max-w-xl" buttonLabel={t("common.find")} />

      {!tag && !nameQuery ? (
        <EmptyState title={t("player.searchTitle")} detail={t("player.searchDetail")} />
      ) : null}
      {!tag && nameQuery && directoryQuery.isLoading ? <PageStatus tone="loading">{t("search.searching")}</PageStatus> : null}
      {!tag && directoryQuery.error ? (
        <PageStatus tone="error">
          {directoryQuery.error instanceof Error ? directoryQuery.error.message : t("player.searchFailed")}
        </PageStatus>
      ) : null}
      {!tag && directoryQuery.data ? <PlayerResults query={nameQuery} results={directoryQuery.data} /> : null}
      {tag && playerQuery.isLoading ? <PageStatus tone="loading">{t("player.loadingProfile")}</PageStatus> : null}
      {playerQuery.error ? (
        <PageStatus tone="error">{playerQuery.error instanceof Error ? playerQuery.error.message : t("player.loadFailed")}</PageStatus>
      ) : null}
    </Page>
  );
}

function PlayerProfilePage({
  player,
  history,
  analytics,
  trackedBattles,
  liveBattles,
  catalog,
  analyticsLoading,
  fetchingMore,
  onLoadMore,
}: {
  player: PlayerProfile;
  history: PlayerSnapshot[];
  analytics?: PlayerAnalytics;
  trackedBattles: PlayerBattle[];
  liveBattles: BattleLogItem[];
  catalog: Map<number, BrawlerCatalogItem>;
  analyticsLoading: boolean;
  fetchingMore: boolean;
  onLoadMore: () => void;
}) {
  const { t, number } = useI18n();
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [cardDownloadError, setCardDownloadError] = useState(false);
  async function downloadCard() {
    setDownloadingCard(true);
    setCardDownloadError(false);
    try {
      await downloadBrawlProfileCard({ player, analytics, t, number });
      recordCommunitySuccess();
    } catch {
      setCardDownloadError(true);
    } finally {
      setDownloadingCard(false);
    }
  }
  const brawlers = [...(player.brawlers || [])].sort((a, b) => b.trophies - a.trophies);
  const summary = analytics?.summaries.find((item) => item.days === 30);
  const profile = { tag: player.tag, name: player.name, iconId: player.icon?.id, trophies: player.trophies };

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${player.name} (${player.tag}) · StatsConnect Brawl Stars statistics`;
    return () => {
      document.title = previousTitle;
    };
  }, [player.name, player.tag]);

  return (
    <ProfilePage
      header={{
        name: player.name,
        tag: player.tag,
        avatar: profileIconUrl(player.icon?.id),
        game: "brawl-stars",
        group: player.club?.tag ? { name: player.club.name || player.club.tag, href: profileHref("/clubs", player.club.tag) } : undefined,
        meta: [
          ...(player.club?.tag ? [] : [t("player.notInClub")]),
          t("player.levelXp", { level: player.expLevel, xp: trophies(player.expPoints) }),
        ],
        badges: <Badge tone="positive">{t("player.liveProfile")}</Badge>,
        stats: [
          { label: t("common.trophies"), value: trophies(player.trophies), hint: t("player.best", { value: trophies(player.highestTrophies) }) },
          { label: t("common.highest"), value: trophies(player.highestTrophies) },
          { label: t("player.winRate"), value: summary ? formatPercent(summary.winRate) : "—", hint: summary ? `${summary.wins}W · ${summary.losses}L · ${summary.draws}D` : t("player.record30") },
          { label: t("player.threeWins"), value: trophies(player["3vs3Victories"] || 0) },
          { label: t("player.soloDuoWins"), value: `${trophies(player.soloVictories || 0)} / ${trophies(player.duoVictories || 0)}` },
          { label: t("common.brawlers"), value: number(brawlers.length) },
        ],
        tabs: [
          { label: t("player.performance"), href: "#performance", active: true },
          { label: t("player.ranked"), href: "#ranked" },
          { label: t("player.roster"), href: "#roster", count: number(brawlers.length) },
        ],
        tabsLabel: t("player.liveProfile"),
        trackAction: <TrackProfileButton profile={profile} />,
        shareAction: (
          <span className="flex flex-wrap gap-2">
            <Button disabled={downloadingCard} onClick={downloadCard} icon={<Download />} variant="secondary">
              {t(downloadingCard ? "common.loading" : "player.downloadCard")}
            </Button>
            <ShareProfileButton profile={profile} />
          </span>
        ),
      }}
      aside={
        <>
          {summary ? (
            <Card aria-label={t("player.record30")}>
              <CardBody>
                <FactList
                  facts={[
                    [t("player.record30"), `${summary.wins}W · ${summary.losses}L · ${summary.draws}D`],
                    [t("player.winRate"), formatPercent(summary.winRate)],
                    [t("player.netTrophies"), <span className={summary.netTrophies >= 0 ? "text-positive" : "text-negative"}>{`${summary.netTrophies > 0 ? "+" : ""}${summary.netTrophies}`}</span>],
                    [t("player.streak"), analytics ? `${analytics.streaks.current} ${analytics.streaks.currentResult} · ${analytics.streaks.longestWin}W` : "—"],
                  ]}
                />
              </CardBody>
            </Card>
          ) : null}
          <div id="ranked"><RankedPanel player={player} snapshots={history} /></div>
          {history.length ? <PlayerHistory snapshots={history} /> : <EmptyState title={t("player.noHistory")} detail={t("player.noHistoryDetail")} />}
        </>
      }
    >
      {cardDownloadError ? <PageStatus tone="error">{t("player.cardDownloadFailed")}</PageStatus> : null}
      <div id="performance">
        <PlayerAnalyticsPanel
          analytics={analytics}
          battles={trackedBattles}
          liveBattles={liveBattles}
          loading={analyticsLoading}
          fetchingMore={fetchingMore}
          onLoadMore={onLoadMore}
        />
      </div>

      <AdSenseUnit
        clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
        slotId={import.meta.env.VITE_ADSENSE_BRAWL_HOME_SLOT}
        serveAds={import.meta.env.PROD}
        className="mx-auto max-w-4xl px-4 text-muted-foreground sm:px-6"
      />

      <PlayerRoster player={player} brawlers={brawlers} catalog={catalog} />
    </ProfilePage>
  );
}

function PlayerRoster({
  player,
  brawlers,
  catalog,
}: {
  player: PlayerProfile;
  brawlers: NonNullable<PlayerProfile["brawlers"]>;
  catalog: Map<number, BrawlerCatalogItem>;
}) {
  const { t } = useI18n();
  return (
    <section id="roster" aria-labelledby="roster-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 id="roster-title" className="text-title-lg font-semibold">{t("player.roster")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("player.rosterSummary", {
            owned: brawlers.length,
            power: brawlers.filter((item) => item.power === 11).length,
            gadgets: brawlers.reduce((sum, item) => sum + (item.gadgets?.length || 0), 0),
            powers: brawlers.reduce((sum, item) => sum + (item.starPowers?.length || 0), 0),
          })}
        </p>
      </div>
      <p className="sr-only">{player.name}</p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {brawlers.map((item) => {
          const meta = catalog.get(item.id);
          return (
            <li key={item.id}>
              <Link
                to="/brawlers/$brawlerId"
                params={{ brawlerId: String(item.id) }}
                className="flex h-full items-center gap-3 rounded-card border border-border bg-card p-2.5 transition-colors hover:border-input hover:bg-secondary"
              >
                <ImageWithFallback src={brawlerBorderUrl(item.id)} fallbackSrc={brawlerPortraitUrl(item.id)} alt="" loading="lazy" className="size-11 shrink-0 rounded-md bg-secondary object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <h3 className="truncate font-semibold">{item.name}</h3>
                    <Badge>{item.power}</Badge>
                  </span>
                  <span className="block truncate text-caption text-muted-foreground">{meta?.rarity || t("player.brawler")} · {t("common.rank", { rank: item.rank })} · {t("player.best", { value: trophies(item.highestTrophies || item.trophies) })}</span>
                  <span className="block text-sm tabular-nums">{trophies(item.trophies)} <span className="text-caption text-muted-foreground">{t("common.trophies").toLocaleLowerCase()}</span></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PlayerAnalyticsPanel({
  analytics,
  battles,
  liveBattles,
  loading,
  fetchingMore,
  onLoadMore,
}: {
  analytics?: PlayerAnalytics;
  battles: PlayerBattle[];
  liveBattles: BattleLogItem[];
  loading: boolean;
  fetchingMore: boolean;
  onLoadMore: () => void;
}) {
  const { t } = useI18n();
  if (loading) return <PageStatus tone="loading">{t("player.analyticsLoading")}</PageStatus>;
  if (!analytics?.summaries.length && !liveBattles.length) {
    return <EmptyState title={t("player.noHistory")} detail={t("player.noHistoryDetail")} />;
  }
  const activity = activityDays(analytics?.activity || []);
  return (
    <section className="flex flex-col gap-4" aria-labelledby="performance-title">
      <Card flush>
        <CardHeader level={3} id="performance-title" title={t("player.performance")} />
        <Tabs defaultValue="history">
          <div className="px-4">
            <TabsList>
              <TabsTab value="history">{t("player.battleHistory")}</TabsTab>
              <TabsTab value="modes">{t("player.modes")}</TabsTab>
              <TabsTab value="brawlers">{t("common.brawlers")}</TabsTab>
              <TabsTab value="windows">{t("player.windows")}</TabsTab>
            </TabsList>
          </div>
          <TabsPanel value="history">
            {battles.length ? <BattleHistory battles={battles} /> : <LiveBattleFallback battles={liveBattles} />}
            {analytics?.hasMore ? (
              <div className="p-3">
                <Button variant="secondary" size="sm" disabled={fetchingMore} onClick={onLoadMore}>{fetchingMore ? t("player.loadingOlder") : t("player.loadOlder")}</Button>
              </div>
            ) : null}
          </TabsPanel>
          <TabsPanel value="modes">
            <PerformanceTable rows={(analytics?.modes || []).map((row) => ({ key: row.mode, label: readableMode(row.mode), ...row }))} />
          </TabsPanel>
          <TabsPanel value="brawlers">
            <PerformanceTable rows={(analytics?.brawlers || []).map((row) => ({ key: String(row.brawlerId), label: row.brawlerName, ...row }))} />
          </TabsPanel>
          <TabsPanel value="windows">
            <PerformanceTable rows={(analytics?.summaries || []).map((row) => ({ key: String(row.days), label: `${row.days} days`, ...row }))} />
          </TabsPanel>
        </Tabs>
        <p className="border-t border-border px-4 py-2 text-caption text-sc-fg-3">{t("player.performanceDetail")}</p>
      </Card>
      {analytics ? <PlayerActivityTracker analytics={analytics} activity={activity} /> : null}
    </section>
  );
}

function BattleHistory({ battles }: { battles: PlayerBattle[] }) {
  const { t, date } = useI18n();
  const columns: DataTableColumn<PlayerBattle>[] = [
    {
      key: "mode",
      header: t("player.modeMap"),
      role: "entity",
      cell: (battle) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{readableMode(battle.mode)}</span>
          <span className="block truncate text-caption text-muted-foreground">{battle.mapName || t("common.unknownMap")}</span>
        </span>
      ),
    },
    { key: "brawler", header: t("player.brawler"), role: "text", cell: (battle) => battle.brawlerName || t("common.unknown") },
    {
      key: "result",
      header: t("common.result"),
      role: "text",
      width: "120px",
      cell: (battle) => (
        <Badge tone={battle.result === "victory" || battle.rank === 1 ? "positive" : battle.result === "defeat" ? "negative" : "neutral"}>
          {battle.rank ? `#${battle.rank}` : battle.result}{battle.starPlayer ? ` · ${t("common.star")}` : ""}
        </Badge>
      ),
    },
    {
      key: "trophies",
      header: t("common.trophies"),
      role: "metric",
      primary: true,
      width: "96px",
      cell: (battle) => (
        <span className={battle.trophyChange === undefined ? "text-muted-foreground" : battle.trophyChange >= 0 ? "text-positive" : "text-negative"}>
          {battle.trophyChange === undefined ? "—" : `${battle.trophyChange > 0 ? "+" : battle.trophyChange < 0 ? "−" : ""}${Math.abs(battle.trophyChange)}`}
        </span>
      ),
    },
    { key: "date", header: t("common.date"), role: "text", width: "156px", align: "end", cell: (battle) => <span className="text-caption text-muted-foreground tabular-nums">{date(battle.battleTimestamp, { dateStyle: "short", timeStyle: "short" })}</span> },
  ];
  return (
    <DataTable
      caption={t("player.battleHistory")}
      columns={columns}
      rows={battles}
      getRowKey={(battle) => `${battle.battleTime}-${battle.mode}-${battle.brawlerId || 0}`}
      stickyHeader={false}
      expandLabel={(battle) => t("common.showDetails", { name: `${readableMode(battle.mode)} · ${battle.mapName || t("common.unknownMap")}` })}
      detailsLabel={t("common.details")}
    />
  );
}

function LiveBattleFallback({ battles }: { battles: BattleLogItem[] }) {
  const { t } = useI18n();
  return (
    <ul className="divide-y divide-border border-t border-border">
      {battles.map((item, index) => (
        <li key={`${item.battleTime}-${index}`} className="px-4 py-2.5">
          <p className="font-medium">{readableMode(item.event?.mode || item.battle?.mode)}</p>
          <p className="text-sm text-muted-foreground">{item.event?.map || t("common.unknownMap")} · {item.battle?.result || (item.battle?.rank ? t("common.rank", { rank: item.battle.rank }) : t("common.completed"))}</p>
        </li>
      ))}
    </ul>
  );
}

type PerformanceRow = { key: string; label: string; battles: number; wins: number; losses: number; draws: number; winRate: number; netTrophies: number; starPlayerRate: number };
function PerformanceTable({ rows }: { rows: PerformanceRow[] }) {
  const { t } = useI18n();
  if (!rows.length) return <div className="p-4"><EmptyState title={t("player.notEnough")} compact /></div>;
  const columns: DataTableColumn<PerformanceRow>[] = [
    { key: "label", header: t("player.group"), role: "entity", cell: (row) => <span className="font-medium">{row.label}</span>, sortValue: (row) => row.label },
    { key: "battles", header: t("common.battles"), role: "metric", primary: true, cell: (row) => row.battles, sortValue: (row) => row.battles },
    { key: "record", header: t("common.record"), role: "metric", cell: (row) => `${row.wins}-${row.losses}-${row.draws}` },
    { key: "winRate", header: t("player.winRate"), role: "metric", width: "128px", cell: (row) => <RateBar value={row.winRate / 100}>{formatPercent(row.winRate)}</RateBar>, sortValue: (row) => row.winRate },
    { key: "net", header: t("player.net"), role: "metric", cell: (row) => `${row.netTrophies > 0 ? "+" : ""}${row.netTrophies}`, sortValue: (row) => row.netTrophies },
    { key: "star", header: t("player.starRate"), role: "metric", cell: (row) => formatPercent(row.starPlayerRate), sortValue: (row) => row.starPlayerRate },
  ];
  return (
    <DataTable
      caption={t("player.performance")}
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.key}
      stickyHeader={false}
      expandLabel={(row) => t("common.showDetails", { name: row.label })}
      detailsLabel={t("common.details")}
    />
  );
}

function activityDays(rows: PlayerAnalytics["activity"]) {
  const values = new Map(rows.map((row) => [row.day, row]));
  return Array.from({ length: 90 }, (_, offset) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - (89 - offset));
    const day = date.toISOString().slice(0, 10);
    return values.get(day) || { day, battles: 0, wins: 0 };
  });
}

type ActivityDay = ReturnType<typeof activityDays>[number];

function activityWeeks(days: ActivityDay[]) {
  const firstWeekday = new Date(`${days[0]?.day}T00:00:00Z`).getUTCDay();
  const calendar: Array<ActivityDay | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...days,
  ];
  while (calendar.length % 7) calendar.push(null);
  return Array.from({ length: calendar.length / 7 }, (_, index) => calendar.slice(index * 7, index * 7 + 7));
}

function activityLevelClass(battles: number) {
  if (battles === 0) return "bg-secondary";
  if (battles < 3) return "bg-primary/25";
  if (battles < 6) return "bg-primary/50";
  if (battles < 10) return "bg-primary/75";
  return "bg-primary";
}

function PlayerActivityTracker({ analytics, activity }: { analytics: PlayerAnalytics; activity: ActivityDay[] }) {
  const { t, locale, number } = useI18n();
  const weeks = activityWeeks(activity);
  const summary = analytics.summaries.find((item) => item.days === 90) ?? analytics.summaries.at(-1);
  const dayLabels = ["", "Mon", "", "Wed", "", "Fri", ""];
  let previousMonth = "";
  const monthLabels = weeks.map((week) => {
    const day = week.find((item): item is ActivityDay => item !== null);
    if (!day) return "";
    const monthKey = day.day.slice(0, 7);
    if (monthKey === previousMonth) return "";
    previousMonth = monthKey;
    return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(`${day.day}T00:00:00Z`));
  });
  const cells = weeks.flatMap((week) => week);

  return (
    <Card>
      <CardHeader
        level={4}
        title={t("player.activity90")}
        action={<span className="text-caption text-muted-foreground">{number(summary?.battles ?? 0)} {t("common.battles").toLocaleLowerCase()} · UTC</span>}
      />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 overflow-hidden p-4">
          <div className="brawl-calendar mx-auto w-fit" aria-label={t("player.heatmapAria")}>
            <div className="mb-1.5 ml-9 flex gap-1" aria-hidden>
              {monthLabels.map((label, index) => (
                <span key={`${label}-${index}`} className="w-[var(--cell)] shrink-0 overflow-visible text-caption whitespace-nowrap text-sc-fg-3">{label}</span>
              ))}
            </div>
            <div className="flex gap-2">
              <div className="brawl-calendar-grid grid w-7 shrink-0 gap-1 text-caption text-sc-fg-3" aria-hidden>
                {dayLabels.map((label, index) => <span key={`${label}-${index}`} className="flex items-center justify-end">{label}</span>)}
              </div>
              <div className="brawl-calendar-grid grid grid-flow-col gap-1">
                {cells.map((day, index) => day ? (
                  <div
                    key={day.day}
                    title={t("player.activityTitle", { date: day.day, battles: day.battles, wins: day.wins })}
                    className={`size-[var(--cell)] rounded-[3px] ${activityLevelClass(day.battles)}`}
                  />
                ) : <span key={`empty-${index}`} className="size-[var(--cell)]" aria-hidden />)}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-1.5 text-caption text-sc-fg-3">
              <span>{t("player.activityLegend")}</span>
              {[0, 1, 4, 8, 12].map((level) => <span key={level} className={`size-3 rounded-[3px] ${activityLevelClass(level)}`} />)}
            </div>
          </div>
        </div>
        <div className="border-t border-border p-4 lg:border-t-0 lg:border-l">
          <FactList
            facts={[
              [t("common.battles"), number(summary?.battles ?? 0)],
              [t("common.record"), `${summary?.wins ?? 0}W · ${summary?.losses ?? 0}L`],
              [t("player.winRate"), formatPercent(summary?.winRate ?? 0)],
              [t("player.netTrophies"), `${(summary?.netTrophies ?? 0) > 0 ? "+" : ""}${summary?.netTrophies ?? 0}`],
            ]}
          />
          {analytics.capped ? <p className="mt-3 text-caption text-warning">{t("player.capNotice")}</p> : null}
        </div>
      </div>
    </Card>
  );
}

function RankedPanel({ player, snapshots }: { player: PlayerProfile; snapshots: PlayerSnapshot[] }) {
  const { t } = useI18n();
  const latest = snapshots.at(-1);
  const ranked = player.ranked;
  const current = ranked?.currentRank ?? latest?.rankedCurrent;
  const seasonBest = ranked?.seasonBestRank ?? latest?.rankedSeasonBest;
  const allTime = ranked?.bestRank ?? latest?.rankedBest;
  const rankedHistory = snapshots.filter((snapshot) => snapshot.rankedCurrent !== undefined);
  const peak = Math.max(1, ...rankedHistory.map((row) => row.rankedCurrent || 1));
  return (
    <Card>
      <CardHeader level={3} title={t("player.rankedProgression")} />
      <CardBody>
        <FactList
          facts={([
            [t("common.current"), ranked?.currentRankName || latest?.rankedCurrentName, current],
            [t("player.seasonBest"), ranked?.seasonBestRankName || latest?.rankedSeasonBestName, seasonBest],
            [t("player.allTimeBest"), ranked?.bestRankName || latest?.rankedBestName, allTime],
          ] as const).map(([label, name, value]) => [
            label,
            <span>
              {name || (value === undefined ? <span className="text-muted-foreground">{t("player.notExposed")}</span> : String(value))}
              {name && value !== undefined ? <span className="ml-1.5 text-caption text-sc-fg-3">{t("player.tierValue", { value })}</span> : null}
            </span>,
          ])}
        />
        {rankedHistory.length > 1 ? (
          <div className="mt-3 flex h-14 items-end gap-px">
            {rankedHistory.slice(-90).map((snapshot) => (
              <div key={snapshot.day} title={`${snapshot.day}: ${snapshot.rankedCurrentName || snapshot.rankedCurrent}`} className="min-w-0 flex-1 rounded-t-[2px] bg-info" style={{ height: `${Math.max(10, ((snapshot.rankedCurrent || 0) / peak) * 100)}%` }} />
            ))}
          </div>
        ) : <p className="mt-3 text-sm text-muted-foreground">{t("player.rankedHistoryEmpty")}</p>}
      </CardBody>
    </Card>
  );
}

function PlayerResults({ query, results }: { query: string; results: PlayerSearchResponse }) {
  const { t } = useI18n();
  if (!results.players.length) {
    return <EmptyState title={t("player.noNamed", { query })} detail={t("player.noNamedDetail")} />;
  }

  return (
    <section aria-labelledby="player-results">
      <h2 id="player-results" className="mb-3 text-title-lg font-semibold">{t("player.matching", { query })}</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {results.players.map((player) => (
          <li key={player.tag}>
            <Link
              to="/players"
              search={{ tag: `#${player.tag}` }}
              className="flex items-center gap-3 rounded-card border border-border bg-card p-3 transition-colors hover:border-input hover:bg-secondary"
            >
              <img src={profileIconUrl(player.iconId)} alt="" className="size-10 rounded-md object-contain" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{player.name}</span>
                <span className="block truncate text-caption text-muted-foreground">#{player.tag} · {player.clubName || t("common.noTrackedClub")}</span>
              </span>
              {typeof player.trophies === "number" ? <span className="text-sm tabular-nums">{trophies(player.trophies)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlayerHistory({ snapshots }: { snapshots: PlayerSnapshot[] }) {
  const { t } = useI18n();
  const first = snapshots[0];
  const latest = snapshots[snapshots.length - 1];
  const min = Math.min(...snapshots.map((snapshot) => snapshot.trophies));
  const max = Math.max(...snapshots.map((snapshot) => snapshot.trophies));
  const range = Math.max(1, max - min);
  const change = latest.trophies - first.trophies;

  return (
    <Card>
      <CardHeader
        level={3}
        title={t("player.trophyHistory")}
        action={<span className={`text-caption tabular-nums ${change >= 0 ? "text-positive" : "text-negative"}`}>{t("player.sinceFirst", { change: `${change > 0 ? "+" : ""}${trophies(change)}` })}</span>}
      />
      <CardBody>
        <div className="flex h-24 items-end gap-px rounded-control bg-sc-bg-0 p-2" aria-label={t("player.dailyHistory")}>
          {snapshots.slice(-60).map((snapshot) => (
            <div
              key={snapshot.day}
              title={`${snapshot.day}: ${trophies(snapshot.trophies)} ${t("common.trophies").toLocaleLowerCase()}`}
              className="min-w-0 flex-1 rounded-t-[2px] bg-primary/75 hover:bg-primary"
              style={{ height: `${18 + ((snapshot.trophies - min) / range) * 82}%` }}
            />
          ))}
        </div>
        <FactList
          className="mt-3"
          facts={[
            [t("player.trackedDays"), String(snapshots.length)],
            [t("player.currentTrophies"), trophies(latest.trophies)],
            [t("player.highestRecorded"), trophies(max)],
            [t("player.power11"), String(latest.power11Count)],
          ]}
        />
      </CardBody>
    </Card>
  );
}

/** Label/value rows for a narrow column: denser than StatCards, still tabular. */
function FactList({ facts, className }: { facts: ReadonlyArray<readonly [ReactNode, ReactNode]>; className?: string }) {
  return (
    <dl className={`flex flex-col divide-y divide-border ${className ?? ""}`}>
      {facts.map(([label, value], index) => (
        <div key={index} className="flex items-baseline justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
          <dt className="text-label uppercase text-muted-foreground">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
