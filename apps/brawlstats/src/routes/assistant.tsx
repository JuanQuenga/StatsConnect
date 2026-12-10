import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Ban, Check, FlaskConical, RefreshCw, Share2, ShieldCheck, Sparkles, Swords, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Badge, Button, Card, CardBody, FilterBar, Input, Page, PageHeader, Select, Tabs, TabsList, TabsPanel, TabsTab } from "@statsconnect/site-ui";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { brawlerBorderUrl, gameModeImageUrl, eventModeId } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { normalizeTag, readableMode, trophies } from "@/lib/format";
import { shareContent } from "@/lib/share";
import type { BrawlerCatalogItem, EventItem, MapBrawlerStat, MapDetailResponse, MapListItem, PlayerProfile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type AssistantSearch = { tag?: string; map?: string; bucket?: string };
type DraftSide = "ally" | "enemy" | "ban";
type MatchupStat = { brawlerId: number; opponentBrawlerId: number; wins: number; losses: number; picks: number; winRate: number };
type DraftMapDetail = MapDetailResponse & { matchups?: MatchupStat[] };
type PlayNowDetail = { stats: MapBrawlerStat[]; minPicks: number };

export const Route = createFileRoute("/assistant")({
  validateSearch: (search: Record<string, unknown>): AssistantSearch => ({
    tag: typeof search.tag === "string" ? search.tag : undefined,
    map: typeof search.map === "string" ? search.map : undefined,
    bucket: typeof search.bucket === "string" ? search.bucket : undefined,
  }),
  component: AssistantPage,
  head: () => ({ meta: [{ title: "Draft Lab · StatsConnect Brawl Stars" }] }),
});

function AssistantPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [draftTag, setDraftTag] = useState(search.tag || "");
  const tag = normalizeTag(search.tag || "");
  const bucket = ["all", "0-499", "500-999", "1000+"].includes(search.bucket || "") ? search.bucket! : "all";

  const [tab, setTab] = useState("now");
  const catalogQuery = useQuery(brawlData.brawlers());
  const mapsQuery = useQuery(brawlData.maps());
  const eventsQuery = useQuery(brawlData.events());
  const metaQuery = useQuery(brawlData.meta(bucket));
  const playerQuery = useQuery({
    ...brawlData.player(tag),
    enabled: Boolean(tag),
  });

  const liveEvents = (eventsQuery.data || []).filter((item) => item.event?.id).slice(0, 8);
  const liveDetails = useMemo(() => {
    const grouped = new Map<number, typeof metaQuery.data extends infer T ? T extends { stats: infer S } ? S : never : never>();
    for (const row of metaQuery.data?.stats ?? []) {
      const list = grouped.get(row.mapId);
      if (list) list.push(row);
      else grouped.set(row.mapId, [row]);
    }
    const minPicks = metaQuery.data?.minPicks ?? 25;
    return liveEvents.map((event): PlayNowDetail | undefined => {
      const mapId = event.event?.id;
      if (!mapId) return undefined;
      const rows = grouped.get(mapId) ?? [];
      const totalPicks = rows.reduce((sum, r) => sum + r.picks, 0);
      return {
        minPicks,
        stats: rows.map((r) => ({
          brawlerId: r.brawlerId,
          wins: r.wins,
          losses: r.losses,
          picks: r.picks,
          starPlayer: r.starPlayer,
          winRate: r.winRate,
          useRate: totalPicks > 0 ? (r.picks / totalPicks) * 100 : 0,
          trophyBucket: r.trophyBucket,
        })),
      };
    });
  }, [liveEvents, metaQuery.data]);

  function loadPlayer(event: FormEvent) {
    event.preventDefault();
    const next = normalizeTag(draftTag);
    if (!next) return;
    navigate({ search: (current) => ({ ...current, tag: next }) });
  }

  const selectedMap = search.map || String(liveEvents[0]?.event?.id || mapsQuery.data?.find((map) => !map.disabled)?.id || "");

  return (
    <Page className="flex flex-col gap-5">
      <PageHeader
        title={t("assistant.title")}
        description={t("assistant.description")}
        meta={
          <Button
            variant="secondary"
            icon={<Share2 />}
            onClick={() => shareContent({ title: `StatsConnect Brawl Stars · ${t("assistant.title")}`, text: t("assistant.shareText"), url: window.location.href })}
          >
            {t("assistant.shareSetup")}
          </Button>
        }
      />

      <Card>
        <CardBody>
          <form onSubmit={loadPlayer} className="flex flex-col gap-3 md:flex-row md:items-end">
            <label className="min-w-0 flex-1 text-sm">
              <span className="mb-1.5 block text-label uppercase text-muted-foreground">{t("assistant.playerTag")}</span>
              <Input value={draftTag} onChange={(event) => setDraftTag(event.target.value)} placeholder="#PLAYER_TAG" />
            </label>
            <Button type="submit" variant="primary" icon={<UserRound />}>{t("assistant.loadAccount")}</Button>
            <div className="text-sm">
              <span className="mb-1.5 block text-label uppercase text-muted-foreground" aria-hidden>{t("assistant.trophyRange")}</span>
              <Select
                label={t("assistant.trophyRange")}
                showLabel={false}
                value={bucket}
                onValueChange={(value) => navigate({ search: (current) => ({ ...current, bucket: value || "all" }) })}
                options={[
                  { value: "all", label: t("common.allTrophies") },
                  { value: "0-499", label: t("common.trophyRange", { range: "0–499" }) },
                  { value: "500-999", label: t("common.trophyRange", { range: "500–999" }) },
                  { value: "1000+", label: t("common.trophyRange", { range: "1000+" }) },
                ]}
              />
            </div>
          </form>
          {playerQuery.isLoading ? <p className="mt-3 text-sm text-muted-foreground">{t("assistant.loadingAccount")}</p> : null}
          {playerQuery.data?.player ? (
            <p className="mt-3 text-sm text-positive">
              {t("assistant.personalizing", { name: playerQuery.data.player.name, count: playerQuery.data.player.brawlers?.length || 0 })}
            </p>
          ) : null}
          {playerQuery.error ? <p className="mt-3 text-sm text-negative">{playerQuery.error instanceof Error ? playerQuery.error.message : t("assistant.lookupFailed")}</p> : null}
        </CardBody>
      </Card>

      <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
        <TabsList>
          <TabsTab value="now"><Sparkles className="mr-1.5 inline size-3.5" aria-hidden />{t("assistant.playNow")}</TabsTab>
          <TabsTab value="draft"><Swords className="mr-1.5 inline size-3.5" aria-hidden />{t("assistant.liveDraft")}</TabsTab>
        </TabsList>
        <TabsPanel value="now" className="pt-4">
          <PlayNow
            events={liveEvents}
            details={liveDetails}
            catalog={catalogQuery.data || []}
            player={playerQuery.data?.player}
            loading={eventsQuery.isLoading || metaQuery.isLoading}
          />
        </TabsPanel>
        <TabsPanel value="draft" className="pt-4">
          {tab === "draft" ? (
            <DraftAssistant
              maps={mapsQuery.data || []}
              selectedMap={selectedMap}
              bucket={bucket}
              catalog={catalogQuery.data || []}
              player={playerQuery.data?.player}
              onMapChange={(map) => navigate({ search: (current) => ({ ...current, map }) })}
            />
          ) : null}
        </TabsPanel>
      </Tabs>
    </Page>
  );
}

