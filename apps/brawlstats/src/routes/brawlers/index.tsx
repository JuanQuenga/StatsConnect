import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Button, FilterBar, Input, Page, PageHeader, Select } from "@statsconnect/site-ui";
import { Search } from "lucide-react";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { brawlerBorderUrl, brawlerPortraitUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { formatPercent, trophies } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { aggregateMeta, type TrophyBucket } from "@/lib/meta";
import { AdSenseUnit } from "@statsconnect/monetization";

type BrawlersSearch = {
  q?: string;
  role?: string;
  rarity?: string;
  trophy?: TrophyBucket;
  sort?: "name" | "win" | "use" | "picks";
};
const brawlerPageSize = 48;

export const Route = createFileRoute("/brawlers/")({
  validateSearch: (search: Record<string, unknown>): BrawlersSearch => ({
    q: typeof search.q === "string" ? search.q : undefined,
    role: typeof search.role === "string" ? search.role : undefined,
    rarity: typeof search.rarity === "string" ? search.rarity : undefined,
    trophy: isTrophyBucket(search.trophy) ? search.trophy : undefined,
    sort: search.sort === "win" || search.sort === "use" || search.sort === "picks" || search.sort === "name" ? search.sort : undefined,
  }),
  component: BrawlersPage,
});

function BrawlersPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const trophyBucket = search.trophy || "all";
  const [visibleCount, setVisibleCount] = useState(brawlerPageSize);
  const catalogQuery = useQuery(brawlData.brawlers());
  const metaQuery = useQuery(brawlData.meta(trophyBucket));

  const roles = useMemo(() => [...new Set((catalogQuery.data || []).map((item) => item.role))].sort(), [catalogQuery.data]);
  const rarities = useMemo(() => [...new Set((catalogQuery.data || []).map((item) => item.rarity))].sort(), [catalogQuery.data]);
  const stats = useMemo(() => {
    const catalog = new Map((catalogQuery.data || []).map((item) => [item.id, item]));
    return new Map(aggregateMeta(metaQuery.data?.stats || [], "brawler", catalog, new Map()).map((item) => [item.brawlerId, item]));
  }, [catalogQuery.data, metaQuery.data]);
  const rows = useMemo(() => {
    const q = (search.q || "").trim().toLowerCase();
    const filtered = (catalogQuery.data || []).filter((item) => {
      if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
      if (search.role && search.role !== "all" && item.role !== search.role) return false;
      if (search.rarity && search.rarity !== "all" && item.rarity !== search.rarity) return false;
      return true;
    });
    return filtered.sort((a, b) => {
      const aStat = stats.get(a.id);
      const bStat = stats.get(b.id);
      if (search.sort === "win") return (bStat?.winRate || 0) - (aStat?.winRate || 0) || a.name.localeCompare(b.name);
      if (search.sort === "use") return (bStat?.useRate || 0) - (aStat?.useRate || 0) || a.name.localeCompare(b.name);
      if (search.sort === "picks") return (bStat?.picks || 0) - (aStat?.picks || 0) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [catalogQuery.data, search, stats]);
  useEffect(
    () => setVisibleCount(brawlerPageSize),
    [search.q, search.rarity, search.role, search.sort, search.trophy],
  );
  const visibleRows = rows.slice(0, visibleCount);

  const update = (patch: Partial<BrawlersSearch>) => void navigate({ search: { ...search, ...patch }, replace: true });

  return (
    <Page className="flex flex-col gap-4">
      <PageHeader title={t("brawlers.title")} description={t("brawlers.description")} />

      <FilterBar
        label={t("brawlers.search")}
        filters={
          <>
            <FilterSelect label={t("brawlers.allRoles")} value={search.role || "all"} options={roles} onChange={(role) => update({ role: role === "all" ? undefined : role })} />
            <FilterSelect label={t("brawlers.allRarities")} value={search.rarity || "all"} options={rarities} onChange={(rarity) => update({ rarity: rarity === "all" ? undefined : rarity })} />
            <FilterSelect label={t("brawlers.sortName")} value={search.sort || "name"} allValue="name" options={["win", "use", "picks"]} labels={{ win: t("brawlers.sortWin"), use: t("brawlers.sortUse"), picks: t("brawlers.sortSamples") }} onChange={(sort) => update({ sort: sort as BrawlersSearch["sort"] })} />
            <FilterSelect label={t("common.allTrophies")} value={trophyBucket} options={["0-499", "500-999", "1000+"]} labels={{ "0-499": t("common.trophyRange", { range: "0–499" }), "500-999": t("common.trophyRange", { range: "500–999" }), "1000+": t("common.trophyRange", { range: "1,000+" }) }} onChange={(trophy) => update({ trophy: trophy as TrophyBucket })} />
          </>
        }
        search={<Input size="sm" type="search" icon={<Search />} value={search.q || ""} onChange={(event) => update({ q: event.target.value || undefined })} placeholder={t("brawlers.search")} aria-label={t("brawlers.search")} />}
      />

      {catalogQuery.isLoading || metaQuery.isLoading ? <PageStatus tone="loading">{t("brawlers.loading")}</PageStatus> : null}
      {catalogQuery.error || metaQuery.error ? <PageStatus tone="error">{(catalogQuery.error || metaQuery.error) instanceof Error ? (catalogQuery.error || metaQuery.error)?.message : t("brawlers.loadFailed")}</PageStatus> : null}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-caption text-muted-foreground">
        <p>{t("brawlers.released", { count: rows.length })}</p>
        <p>{t("brawlers.observed", { samples: trophies(metaQuery.data?.sampleSize || 0), minimum: metaQuery.data?.minPicks || 25 })}</p>
      </div>

      <AdSenseUnit
        clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
        slotId={import.meta.env.VITE_ADSENSE_BRAWL_HOME_SLOT}
        serveAds={import.meta.env.PROD}
        className="mx-auto max-w-4xl px-4 text-muted-foreground sm:px-6"
      />

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {visibleRows.map((brawler) => {
          const stat = stats.get(brawler.id);
          const eligible = (stat?.picks || 0) >= (metaQuery.data?.minPicks || 25);
          return (
            <li key={brawler.id}>
              <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(brawler.id) }} className="group flex h-full flex-col overflow-hidden rounded-card border border-border bg-card transition-colors hover:border-input hover:bg-secondary">
                <ImageWithFallback src={brawlerPortraitUrl(brawler.id)} fallbackSrc={brawlerBorderUrl(brawler.id)} alt={brawler.name} className="aspect-[3/2] w-full bg-secondary object-cover object-center" loading="lazy" />
                <div className="flex flex-1 flex-col p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold">{brawler.name}</h2>
                      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: brawler.color }} aria-hidden />
                        <span className="truncate">{brawler.rarity} · {brawler.role}</span>
                      </p>
                    </div>
                    {eligible ? <span className="shrink-0 text-right text-caption whitespace-nowrap"><strong className="block text-sm tabular-nums">{formatPercent(stat?.winRate || 0)}</strong><span className="text-sc-fg-3">{t("meta.winRate")}</span></span> : null}
                  </div>
                  <p className="mt-2 line-clamp-2 text-caption text-muted-foreground">{brawler.description}</p>
                  <div className="mt-auto flex flex-wrap gap-x-3 gap-y-0.5 border-t border-border pt-2 text-caption text-sc-fg-3 tabular-nums">
                    <span className="whitespace-nowrap">{eligible ? t("brawlers.use", { rate: formatPercent(stat?.useRate || 0) }) : t("brawlers.earlySample")}</span>
                    <span className="whitespace-nowrap">{t("brawlers.picks", { count: trophies(stat?.picks || 0) })}</span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      {visibleRows.length < rows.length ? (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => setVisibleCount((count) => count + brawlerPageSize)}>
            {t("common.load")} {Math.min(brawlerPageSize, rows.length - visibleRows.length)} {t("common.brawlers").toLocaleLowerCase()}
          </Button>
        </div>
      ) : null}
      {!rows.length && !catalogQuery.isLoading ? <EmptyState title={t("brawlers.noMatches")} /> : null}
    </Page>
  );
}

function FilterSelect({ label, value, options, labels = {}, allValue = "all", onChange }: { label: string; value: string; options: string[]; labels?: Record<string, string>; allValue?: string; onChange: (value: string) => void }) {
  return (
    <Select
      size="sm"
      label={label}
      showLabel={false}
      value={value}
      onValueChange={(next) => onChange(next || allValue)}
      options={[{ value: allValue, label }, ...options.map((option) => ({ value: option, label: labels[option] || option }))]}
    />
  );
}

function isTrophyBucket(value: unknown): value is TrophyBucket {
  return value === "all" || value === "0-499" || value === "500-999" || value === "1000+";
}
