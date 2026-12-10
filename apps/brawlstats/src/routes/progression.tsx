import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FormEvent, useMemo, useState } from "react";
import { Avatar, Badge, Button, DataTable, Input, Notice, Page, PageHeader, PlayerHeader, StatCard, StatGrid, type DataTableColumn } from "@statsconnect/site-ui";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { brawlerBorderUrl, profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { formatPercent, normalizeTag, trophies } from "@/lib/format";
import { useI18n, type Translator } from "@/lib/i18n";
import { aggregateMeta, buildProgression } from "@/lib/meta";

type ProgressionSearch = { tag?: string };

export const Route = createFileRoute("/progression")({
  validateSearch: (search: Record<string, unknown>): ProgressionSearch => ({ tag: typeof search.tag === "string" ? search.tag : undefined }),
  component: ProgressionPage,
});

function ProgressionPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tag = search.tag ? normalizeTag(search.tag) : null;
  const [draft, setDraft] = useState(search.tag || "");
  const [showLocked, setShowLocked] = useState(false);
  const catalogQuery = useQuery(brawlData.brawlers());
  const mapsQuery = useQuery({ ...brawlData.maps(), enabled: Boolean(tag) });
  const eventsQuery = useQuery({ ...brawlData.events(), enabled: Boolean(tag) });
  const metaQuery = useQuery({ ...brawlData.meta("all"), enabled: Boolean(tag) });
  const playerQuery = useQuery({
    ...brawlData.player(tag),
    enabled: Boolean(tag),
  });
  const catalogMap = useMemo(() => new Map((catalogQuery.data || []).map((item) => [item.id, item])), [catalogQuery.data]);
  const mapMap = useMemo(() => new Map((mapsQuery.data || []).map((item) => [item.id, item])), [mapsQuery.data]);
  const activeMapIds = useMemo(() => new Set((eventsQuery.data || []).map((event) => event.event?.id).filter((id): id is number => typeof id === "number")), [eventsQuery.data]);
  const metaRows = useMemo(() => {
    const allStats = metaQuery.data?.stats || [];
    const liveStats = activeMapIds.size ? allStats.filter((stat) => activeMapIds.has(stat.mapId)) : [];
    return aggregateMeta(liveStats.length ? liveStats : allStats, "brawler", catalogMap, mapMap);
  }, [activeMapIds, catalogMap, mapMap, metaQuery.data]);
  const progression = useMemo(() => playerQuery.data ? buildProgression(playerQuery.data.player, catalogQuery.data || [], metaRows) : [], [catalogQuery.data, metaRows, playerQuery.data]);
  const owned = progression.filter((row) => row.unlocked);
  const totals = progression.reduce((result, row) => ({ points: result.points + row.pointsRemaining, powerCoins: result.powerCoins + row.powerCoinsRemaining, loadoutCoins: result.loadoutCoins + row.loadoutCoinsRemaining, completion: result.completion + row.coreCompletion }), { points: 0, powerCoins: 0, loadoutCoins: 0, completion: 0 });
  const readiness = accountReadiness(progression);
  const priorities = [...owned].filter((row) => row.pointsRemaining || row.loadoutCoinsRemaining).sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 12);
  const tableRows = [...progression].filter((row) => showLocked || row.unlocked).sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.priorityScore - a.priorityScore);
  const player = playerQuery.data?.player;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeTag(draft);
    if (normalized) void navigate({ search: { tag: normalized } });
  };

  type ProgressionRow = (typeof progression)[number];
  const costColumns: DataTableColumn<ProgressionRow>[] = [
    {
      key: "brawler",
      header: t("common.brawlers"),
      role: "entity",
      cell: (row) => (
        <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(row.id) }} className="flex min-w-0 items-center gap-2 hover:text-primary">
          <img src={brawlerBorderUrl(row.id)} alt="" className="size-6 shrink-0 rounded-sm" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{row.name}</span>
            <span className="block truncate text-caption text-muted-foreground">{row.unlocked ? t("progression.trophies", { count: trophies(row.trophies) }) : t("progression.notUnlocked")}</span>
          </span>
        </Link>
      ),
    },
    { key: "power", header: t("progression.power"), role: "text", width: "80px", cell: (row) => <Badge tone={row.power === 11 ? "positive" : "neutral"}>{row.power}</Badge> },
    { key: "completion", header: t("progression.completion"), role: "metric", primary: true, width: "112px", cell: (row) => formatPercent(row.coreCompletion) },
    { key: "points", header: t("progression.powerPoints"), role: "metric", width: "112px", cell: (row) => trophies(row.pointsRemaining) },
    { key: "coins", header: t("progression.powerCoins"), role: "metric", width: "112px", cell: (row) => trophies(row.powerCoinsRemaining) },
    { key: "loadout", header: t("progression.loadoutCoins"), role: "metric", width: "120px", cell: (row) => trophies(row.loadoutCoinsRemaining) },
  ];

  return (
    <Page className="flex flex-col gap-5">
      <PageHeader
        title={t("progression.title")}
        description={t("progression.description")}
        meta={
          <form onSubmit={submit} className="flex w-full max-w-md gap-2 sm:w-96">
            <Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="#PLAYER_TAG" aria-label={t("progression.playerTag")} className="flex-1" />
            <Button type="submit" variant="primary">{t("progression.buildPlan")}</Button>
          </form>
        }
      />

      {!tag ? <EmptyState title={t("progression.empty")} detail={t("progression.emptyDetail")} /> : null}
      {tag && (playerQuery.isLoading || catalogQuery.isLoading || metaQuery.isLoading || eventsQuery.isLoading) ? <PageStatus tone="loading">{t("progression.loading")}</PageStatus> : null}
      {playerQuery.error ? <PageStatus tone="error">{playerQuery.error instanceof Error ? playerQuery.error.message : t("progression.loadFailed")}</PageStatus> : null}

      {player ? (
        <>
          <PlayerHeader
            headingLevel={2}
            game="brawl-stars"
            name={player.name}
            tag={player.tag}
            href={`/players?${new URLSearchParams({ tag: player.tag })}`}
            avatar={<Avatar src={profileIconUrl(player.icon?.id)} />}
            badges={<Badge>{t("player.liveProfile")}</Badge>}
            meta={[t("progression.trophies", { count: trophies(player.trophies) })]}
            stats={[
              { label: t("progression.unlocked"), value: `${owned.length}/${progression.length}` },
              { label: t("progression.readiness"), value: `${readiness.grade} · ${readiness.score}`, hint: t("progression.readinessDetail") },
              { label: t("progression.coreCompletion"), value: formatPercent(progression.length ? totals.completion / progression.length : 0), hint: t("progression.acrossReleased") },
              { label: t("progression.pointsRemaining"), value: trophies(totals.points), hint: t("progression.estimatedPower11") },
              { label: t("progression.powerCoins"), value: trophies(totals.powerCoins), hint: t("progression.estimatedLevelCost") },
              { label: t("progression.loadoutCoins"), value: trophies(totals.loadoutCoins), hint: t("progression.loadoutTarget") },
            ]}
          />

          <Notice tone="warning" title={t("progression.estimatesTitle")}>{t("progression.estimatesDetail")}</Notice>

          <section aria-labelledby="progression-recommended">
            <div className="mb-3">
              <h2 id="progression-recommended" className="text-title-lg font-semibold">{t("progression.recommended")}</h2>
              <p className="text-sm text-muted-foreground">{t("progression.recommendedDetail")}</p>
            </div>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {priorities.map((row, index) => (
                <li key={row.id}>
                  <Link to="/brawlers/$brawlerId" params={{ brawlerId: String(row.id) }} className="flex items-center gap-3 rounded-card border border-border bg-card p-2.5 transition-colors hover:border-input hover:bg-secondary">
                    <span className="w-5 text-center text-caption text-sc-fg-3 tabular-nums">{index + 1}</span>
                    <img src={brawlerBorderUrl(row.id)} alt="" className="size-10 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate font-semibold">{row.name}</strong>
                      <span className="block truncate text-caption text-muted-foreground">{t("progression.powerRecommendation", { power: row.power, recommendation: recommendationLabel(row.recommendation, t) })}</span>
                      <span className="block text-caption tabular-nums">{t("progression.resources", { points: trophies(row.pointsRemaining), coins: trophies(row.powerCoinsRemaining + row.loadoutCoinsRemaining) })}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            {!priorities.length ? <EmptyState title={t("progression.complete")} detail={t("progression.completeDetail")} /> : null}
          </section>

          <section aria-labelledby="progression-costs" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="progression-costs" className="text-title-lg font-semibold">{t("progression.costs")}</h2>
              <Button size="sm" variant={showLocked ? "primary" : "secondary"} aria-pressed={showLocked} onClick={() => setShowLocked((value) => !value)}>{showLocked ? t("progression.includingLocked") : t("progression.ownedOnly")}</Button>
            </div>
            <DataTable
              caption={t("progression.costs")}
              columns={costColumns}
              rows={tableRows}
              getRowKey={(row) => String(row.id)}
              expandLabel={(row) => t("common.showDetails", { name: row.name })}
              detailsLabel={t("common.details")}
            />
          </section>
        </>
      ) : null}
    </Page>
  );
}

function recommendationLabel(value: string, t: Translator): string {
  const keys: Record<string, Parameters<Translator>[0]> = {
    "Unlock first": "progression.recommendUnlock",
    "Reach Power 7 for a gadget": "progression.recommendPower7",
    "Reach Power 9 for a Star Power": "progression.recommendPower9",
    "Finish the Power 11 upgrade": "progression.recommendPower11",
    "Complete a competitive loadout": "progression.recommendLoadout",
    "Core competitive loadout complete": "progression.recommendComplete",
  };
  const key = keys[value];
  return key ? t(key) : t("progression.recommendUnknown");
}

function accountReadiness(rows: ReturnType<typeof buildProgression>) {
  if (!rows.length) return { score: 0, grade: "D" };
  const owned = rows.filter((row) => row.unlocked);
  const collectionScore = (owned.length / rows.length) * 100;
  const competitiveScore = owned.length
    ? owned.reduce((sum, row) => {
      const loadoutCompletion = Math.max(0, 100 - (row.loadoutCoinsRemaining / 5_000) * 100);
      return sum + row.coreCompletion * 0.7 + loadoutCompletion * 0.3;
    }, 0) / owned.length
    : 0;
  const score = Math.round(collectionScore * 0.4 + competitiveScore * 0.6);
  const grade = score >= 90 ? "S" : score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";
  return { score, grade };
}
