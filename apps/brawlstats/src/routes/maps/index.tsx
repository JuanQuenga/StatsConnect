import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, FilterBar, Input, Page, PageHeader, SectionHeader, Select } from "@statsconnect/site-ui";
import { Search } from "lucide-react";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { eventModeId, gameModeImageUrl, mapImageUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { readableMode, relativeEnd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { BrawlPageHelp } from "@/components/BrawlPageHelp";
import { BrawlPageMetadata } from "@/components/BrawlPageMetadata";
import { brawlPageContent } from "../../../../../shared/brawl-page-content";

type MapsSearch = { q?: string; mode?: string; archive?: string };
const mapPageSize = 48;

export const Route = createFileRoute("/maps/")({
  validateSearch: (search: Record<string, unknown>): MapsSearch => ({
    q: typeof search.q === "string" ? search.q : undefined,
    mode: typeof search.mode === "string" ? search.mode : undefined,
    archive: typeof search.archive === "string" ? search.archive : undefined,
  }),
  component: MapsPage,
  head: () => ({ meta: [{ title: brawlPageContent.maps.title }] }),
});

function MapsPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const [query, setQuery] = useState(search.q || "");
  const [modeFilter, setModeFilter] = useState(search.mode || "all");
  const [showArchive, setShowArchive] = useState(search.archive === "1");
  const [sort, setSort] = useState<"active" | "name">("active");
  const [visibleCount, setVisibleCount] = useState(mapPageSize);

  const mapsQuery = useQuery(brawlData.maps());
  const eventsQuery = useQuery(brawlData.events());

  const modes = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of mapsQuery.data || []) {
      if (item.gameMode?.id) map.set(item.gameMode.id, item.gameMode.name);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [mapsQuery.data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = [...(mapsQuery.data || [])];
    if (!showArchive) rows = rows.filter((item) => !item.disabled);
    if (modeFilter !== "all") rows = rows.filter((item) => String(item.gameMode?.id) === modeFilter);
    if (q) {
      rows = rows.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.gameMode?.name?.toLowerCase().includes(q) ||
          item.hash?.toLowerCase().includes(q),
      );
    }
    rows.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      return (b.lastActive || 0) - (a.lastActive || 0) || a.name.localeCompare(b.name);
    });
    return rows;
  }, [mapsQuery.data, query, modeFilter, showArchive, sort]);

  useEffect(() => setVisibleCount(mapPageSize), [modeFilter, query, showArchive, sort]);
  const visibleMaps = filtered.slice(0, visibleCount);

  return (
    <Page className="flex flex-col gap-6">
      <BrawlPageMetadata title={brawlPageContent.maps.title} description={brawlPageContent.maps.description} />
      <PageHeader
        title={t("maps.title")}
        description={
          <span lang="en">
            {brawlPageContent.maps.intro}
            <span className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <a href="#maps-help-title" className="sc-link">How to choose a brawler for a map</a>
              <Link to="/meta" className="sc-link">Compare brawlers by mode in the Meta report</Link>
            </span>
          </span>
        }
      />

      <section aria-labelledby="maps-active">
        <p className="text-caption text-sc-fg-3">{t("maps.liveRotation")}</p>
        <SectionHeader id="maps-active" title={t("maps.activeNow")} />
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(eventsQuery.data || []).slice(0, 6).map((item, index) => {
            const mode = item.event?.mode || "unknown";
            const mapId = item.event?.id;
            return (
              <li key={`${mapId}-${index}`}>
                <Link
                  to={mapId ? "/maps/$mapId" : "/maps"}
                  params={mapId ? { mapId: String(mapId) } : undefined}
                  className="flex items-center gap-3 rounded-card border border-border bg-card p-2.5 transition-colors hover:border-input hover:bg-secondary"
                >
                  <img src={gameModeImageUrl(eventModeId(mode))} alt="" className="size-10 rounded-md" />
                  <div className="min-w-0">
                    <p className="text-label uppercase text-muted-foreground">{readableMode(mode)}</p>
                    <p className="truncate font-semibold">{item.event?.map || t("common.unknownMap")}</p>
                    <p className="text-caption text-sc-fg-3 tabular-nums">{relativeEnd(item.endTime)}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
        {!eventsQuery.data?.length && !eventsQuery.isLoading ? (
          <EmptyState title={t("maps.noEvents")} detail={t("maps.noEventsDetail")} />
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <FilterBar
          label={t("maps.search")}
          filters={
            <>
              <Select
                size="sm"
                label={t("maps.filterMode")}
                showLabel={false}
                value={modeFilter}
                onValueChange={(value) => setModeFilter(value || "all")}
                options={[{ value: "all", label: t("maps.allModes") }, ...modes.map(([id, name]) => ({ value: String(id), label: name }))]}
              />
              <Select
                size="sm"
                label="Sort"
                showLabel={false}
                value={sort}
                onValueChange={(value) => setSort(value)}
                options={[{ value: "active", label: "Last active" }, { value: "name", label: "Name" }]}
              />
              <Button size="sm" variant={showArchive ? "primary" : "secondary"} aria-pressed={showArchive} onClick={() => setShowArchive((v) => !v)}>
                {showArchive ? t("maps.archiveOn") : t("maps.archiveOff")}
              </Button>
            </>
          }
          search={<Input size="sm" type="search" icon={<Search />} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("maps.search")} aria-label={t("maps.search")} />}
        />

        {mapsQuery.isLoading ? <PageStatus tone="loading">{t("maps.loadingCatalog")}</PageStatus> : null}
        {mapsQuery.error ? (
          <PageStatus tone="error">
            {mapsQuery.error instanceof Error ? mapsQuery.error.message : t("maps.loadFailed")}
          </PageStatus>
        ) : null}

        <p className="text-caption text-muted-foreground tabular-nums">
          {visibleMaps.length} / {filtered.length} {t("common.maps").toLocaleLowerCase()}
        </p>

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
          {visibleMaps.map((map) => (
            <li key={map.id}>
              <Link
                to="/maps/$mapId"
                params={{ mapId: String(map.id) }}
                className="group flex h-full flex-col overflow-hidden rounded-card border border-border bg-card transition-colors hover:border-input hover:bg-secondary"
              >
                <div className="relative grid aspect-[69/105] place-items-center overflow-hidden bg-sc-bg-0 p-2">
                  <ImageWithFallback
                    src={map.imageUrl || mapImageUrl(map.id)}
                    fallbackSrc={mapImageUrl(map.id)}
                    alt={map.name}
                    className="h-full w-full object-contain"
                    loading="lazy"
                  />
                  {map.disabled || map.new ? (
                    <span className="absolute top-2 left-2 flex gap-1">
                      {map.disabled ? <Badge>Disabled</Badge> : null}
                      {map.new ? <Badge tone="accent">New</Badge> : null}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-col gap-0.5 border-t border-border p-2.5">
                  <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
                    {map.gameMode?.imageUrl ? <img src={map.gameMode.imageUrl} alt="" className="size-4 rounded-sm" /> : null}
                    <span className="truncate">{map.gameMode?.name || t("common.mode")}</span>
                  </span>
                  <h3 className="truncate font-semibold">{map.name}</h3>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        {visibleMaps.length < filtered.length ? (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => setVisibleCount((count) => count + mapPageSize)}>
              {t("common.load")} {Math.min(mapPageSize, filtered.length - visibleMaps.length)} {t("common.maps").toLocaleLowerCase()}
            </Button>
          </div>
        ) : null}
        {!filtered.length && !mapsQuery.isLoading ? <EmptyState title={t("maps.noMatches")} /> : null}
      </section>
      <BrawlPageHelp page="maps" />
    </Page>
  );
}
