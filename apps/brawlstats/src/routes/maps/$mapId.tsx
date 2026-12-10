import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Badge, Card, CardBody, DataTable, FilterBar, Page, PageHeader, RateBar, Select, StatCard, StatGrid as ShellStatGrid, Tabs, TabsList, TabsPanel, TabsTab, rateScale, type DataTableColumn } from "@statsconnect/site-ui";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { brawlerBorderUrl, mapImageUrl } from "@/lib/artwork";
import { eventModeColor } from "@/lib/content-colors";
import { brawlData } from "@/lib/game-data";
import { formatPercent, MIN_META_PICKS, trophies } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { MapDetailResponse } from "@/lib/types";

export const Route = createFileRoute("/maps/$mapId")({
  component: MapDetailPage,
});

type TrophyFilter = "all" | "0-499" | "500-999" | "1000+";

function MapDetailPage() {
  const { t } = useI18n();
  const { mapId } = Route.useParams();
  const [trophyFilter, setTrophyFilter] = useState<TrophyFilter>("all");

  const detailQuery = useQuery({
    ...brawlData.map(mapId, trophyFilter),
  });
  const catalogQuery = useQuery(brawlData.brawlers());
  const mapsQuery = useQuery(brawlData.maps());

  const map = detailQuery.data?.map;
  const stats = detailQuery.data?.stats || [];
  const teams = detailQuery.data?.teams || [];
  const sampleSize = detailQuery.data?.sampleSize || 0;
  const minPicks = detailQuery.data?.minPicks || MIN_META_PICKS;
  const catalog = useMemo(() => new Map((catalogQuery.data || []).map((b) => [b.id, b])), [catalogQuery.data]);

  const ranked = useMemo(() => {
    const eligible = stats.filter((s) => s.picks >= minPicks);
    const byWin = [...eligible].sort((a, b) => b.winRate - a.winRate || b.picks - a.picks);
    const byUse = [...eligible].sort((a, b) => b.useRate - a.useRate || b.winRate - a.winRate);
    const medianWin = byWin[Math.floor(byWin.length / 2)]?.winRate ?? 50;
    const medianUse = byUse[Math.floor(byUse.length / 2)]?.useRate ?? 1;
    const bestPicks = byWin.filter((s) => s.winRate >= medianWin && s.useRate >= medianUse).slice(0, 30);
    const winners = byWin.slice(0, 30);
    const mostUsed = byUse.slice(0, 30);
    const notRecommended = [...eligible]
      .filter((s) => s.winRate < medianWin && s.useRate < medianUse)
      .sort((a, b) => a.winRate - b.winRate)
      .slice(0, 30);
    const probabilities = eligible.map((item) => item.useRate / 100).filter((value) => value > 0);
    const entropy = -probabilities.reduce((sum, value) => sum + value * Math.log(value), 0);
    const diversity = probabilities.length > 1 ? (entropy / Math.log(probabilities.length)) * 100 : 0;
    const top5Share = byUse.slice(0, 5).reduce((sum, item) => sum + item.useRate, 0);
    const sleeper = byWin.find((item) => item.useRate < medianUse);
    return { bestPicks, winners, mostUsed, notRecommended, eligible, diversity, top5Share, sleeper };
  }, [stats, minPicks]);

  const eligibleTeams = useMemo(
    () => [...teams].filter((team) => team.picks >= 5).sort((a, b) => b.winRate - a.winRate || b.picks - a.picks).slice(0, 24),
    [teams],
  );

  const related = useMemo(() => {
    if (!map?.gameMode?.id) return [];
    return (mapsQuery.data || [])
      .filter((item) => item.gameMode?.id === map.gameMode?.id && item.id !== map.id && !item.disabled)
      .slice(0, 6);
  }, [mapsQuery.data, map]);

  return (
    <Page className="flex flex-col gap-5">
      {detailQuery.isLoading ? <PageStatus tone="loading">{t("maps.loadingMeta")}</PageStatus> : null}
      {detailQuery.error ? (
        <PageStatus tone="error">
          {detailQuery.error instanceof Error ? detailQuery.error.message : t("maps.loadMapFailed")}
        </PageStatus>
      ) : null}

      {map ? (
        <>
          {/* The whole map stays in view (sticky on wide screens) while the
              stats scroll beside it; tap it to open the full-size image. */}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
            <aside className="lg:sticky lg:top-[calc(var(--sc-sticky-top)+16px)]">
              <a
                href={map.imageUrl || mapImageUrl(map.id)}
                target="_blank"
                rel="noreferrer"
                className="group relative block overflow-hidden rounded-hero border border-border bg-sc-bg-1 p-2"
                aria-label={`${map.name}: open the full-size map`}
              >
                <ImageWithFallback
                  src={map.imageUrl || mapImageUrl(map.id)}
                  fallbackSrc={mapImageUrl(map.id)}
                  alt={`${map.name} map layout`}
                  className="mx-auto block h-auto max-h-[45vh] w-full rounded-card object-contain lg:max-h-[72vh]"
                />
                <span className="absolute right-4 bottom-4 rounded-pill border border-input bg-popover px-2.5 py-1 text-caption font-semibold opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100">Open full size</span>
              </a>
            </aside>

            <div className="flex min-w-0 flex-col gap-4">
              <PageHeader
                eyebrow={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: map.gameMode?.color || eventModeColor(null) }} aria-hidden />{map.gameMode?.name || t("common.mode")}</span>
                    {map.disabled ? <Badge>{t("common.disabled")}</Badge> : null}
                    {map.new ? <Badge tone="accent">{t("common.new")}</Badge> : null}
                  </span>
                }
                title={map.name}
                description={t("maps.sampleSummary", { samples: trophies(sampleSize), minimum: minPicks })}
              />

              <FilterBar
                label={t("common.trophies")}
                filters={
                  <Select
                    size="sm"
                    label={t("common.trophies")}
                    showLabel={false}
                    value={trophyFilter}
                    onValueChange={setTrophyFilter}
                    options={(["all", "0-499", "500-999", "1000+"] as const).map((bucket) => ({ value: bucket, label: bucket === "all" ? t("common.allTrophies") : t("common.trophyRange", { range: bucket }) }))}
                  />
                }
              />

              {!ranked.eligible.length ? (
                <EmptyState title={t("maps.notEnough")} detail={t("maps.minimumDetail", { minimum: minPicks })} />
              ) : (
                <Tabs defaultValue="best">
                  <TabsList>
                    <TabsTab value="best">{t("maps.bestPicks")}</TabsTab>
                    <TabsTab value="winners">{t("maps.winners")}</TabsTab>
                    <TabsTab value="used">{t("maps.mostUsed")}</TabsTab>
                    <TabsTab value="avoid">{t("maps.avoid")}</TabsTab>
                    <TabsTab value="teams">{t("maps.topTeams")}</TabsTab>
                    <TabsTab value="overview">{t("maps.overview")}</TabsTab>
                  </TabsList>
                  <TabsPanel value="best" className="pt-3"><StatGrid rows={ranked.bestPicks} catalog={catalog} caption={t("maps.bestPicks")} /></TabsPanel>
                  <TabsPanel value="winners" className="pt-3"><StatGrid rows={ranked.winners} catalog={catalog} caption={t("maps.winners")} /></TabsPanel>
                  <TabsPanel value="used" className="pt-3"><StatGrid rows={ranked.mostUsed} catalog={catalog} caption={t("maps.mostUsed")} /></TabsPanel>
                  <TabsPanel value="avoid" className="pt-3"><StatGrid rows={ranked.notRecommended} catalog={catalog} caption={t("maps.avoid")} /></TabsPanel>
                  <TabsPanel value="teams" className="pt-3"><TeamGrid rows={eligibleTeams} catalog={catalog} /></TabsPanel>
                  <TabsPanel value="overview" className="pt-3">
                    <ShellStatGrid columns={3}>
                      <StatSummary label={t("player.winRate")} median={median(ranked.eligible.map((s) => s.winRate))} avg={avg(ranked.eligible.map((s) => s.winRate))} />
                      <StatSummary label={t("maps.useRate")} median={median(ranked.eligible.map((s) => s.useRate))} avg={avg(ranked.eligible.map((s) => s.useRate))} />
                      <StatSummary
                        label={t("maps.starRate")}
                        median={median(ranked.eligible.map((s) => (s.picks ? (s.starPlayer / s.picks) * 100 : 0)))}
                        avg={avg(ranked.eligible.map((s) => (s.picks ? (s.starPlayer / s.picks) * 100 : 0)))}
                      />
                      <StatCard label={t("maps.diversity")} value={formatPercent(ranked.diversity)} hint={t("maps.pickSpread")} />
                      <StatCard label={t("maps.topShare")} value={formatPercent(ranked.top5Share)} hint={t("maps.concentration")} />
                      <StatCard
                        label={t("maps.sleeper")}
                        value={ranked.sleeper ? catalog.get(ranked.sleeper.brawlerId)?.name || `#${ranked.sleeper.brawlerId}` : "—"}
                        hint={ranked.sleeper ? t("maps.sleeperDetail", { win: formatPercent(ranked.sleeper.winRate), use: formatPercent(ranked.sleeper.useRate) }) : t("maps.moreData")}
                      />
                    </ShellStatGrid>
                    <p className="mt-3 text-caption text-sc-fg-3">
                      {t("maps.confidence", { level: t(sampleSize >= 2_000 ? "maps.confidenceHigh" : sampleSize >= 500 ? "maps.confidenceMedium" : "maps.confidenceEarly") })}
                    </p>
                  </TabsPanel>
                </Tabs>
              )}
            </div>
          </div>

          {related.length ? (
            <section aria-labelledby="map-related">
              <h2 id="map-related" className="mb-3 text-title-lg font-semibold">{t("maps.moreMode", { mode: map.gameMode?.name || t("common.mode") })}</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {related.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/maps/$mapId"
                      params={{ mapId: String(item.id) }}
                      className="block overflow-hidden rounded-card border border-border bg-card transition-colors hover:border-input hover:bg-secondary"
                    >
                      <ImageWithFallback
                        src={item.imageUrl || mapImageUrl(item.id)}
                        fallbackSrc={mapImageUrl(item.id)}
                        alt={item.name}
                        className="aspect-[69/105] w-full bg-sc-bg-0 object-contain p-2"
                      />
                      <p className="truncate border-t border-border p-2.5 font-semibold">{item.name}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {map.gameMode?.id ? (
            <Link to="/gamemodes/$modeId" params={{ modeId: String(map.gameMode.id) }} className="sc-link self-start text-sm">
              {t("maps.allMode", { mode: map.gameMode.name })}
            </Link>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

type BrawlerStat = MapDetailResponse["stats"][number];

function StatGrid({
  rows,
  catalog,
  caption,
}: {
  rows: MapDetailResponse["stats"];
  catalog: Map<number, { name: string; color: string; rarity: string }>;
  caption: string;
}) {
  const { t } = useI18n();
  if (!rows.length) return <EmptyState title={t("maps.noBrawlers")} />;
  const useMax = rateScale(rows.map((row) => row.useRate / 100));
  const columns: DataTableColumn<BrawlerStat>[] = [
    {
      key: "brawler",
      header: t("player.brawler"),
      role: "entity",
      cell: (row) => {
        const meta = catalog.get(row.brawlerId);
        return (
          <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(row.brawlerId) }} className="flex min-w-0 items-center gap-2 hover:text-primary">
            <img src={brawlerBorderUrl(row.brawlerId)} alt="" className="size-6 shrink-0 rounded-sm" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{meta?.name || `${t("player.brawler")} ${row.brawlerId}`}</span>
              <span className="block truncate text-caption text-muted-foreground">{meta?.rarity || t("player.brawler")}</span>
            </span>
          </Link>
        );
      },
    },
    { key: "win", header: t("player.winRate"), role: "metric", primary: true, width: "128px", sortValue: (row) => row.winRate, cell: (row) => <RateBar value={row.winRate / 100}>{formatPercent(row.winRate)}</RateBar> },
    { key: "use", header: t("maps.useRate"), role: "metric", width: "128px", sortValue: (row) => row.useRate, cell: (row) => <RateBar value={row.useRate / 100} kind="usage" max={useMax}>{formatPercent(row.useRate)}</RateBar> },
    { key: "picks", header: t("meta.picks"), role: "metric", width: "96px", sortValue: (row) => row.picks, cell: (row) => trophies(row.picks) },
  ];
  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      getRowKey={(row) => `${row.brawlerId}-${row.trophyBucket}`}
      stickyHeader={false}
      expandLabel={(row) => t("common.showDetails", { name: catalog.get(row.brawlerId)?.name || String(row.brawlerId) })}
      detailsLabel={t("common.details")}
    />
  );
}

function TeamGrid({
  rows,
  catalog,
}: {
  rows: MapDetailResponse["teams"];
  catalog: Map<number, { name: string; color: string; rarity: string }>;
}) {
  const { t } = useI18n();
  if (!rows.length) return <EmptyState title={t("maps.noTeams")} />;
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {rows.map((row) => (
        <li key={`${row.brawlerIds.join("-")}-${row.trophyBucket}`} className="flex items-center gap-3 rounded-card border border-border bg-card p-2.5">
          <div className="flex shrink-0 -space-x-2">
            {row.brawlerIds.map((id) => (
              <img key={id} src={brawlerBorderUrl(id)} alt={catalog.get(id)?.name || `Brawler ${id}`} className="size-9 rounded-md border-2 border-card" />
            ))}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium">{row.brawlerIds.map((id) => catalog.get(id)?.name || `#${id}`).join(" · ")}</p>
            <p className="text-caption text-muted-foreground tabular-nums">
              <span className="text-positive">{t("maps.winRateText", { rate: formatPercent(row.winRate) })}</span> · {t("maps.games", { count: trophies(row.picks) })}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function StatSummary({ label, median, avg }: { label: string; median: number; avg: number }) {
  const { t } = useI18n();
  return <StatCard label={label} value={formatPercent(median)} hint={t("maps.medianAvg", { average: formatPercent(avg) })} />;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 0;
}

function avg(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
