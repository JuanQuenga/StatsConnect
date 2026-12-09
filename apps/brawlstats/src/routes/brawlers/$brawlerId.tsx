import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useState } from "react";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import {
  Badge,
  Card,
  Notice,
  CardBody,
  CardHeader,
  FilterBar,
  LeaderboardTable,
  Page,
  RateBar,
  Select,
  StatCard,
  StatGrid,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@statsconnect/site-ui";
import { profileHref } from "@/components/shell/RouterLink";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { brawlerBorderUrl, brawlerHeroArtwork, mapImageUrl, profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { formatPercent, trophies } from "@/lib/format";
import { useI18n, type Translator } from "@/lib/i18n";
import type { BrawlerMetaResponse, CatalogAbility, MapListItem, MetaDailyPoint, MetaTrendWindow } from "@/lib/types";

const BrawlerModelViewer = lazy(() =>
  import("@/components/BrawlerModelViewer").then((module) => ({ default: module.BrawlerModelViewer })),
);
import type { TrophyBucket } from "@/lib/meta";
import { AdSenseUnit } from "@statsconnect/monetization";
import { BrawlPageMetadata } from "@/components/BrawlPageMetadata";
import { brawlerPageCopy } from "../../../../../shared/brawl-page-content";

export const Route = createFileRoute("/brawlers/$brawlerId")({ component: BrawlerDetailPage });

const trophyBuckets: TrophyBucket[] = ["all", "0-499", "500-999", "1000+"];

function BrawlerDetailPage() {
  const { t, date } = useI18n();
  const { brawlerId: rawId } = Route.useParams();
  const brawlerId = Number(rawId);
  const [bucket, setBucket] = useState<TrophyBucket>("all");
  const [trendWindow, setTrendWindow] = useState<MetaTrendWindow>("30");
  const [region, setRegion] = useState("global");
  const [activeTab, setActiveTab] = useState("meta");
  const catalogQuery = useQuery(brawlData.brawlers());
  const mapsQuery = useQuery(brawlData.maps());
  const metaQuery = useQuery({
    ...brawlData.brawlerMeta(brawlerId, bucket),
    enabled: (activeTab === "teams" || activeTab === "history") && Number.isInteger(brawlerId) && brawlerId > 0,
  });
  const trendQuery = useQuery({
    ...brawlData.metaTrends(bucket, trendWindow, brawlerId),
    enabled: Number.isInteger(brawlerId) && brawlerId > 0,
  });
  const rankingQuery = useQuery({
    ...brawlData.rankingBrawlers(region, brawlerId, 50),
    enabled: activeTab === "rankings" && Number.isInteger(brawlerId) && brawlerId > 0,
  });
  const brawler = catalogQuery.data?.find((item) => item.id === brawlerId);
  const heroArtwork = brawler ? brawlerHeroArtwork(brawler.id) : undefined;
  const maps = useMemo(() => new Map((mapsQuery.data || []).map((map) => [map.id, map])), [mapsQuery.data]);
  const eligibleMaps = useMemo(() => (trendQuery.data?.current.stats || []).filter((row) => row.picks >= (trendQuery.data?.minPicks || 25)), [trendQuery.data]);
  const bestMaps = useMemo(() => [...eligibleMaps].sort((a, b) => b.winRate - a.winRate || b.picks - a.picks).slice(0, 8), [eligibleMaps]);
  const worstMaps = useMemo(() => [...eligibleMaps].sort((a, b) => a.winRate - b.winRate || b.picks - a.picks).slice(0, 8), [eligibleMaps]);
  const modes = useMemo(() => {
    const result = new Map<string, { name: string; wins: number; losses: number; picks: number }>();
    for (const stat of trendQuery.data?.current.stats || []) {
      const map = maps.get(stat.mapId);
      const key = String(map?.gameMode?.id || "unknown");
      const row = result.get(key) || { name: map?.gameMode?.name || t("meta.unknownMode"), wins: 0, losses: 0, picks: 0 };
      row.wins += stat.wins;
      row.losses += stat.losses;
      row.picks += stat.picks;
      result.set(key, row);
    }
    return [...result.values()].map((row) => ({ ...row, winRate: row.wins + row.losses ? (row.wins / (row.wins + row.losses)) * 100 : 0 })).filter((row) => row.picks >= (trendQuery.data?.minPicks || 25)).sort((a, b) => b.winRate - a.winRate);
  }, [maps, t, trendQuery.data]);
  const synergies = useMemo(() => {
    const partners = new Map<number, { wins: number; losses: number; picks: number }>();
    for (const team of metaQuery.data?.teams || []) {
      for (const id of team.brawlerIds) {
        if (id === brawlerId) continue;
        const row = partners.get(id) || { wins: 0, losses: 0, picks: 0 };
        row.wins += team.wins;
        row.losses += team.losses;
        row.picks += team.picks;
        partners.set(id, row);
      }
    }
    return [...partners.entries()].map(([id, row]) => ({ id, ...row, winRate: row.wins + row.losses ? (row.wins / (row.wins + row.losses)) * 100 : 0 })).filter((row) => row.picks >= 5).sort((a, b) => b.winRate - a.winRate || b.picks - a.picks).slice(0, 12);
  }, [brawlerId, metaQuery.data]);
  const matchups = useMemo(() => {
    const opponents = new Map<number, { wins: number; losses: number; picks: number }>();
    for (const matchup of trendQuery.data?.currentMatchups || []) {
      const row = opponents.get(matchup.opponentBrawlerId) || { wins: 0, losses: 0, picks: 0 };
      row.wins += matchup.wins;
      row.losses += matchup.losses;
      row.picks += matchup.picks;
      opponents.set(matchup.opponentBrawlerId, row);
    }
    return [...opponents.entries()]
      .map(([id, row]) => ({ id, ...row, winRate: row.wins + row.losses ? (row.wins / (row.wins + row.losses)) * 100 : 0 }))
      .filter((row) => row.picks >= 10);
  }, [trendQuery.data?.currentMatchups]);
  const counters = useMemo(() => [...matchups].sort((a, b) => b.winRate - a.winRate || b.picks - a.picks).slice(0, 10), [matchups]);
  const weaknesses = useMemo(() => [...matchups].sort((a, b) => a.winRate - b.winRate || b.picks - a.picks).slice(0, 10), [matchups]);
  const catalog = useMemo(() => new Map((catalogQuery.data || []).map((item) => [item.id, item])), [catalogQuery.data]);
  const currentTotals = useMemo(() => periodTotals(trendQuery.data?.current.stats || []), [trendQuery.data?.current.stats]);
  const previousTotals = useMemo(() => periodTotals(trendQuery.data?.previous?.stats || []), [trendQuery.data?.previous?.stats]);
  const loading = catalogQuery.isLoading || trendQuery.isLoading || mapsQuery.isLoading;

  const formatDate = (value?: number | null) => value ? date(value, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";

  if (!Number.isInteger(brawlerId) || brawlerId <= 0) return <Page><EmptyState title={t("brawler.invalidId")} /></Page>;
  const regions = [[t("brawler.global"), "global"], ["US", "us"], ["GB", "gb"], ["DE", "de"], ["BR", "br"], ["JP", "jp"], ["KR", "kr"]] as const;
  return (
    <Page className="flex flex-col gap-4">
      {loading ? <PageStatus tone="loading">{t("brawler.loading")}</PageStatus> : null}
      {catalogQuery.error || metaQuery.error || trendQuery.error || mapsQuery.error ? <PageStatus tone="error">{t("brawler.loadFailed")}</PageStatus> : null}
      {!loading && !brawler ? <EmptyState title={t("brawler.notFound")} detail={t("brawler.notFoundDetail")} /> : null}
      {brawler ? (
        <>
          <BrawlPageMetadata {...brawlerPageCopy(brawler)} />
          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" aria-labelledby="brawler-name">
            <div className="flex flex-col justify-end gap-4 rounded-hero border border-border bg-[var(--sc-ambient)] p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge pill><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: brawler.color }} aria-hidden />{brawler.rarity}</Badge>
                <Badge pill>{brawler.role}</Badge>
              </div>
              <h1 id="brawler-name" className="font-display text-display-xl uppercase">{brawler.name}</h1>
              <p className="max-w-xl text-body-lg text-sc-fg-2">{brawler.description}</p>
              <KitPreview gadgets={brawler.gadgets} starPowers={brawler.starPowers} t={t} />
            </div>
            <div className="brawl-stage relative overflow-hidden rounded-hero border border-border">
              {heroArtwork ? (
                <Suspense
                  fallback={
                    <ImageWithFallback
                      src={heroArtwork.src}
                      fallbackSrc={heroArtwork.fallbackSrc}
                      alt={brawler.name}
                      className="mx-auto h-[320px] w-auto object-contain md:h-[460px]"
                    />
                  }
                >
                  <BrawlerModelViewer
                    key={brawler.id}
                    brawlerId={brawler.id}
                    alt={brawler.name}
                    artworkSrc={heroArtwork.src}
                    artworkMaxWidth={heroArtwork.artworkMaxWidth}
                    fallbackSrc={heroArtwork.fallbackSrc}
                    artworkKind={heroArtwork.kind}
                    className="h-[320px] md:h-[460px]"
                  />
                </Suspense>
              ) : null}
            </div>
          </section>

          <AdSenseUnit
            clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
            slotId={import.meta.env.VITE_ADSENSE_BRAWL_HOME_SLOT}
            serveAds={import.meta.env.PROD}
            className="mx-auto max-w-4xl px-4 text-muted-foreground sm:px-6"
          />

          <FilterBar
            label={t("brawler.windowWinRate")}
            filters={
              <>
                <Select
                  size="sm"
                  label={t("common.trophies")}
                  showLabel={false}
                  value={bucket}
                  onValueChange={setBucket}
                  options={trophyBuckets.map((value) => ({ value, label: value === "all" ? t("common.allTrophies") : t("common.trophyRange", { range: value }) }))}
                />
                <Select
                  size="sm"
                  label={t("brawler.allTracked")}
                  showLabel={false}
                  value={trendWindow}
                  onValueChange={setTrendWindow}
                  options={(["7", "30", "90", "all"] as const).map((value) => ({ value, label: value === "all" ? t("brawler.allTracked") : t("brawler.days", { count: value }) }))}
                />
              </>
            }
          />

          {trendQuery.data && !trendQuery.data.coverageStartAt ? <CoverageNote title={t("brawler.coverageNotStarted")} detail={t("brawler.coverageNotStartedDetail")} /> : null}
          {trendQuery.data?.coverageStartAt ? <CoverageNote title={t("brawler.coverageStarts", { date: formatDate(trendQuery.data.coverageStartAt) })} detail={`${t(trendQuery.data.currentCoverageComplete ? "brawler.coverageComplete" : "brawler.coveragePartial")} ${t(trendQuery.data.comparisonReady ? "brawler.comparisonReady" : "brawler.comparisonPartial")}`} /> : null}

          <StatGrid columns={4}>
            <StatCard label={t("brawler.windowWinRate")} value={formatPercent(currentTotals.winRate)} hint={t("brawler.vsPrevious", { delta: deltaPercent(currentTotals.winRate, previousTotals.winRate, Boolean(trendQuery.data?.previous?.sampleSize), t) })} />
            <StatCard label={t("brawler.windowPicks")} value={trophies(currentTotals.picks)} hint={t("brawler.vsPrevious", { delta: deltaNumber(currentTotals.picks, previousTotals.picks, Boolean(trendQuery.data?.previous?.sampleSize), t) })} />
            <StatCard label={t("meta.starRate")} value={formatPercent(currentTotals.starRate)} hint={t("brawler.vsPrevious", { delta: deltaPercent(currentTotals.starRate, previousTotals.starRate, Boolean(trendQuery.data?.previous?.sampleSize), t) })} />
            <StatCard label={t("brawler.qualifiedMaps")} value={String(eligibleMaps.length)} hint={t("brawler.qualifiedDetail", { minimum: trendQuery.data?.minPicks || 25, window: windowLabel(trendWindow, t) })} />
          </StatGrid>

          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(String(value))}>
            <TabsList>
              <TabsTab value="meta">{t("brawler.mapsModes")}</TabsTab>
              <TabsTab value="loadout">{t("brawler.completeLoadout")}</TabsTab>
              <TabsTab value="teams">{t("brawler.teamsSynergies")}</TabsTab>
              <TabsTab value="rankings">{t("nav.leaderboards")}</TabsTab>
              <TabsTab value="history">{t("brawler.historyEvidence")}</TabsTab>
            </TabsList>
            <TabsPanel value="meta" className="flex flex-col gap-5 pt-4">
              <p className="text-sm text-muted-foreground">{t("brawler.windowDataDetail", { window: windowLabel(trendWindow, t).toLocaleLowerCase() })}</p>
              <div className="grid gap-4 lg:grid-cols-2">
                <MapList title={t("brawler.bestMaps")} rows={bestMaps} maps={maps} t={t} />
                <MapList title={t("brawler.hardestMaps")} rows={worstMaps} maps={maps} t={t} reverse />
              </div>
              <section>
                <SectionTitle>{t("brawler.modePerformance")}</SectionTitle>
                {modes.length ? (
                  <StatGrid>
                    {modes.map((mode) => <StatCard key={mode.name} label={mode.name} value={formatPercent(mode.winRate)} hint={t("brawlers.picks", { count: trophies(mode.picks) })} />)}
                  </StatGrid>
                ) : <EmptyState title={t("brawler.noModes")} />}
              </section>
            </TabsPanel>
            <TabsPanel value="loadout" className="flex flex-col gap-5 pt-4">
              <div className="grid gap-4 lg:grid-cols-2"><AbilityGroup title={t("brawler.gadgets")} abilities={brawler.gadgets} /><AbilityGroup title={t("brawler.starPowers")} abilities={brawler.starPowers} /></div>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                <CoverageCard title={t("brawler.gears")} detail={t("brawler.gearsDetail")} />
                <CoverageCard title={t("brawler.hypercharge")} detail={t("brawler.hyperchargeDetail")} />
                <CoverageCard title={t("brawler.buffies")} detail={t("brawler.buffiesDetail")} />
                <CoverageCard title={t("brawler.skinsPins")} detail={t("brawler.skinsPinsDetail")} />
              </div>
              <CoverageCard title={t("brawler.buildPerformance")} detail={t("brawler.buildPerformanceDetail")} />
            </TabsPanel>
            <TabsPanel value="teams" className="flex flex-col gap-5 pt-4">
              <section>
                <SectionTitle>{t("brawler.bestPartners")}</SectionTitle>
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {synergies.map((row) => (
                    <li key={row.id}>
                      <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(row.id) }} className={rowLinkClass}>
                        <img src={brawlerBorderUrl(row.id)} alt="" className="size-10 rounded-md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{catalog.get(row.id)?.name || t("brawler.named", { id: row.id })}</p>
                          <p className="text-caption text-muted-foreground">{t("brawler.teamSamples", { count: trophies(row.picks) })}</p>
                        </div>
                        <RateBar value={row.winRate / 100}>{formatPercent(row.winRate)}</RateBar>
                      </Link>
                    </li>
                  ))}
                </ul>
                {!synergies.length ? <EmptyState title={t("brawler.noPairings")} /> : null}
              </section>
              <section>
                <SectionTitle>{t("brawler.topTeams")}</SectionTitle>
                <ul className="grid gap-2 lg:grid-cols-2">
                  {(metaQuery.data?.teams || []).filter((team) => team.picks >= 5).slice(0, 12).map((team) => (
                    <li key={`${team.mapId}-${team.brawlerIds.join("-")}`} className="flex items-center gap-3 rounded-card border border-border bg-card p-3">
                      <div className="flex shrink-0 -space-x-2">{team.brawlerIds.map((id) => <img key={id} src={brawlerBorderUrl(id)} alt={catalog.get(id)?.name || t("meta.brawler")} className="size-9 rounded-md border-2 border-card" />)}</div>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{team.brawlerIds.map((id) => catalog.get(id)?.name || id).join(" · ")}</p>
                        <p className="text-caption text-muted-foreground">{t("brawler.teamSummary", { rate: formatPercent(team.winRate), games: trophies(team.picks), map: maps.get(team.mapId)?.name || t("brawler.mapNamed", { id: team.mapId }) })}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <SectionTitle>{t("brawler.countersWeaknesses")}</SectionTitle>
                <p className="mb-3 text-sm text-muted-foreground">{t("brawler.headToHeadEvidence", { window: windowLabel(trendWindow, t).toLocaleLowerCase() })}{trendQuery.data?.matchupCapped ? ` ${t("brawler.matchupCap", { count: trophies(trendQuery.data.matchupRowLimit) })}` : ""}</p>
                {matchups.length ? (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <MatchupList title={t("brawler.performsWell", { name: brawler.name })} rows={counters} catalog={catalog} tone="positive" t={t} />
                    <MatchupList title={t("brawler.hardestOpponents", { name: brawler.name })} rows={weaknesses} catalog={catalog} tone="negative" t={t} />
                  </div>
                ) : <EmptyState title={t("brawler.counterPending")} detail={t("brawler.counterPendingDetail")} />}
              </section>
            </TabsPanel>
            <TabsPanel value="rankings" className="flex flex-col gap-3 pt-4">
              <FilterBar
                label={t("nav.leaderboards")}
                filters={<Select size="sm" label={t("leaderboard.region")} value={region} onValueChange={setRegion} options={regions.map(([label, code]) => ({ value: code, label }))} />}
              />
              <LeaderboardTable
                caption={`${brawler.name} · ${t("nav.leaderboards")}`}
                rows={rankingQuery.data || []}
                loading={rankingQuery.isLoading}
                getRowKey={(player) => player.tag}
                getRank={(player) => (rankingQuery.data || []).indexOf(player) + 1}
                entityHeader={t("common.player")}
                entity={(player) => ({ name: player.name, sub: player.tag, icon: profileIconUrl(player.icon?.id), href: profileHref("/players", player.tag) })}
                metrics={[{ key: "trophies", header: t("common.trophies"), value: (player) => player.trophies, format: (value) => trophies(value), primary: true }]}
                empty={t("leaderboard.empty")}
                expandLabel={(player) => t("common.showDetails", { name: player.name })}
                detailsLabel={t("common.details")}
              />
            </TabsPanel>
            <TabsPanel value="history" className="flex flex-col gap-4 pt-4">
              <BrawlerTrendChart points={trendQuery.data?.current.days || []} />
              <div className="grid gap-3 md:grid-cols-2">
                <CoverageCard title={t("brawler.periodComparison")} detail={trendQuery.data?.previous ? t(trendQuery.data.comparisonReady ? "brawler.periodReady" : "brawler.periodPartial", { currentStart: formatDate(trendQuery.data.current.startAt), currentEnd: formatDate(trendQuery.data.current.endAt), previousStart: formatDate(trendQuery.data.previous.startAt), previousEnd: formatDate(trendQuery.data.previous.endAt) }) : t("brawler.noPreviousPeriod")} />
                <CoverageCard title={t("brawler.balanceHistory")} detail={t("brawler.balanceHistoryDetail", { version: brawler.version || t("common.unknown") })} />
                {(metaQuery.data?.limitations || []).map((_, index) => <CoverageCard key={index} title={t("brawler.evidenceLimitation")} detail={t(index === 0 ? "brawler.buildLimitation" : "brawler.counterLimitation")} />)}
              </div>
            </TabsPanel>
          </Tabs>
        </>
      ) : null}
    </Page>
  );
}

const rowLinkClass = "flex items-center gap-3 rounded-card border border-border bg-card p-2.5 transition-colors hover:border-input hover:bg-secondary";

function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-3 text-title font-semibold">{children}</h2>;
}

function CoverageNote({ title, detail }: { title: string; detail: string }) {
  return <Notice tone="info" title={title}>{detail}</Notice>;
}

function BrawlerTrendChart({ points }: { points: MetaDailyPoint[] }) {
  const { t, date } = useI18n();
  if (!points.length) return <EmptyState title={t("brawler.noDailyTrend")} detail={t("brawler.noDailyTrendDetail")} />;
  const maxPicks = Math.max(1, ...points.map((point) => point.picks));
  return (
    <Card>
      <CardHeader level={2} title={t("brawler.dailyWinRate")} action={<span className="text-caption text-sc-fg-3">{t("brawler.opacityDetail")}</span>} />
      <CardBody>
        <div className="flex h-48 items-end gap-1 overflow-x-auto border-b border-border pb-6" aria-label={t("brawler.trendAria")}>
          {points.map((point, index) => (
            <div key={point.day} className="group relative flex h-full min-w-4 flex-1 items-end" title={t("brawler.trendPoint", { date: date(point.day, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }), rate: formatPercent(point.winRate), picks: trophies(point.picks) })}>
              <div className="w-full rounded-t-[2px] bg-chart-1" style={{ height: `${Math.max(3, point.winRate)}%`, opacity: 0.45 + (point.picks / maxPicks) * 0.55 }} />
              {index === 0 || index === points.length - 1 || (points.length > 14 && index % Math.ceil(points.length / 7) === 0) ? <span className="absolute top-full mt-1.5 text-caption whitespace-nowrap text-sc-fg-3">{date(point.day, { month: "short", day: "numeric", timeZone: "UTC" })}</span> : null}
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

function MapList({ title, rows, maps, t, reverse = false }: { title: string; rows: BrawlerMetaResponse["stats"]; maps: Map<number, MapListItem>; t: Translator; reverse?: boolean }) {
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <ol className="flex flex-col gap-2">
        {rows.map((row, index) => {
          const map = maps.get(row.mapId);
          return (
            <li key={row.mapId}>
              <Link to="/maps/$mapId" params={{ mapId: String(row.mapId) }} className={rowLinkClass}>
                <span className="w-5 text-center text-caption text-sc-fg-3 tabular-nums">{index + 1}</span>
                <img src={map?.imageUrl || mapImageUrl(row.mapId)} alt="" className="h-9 w-7 rounded-badge bg-secondary object-cover" />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate font-medium">{map?.name || t("brawler.mapNamed", { id: row.mapId })}</strong>
                  <span className="text-caption text-muted-foreground">{map?.gameMode?.name || t("meta.unknownMode")} · {t("brawlers.picks", { count: trophies(row.picks) })}</span>
                </span>
                <span className={`tabular-nums ${reverse ? "text-negative" : "text-positive"}`}>{formatPercent(row.winRate)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      {!rows.length ? <EmptyState title={t("brawler.notEnoughMaps")} /> : null}
    </section>
  );
}

function AbilityGroup({ title, abilities }: { title: string; abilities: CatalogAbility[] }) {
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <ul className="flex flex-col gap-2">
        {abilities.map((ability) => (
          <li key={ability.id} className="flex items-start gap-3 rounded-card border border-border bg-card p-3">
            {ability.imageUrl ? <img src={ability.imageUrl} alt="" className="size-12 rounded-md bg-secondary p-1" /> : null}
            <div>
              <h3 className="font-medium">{ability.name}</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">{ability.description}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CoverageCard({ title, detail }: { title: string; detail: string }) {
  return (
    <Card>
      <CardBody>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
      </CardBody>
    </Card>
  );
}

function periodTotals(rows: BrawlerMetaResponse["stats"]) {
  const totals = rows.reduce((result, row) => ({ wins: result.wins + row.wins, losses: result.losses + row.losses, picks: result.picks + row.picks, starPlayer: result.starPlayer + row.starPlayer }), { wins: 0, losses: 0, picks: 0, starPlayer: 0 });
  const decided = totals.wins + totals.losses;
  return { ...totals, winRate: decided ? (totals.wins / decided) * 100 : 0, starRate: totals.picks ? (totals.starPlayer / totals.picks) * 100 : 0 };
}

function deltaPercent(current: number, previous: number, available: boolean, t: Translator) { if (!available) return t("brawler.noPriorSamples"); const delta = current - previous; return `${delta > 0 ? "+" : ""}${delta.toFixed(1)}pp`; }
function deltaNumber(current: number, previous: number, available: boolean, t: Translator) { if (!available) return t("brawler.noPriorSamples"); const delta = current - previous; return `${delta > 0 ? "+" : ""}${trophies(delta)}`; }
function windowLabel(value: MetaTrendWindow, t: Translator) { return value === "all" ? t("meta.allTrackedDays") : t("meta.lastDays", { count: value }); }

function MatchupList({
  title,
  rows,
  catalog,
  tone,
  t,
}: {
  title: string;
  rows: Array<{ id: number; wins: number; losses: number; picks: number; winRate: number }>;
  catalog: Map<number, { name: string }>;
  tone: "positive" | "negative";
  t: Translator;
}) {
  return (
    <div>
      <h3 className="mb-2 text-label uppercase text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.id}>
            <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(row.id) }} className={rowLinkClass}>
              <img src={brawlerBorderUrl(row.id)} alt="" className="size-9 rounded-md" />
              <span className="min-w-0 flex-1">
                <strong className="block truncate font-medium">{catalog.get(row.id)?.name || t("brawler.named", { id: row.id })}</strong>
                <span className="text-caption text-muted-foreground">{t("brawler.headSamples", { count: trophies(row.picks) })}</span>
              </span>
              <span className={`tabular-nums ${tone === "positive" ? "text-positive" : "text-negative"}`}>{formatPercent(row.winRate)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Gadget and star power icons under the hero copy; details live in the Loadout tab. */
function KitPreview({ gadgets, starPowers, t }: { gadgets: CatalogAbility[]; starPowers: CatalogAbility[]; t: Translator }) {
  const groups = [
    { title: t("brawler.gadgets"), abilities: gadgets.filter((ability) => ability.released !== false) },
    { title: t("brawler.starPowers"), abilities: starPowers.filter((ability) => ability.released !== false) },
  ].filter((group) => group.abilities.length);
  if (!groups.length) return null;
  return (
    <dl className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.title}>
          <dt className="mb-1.5 text-label uppercase text-muted-foreground">{group.title}</dt>
          <dd className="flex flex-wrap gap-1.5">
            {group.abilities.map((ability) => (
              <span key={ability.id} className="sc-chip" title={`${ability.name}: ${ability.description}`}>
                {ability.imageUrl ? <img src={ability.imageUrl} alt="" loading="lazy" className="size-5 object-contain" /> : null}
                <span className="sc-chip__name">{ability.name}</span>
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