function PlayNow({
  events,
  details,
  catalog,
  player,
  loading,
}: {
  events: EventItem[];
  details: Array<PlayNowDetail | undefined>;
  catalog: BrawlerCatalogItem[];
  player?: PlayerProfile;
  loading: boolean;
}) {
  const { t } = useI18n();
  const owned = useMemo(() => new Map((player?.brawlers || []).map((brawler) => [brawler.id, brawler])), [player]);
  const catalogMap = useMemo(() => new Map(catalog.map((brawler) => [brawler.id, brawler])), [catalog]);

  if (loading && !events.length) return <PageStatus tone="loading">{t("assistant.analyzing")}</PageStatus>;
  if (!events.length) return <EmptyState title={t("assistant.noEvents")} detail={t("assistant.noEventsDetail")} />;

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {events.map((event, index) => {
        const detail = details[index];
        const suggestions = (detail?.stats || [])
          .filter((stat) => !player || owned.has(stat.brawlerId))
          .filter((stat) => stat.picks >= (detail?.minPicks || 25))
          .map((stat) => {
            const account = owned.get(stat.brawlerId);
            const starRate = stat.picks ? (stat.starPlayer / stat.picks) * 100 : 0;
            const readiness = account ? (Math.min(11, account.power) / 11) * 8 + (Math.min(1000, account.trophies) / 1000) * 5 : 0;
            return { ...stat, account, starRate, score: stat.winRate * 0.75 + starRate * 0.12 + readiness };
          })
          .sort((a, b) => b.score - a.score || b.useRate - a.useRate)
          .slice(0, 3);
        return (
          <Card key={`${event.event?.id}-${index}`}>
            <div className="flex items-center gap-3 border-b border-border px-4 py-3">
              <img src={gameModeImageUrl(eventModeId(event.event?.mode))} alt="" className="size-9 rounded-md" />
              <div className="min-w-0 flex-1">
                <p className="text-label uppercase text-sc-fg-3">{readableMode(event.event?.mode)}</p>
                <p className="truncate text-sm font-medium text-foreground" title={event.event?.map || undefined}>{event.event?.map || t("common.unknownMap")}</p>
              </div>
              {event.event?.id ? <Link to="/maps/$mapId" params={{ mapId: String(event.event.id) }} className="sc-link shrink-0 text-caption font-semibold">{t("assistant.mapStats")}</Link> : null}
            </div>
            <div className="flex flex-col gap-2 p-4">
              {suggestions.map((suggestion, rank) => {
                const meta = catalogMap.get(suggestion.brawlerId);
                // Showdown placements have no wins or losses, so only the use rate means anything.
                const decided = suggestion.wins + suggestion.losses > 0;
                return (
                  <div key={suggestion.brawlerId} className="flex items-center gap-3 rounded-control border border-border bg-secondary px-3 py-2">
                    <span className="w-6 text-caption text-sc-fg-3 tabular-nums">#{rank + 1}</span>
                    <img src={brawlerBorderUrl(suggestion.brawlerId)} alt={meta?.name || t("player.brawler")} className="size-9 rounded-md object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{meta?.name || `${t("player.brawler")} ${suggestion.brawlerId}`}</p>
                      <p className="text-caption text-muted-foreground tabular-nums">
                        {decided ? `${suggestion.winRate.toFixed(1)}% WR · ` : ""}{suggestion.useRate.toFixed(1)}% use
                        {suggestion.account ? ` · ${t("assistant.power", { power: suggestion.account.power })}` : ""}
                      </p>
                    </div>
                    {decided ? <Badge tone={rank === 0 ? "accent" : "neutral"}>{t("assistant.fit", { score: Math.round(suggestion.score) })}</Badge> : null}
                  </div>
                );
              })}
              {!suggestions.length ? <p className="text-sm text-sc-fg-3">{t("assistant.noSamples")}</p> : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function DraftAssistant({
  maps,
  selectedMap,
  bucket,
  catalog,
  player,
  onMapChange,
}: {
  maps: MapListItem[];
  selectedMap: string;
  bucket: string;
  catalog: BrawlerCatalogItem[];
  player?: PlayerProfile;
  onMapChange: (map: string) => void;
}) {
  const { t } = useI18n();
  const [side, setSide] = useState<DraftSide>("ally");
  const [allies, setAllies] = useState<number[]>([]);
  const [enemies, setEnemies] = useState<number[]>([]);
  const [bans, setBans] = useState<number[]>([]);
  const [filter, setFilter] = useState("");
  const [ownedOnly, setOwnedOnly] = useState(Boolean(player));
  const detailQuery = useQuery({
    ...brawlData.map(selectedMap, bucket),
    enabled: Boolean(selectedMap),
  });
  const owned = useMemo(() => new Map((player?.brawlers || []).map((brawler) => [brawler.id, brawler])), [player]);
  const catalogMap = useMemo(() => new Map(catalog.map((brawler) => [brawler.id, brawler])), [catalog]);
  const occupied = useMemo(() => new Set([...allies, ...enemies, ...bans]), [allies, bans, enemies]);

  const recommendations = useMemo(() => {
    const detail = detailQuery.data;
    if (!detail) return [];
    return detail.stats
      .filter((stat) => stat.picks >= detail.minPicks && !occupied.has(stat.brawlerId))
      .filter((stat) => !ownedOnly || owned.has(stat.brawlerId))
      .map((stat) => {
        const account = owned.get(stat.brawlerId);
        const starRate = stat.picks ? (stat.starPlayer / stat.picks) * 100 : 0;
        const relevantTeams = detail.teams.filter((team) => team.brawlerIds.includes(stat.brawlerId) && allies.every((ally) => team.brawlerIds.includes(ally)));
        const synergySamples = relevantTeams.reduce((sum, team) => sum + team.picks, 0);
        const synergy = synergySamples
          ? relevantTeams.reduce((sum, team) => sum + (team.winRate - 50) * team.picks, 0) / synergySamples
          : 0;
        const matchups = (detail.matchups || []).filter((row) => row.brawlerId === stat.brawlerId && enemies.includes(row.opponentBrawlerId));
        const matchupSamples = matchups.reduce((sum, row) => sum + row.picks, 0);
        const counter = matchupSamples
          ? matchups.reduce((sum, row) => sum + (row.winRate - 50) * row.picks, 0) / matchupSamples
          : 0;
        const readiness = account ? (account.power / 11) * 8 + (Math.min(account.trophies, 1000) / 1000) * 4 : 0;
        const score = stat.winRate * 0.65 + starRate * 0.08 + synergy * 0.65 + counter * 0.75 + readiness;
        return { ...stat, account, starRate, synergy, synergySamples, counter, matchupSamples, score };
      })
      .sort((a, b) => b.score - a.score || b.picks - a.picks)
      .slice(0, 12);
  }, [detailQuery.data, allies, enemies, bans, owned, ownedOnly]);

  function toggle(id: number) {
    const setter = side === "ally" ? setAllies : side === "enemy" ? setEnemies : setBans;
    const current = side === "ally" ? allies : side === "enemy" ? enemies : bans;
    const max = side === "ban" ? 6 : 3;
    setter(current.includes(id) ? current.filter((value) => value !== id) : [...current, id].slice(-max));
  }

  const visibleCatalog = useMemo(
    () => catalog
      .filter((brawler) => !filter || brawler.name.toLowerCase().includes(filter.toLowerCase()))
      .filter((brawler) => !ownedOnly || owned.has(brawler.id))
      .slice(0, 60),
    [catalog, filter, owned, ownedOnly],
  );

  return (
    <div className="space-y-5">
      <FilterBar
        label={t("assistant.chooseMap")}
        filters={
          <Select
            size="sm"
            label={t("assistant.chooseMap")}
            showLabel={false}
            value={selectedMap || null}
            placeholder={t("assistant.chooseMap")}
            onValueChange={(value) => value && onMapChange(value)}
            options={maps.filter((map) => !map.disabled).map((map) => ({ value: String(map.id), label: `${map.name} · ${map.gameMode?.name ?? ""}` }))}
          />
        }
        actions={
          <>
            <Button size="sm" variant={ownedOnly ? "primary" : "secondary"} aria-pressed={ownedOnly} onClick={() => setOwnedOnly((value) => !value)} disabled={!player} icon={<ShieldCheck />}>
              {t("assistant.ownedOnly")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => { setAllies([]); setEnemies([]); setBans([]); }} icon={<RefreshCw />}>{t("assistant.reset")}</Button>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.7fr)]">
        <Card>
          <CardBody>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={side === "ally" ? "primary" : "secondary"} aria-pressed={side === "ally"} onClick={() => setSide("ally")} icon={<Check />}>{t("assistant.yourTeam", { count: allies.length })}</Button>
            <Button size="sm" variant={side === "enemy" ? "primary" : "secondary"} aria-pressed={side === "enemy"} onClick={() => setSide("enemy")} icon={<Swords />}>{t("assistant.opponents", { count: enemies.length })}</Button>
            <Button size="sm" variant={side === "ban" ? "primary" : "secondary"} aria-pressed={side === "ban"} onClick={() => setSide("ban")} icon={<Ban />}>{t("assistant.bans", { count: bans.length })}</Button>
          </div>
          <Input size="sm" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t("assistant.filterBrawlers")} aria-label={t("assistant.filterBrawlers")} className="mt-3" />
          <div className="mt-3 grid max-h-[500px] grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-6 md:grid-cols-8">
            {visibleCatalog.map((brawler) => {
              const selected = occupied.has(brawler.id);
              return (
                <button
                  type="button"
                  key={brawler.id}
                  onClick={() => selected ? (setAllies(allies.filter((id) => id !== brawler.id)), setEnemies(enemies.filter((id) => id !== brawler.id)), setBans(bans.filter((id) => id !== brawler.id))) : toggle(brawler.id)}
                  className={cn("rounded-control border p-1 text-center transition-colors hover:border-input", selected ? "border-primary bg-secondary" : "border-border bg-sc-bg-0")}
                  title={brawler.name}
                >
                  <img src={brawlerBorderUrl(brawler.id)} alt="" className="aspect-square w-full rounded-md object-cover" />
                  <span className="mt-1 block truncate text-caption">{brawler.name}</span>
                </button>
              );
            })}
          </div>
          </CardBody>
        </Card>

        <div>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-title-lg font-semibold">{t("assistant.bestRemaining")}</h2>
            </div>
            <p className="text-xs text-muted-foreground">{detailQuery.data?.sampleSize ? t("assistant.samples", { count: trophies(detailQuery.data.sampleSize) }) : ""}</p>
          </div>
          {detailQuery.isLoading ? <PageStatus tone="loading">{t("assistant.calculating")}</PageStatus> : null}
          <div className="flex flex-col gap-2">
            {recommendations.map((row, index) => {
              const meta = catalogMap.get(row.brawlerId);
              return (
                <div key={row.brawlerId} className="flex items-center gap-3 rounded-card border border-border bg-card px-3 py-2">
                  <span className="w-6 text-center text-caption text-sc-fg-3 tabular-nums">{index + 1}</span>
                  <img src={brawlerBorderUrl(row.brawlerId)} alt="" className="size-9 rounded-md object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{meta?.name || `${t("player.brawler")} ${row.brawlerId}`}</p>
                      {row.account ? <Badge>P{row.account.power}</Badge> : null}
                    </div>
                    <p className="text-caption text-muted-foreground tabular-nums">
                      {t("assistant.mapWin", { rate: row.winRate.toFixed(1) })} · {row.synergySamples ? t("assistant.synergy", { score: `${row.synergy >= 0 ? "+" : ""}${row.synergy.toFixed(1)}` }) : t("assistant.newTeam")}
                      {enemies.length ? ` · ${row.matchupSamples ? t("assistant.counter", { score: `${row.counter >= 0 ? "+" : ""}${row.counter.toFixed(1)}` }) : t("assistant.matchupPending")}` : ""}
                    </p>
                  </div>
                  <Badge tone="accent">{Math.round(row.score)}</Badge>
                </div>
              );
            })}
            {!detailQuery.isLoading && !recommendations.length ? <EmptyState title={t("assistant.noEligible")} detail={t("assistant.noEligibleDetail")} /> : null}
          </div>
          {enemies.length && !detailQuery.data?.matchups?.length ? (
            <p className="mt-3 text-xs text-muted-foreground">{t("assistant.counterDetail")}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
