import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction, useConvex } from "convex/react";
import { Search } from "lucide-react";
import { AdSenseUnit } from "@statsconnect/monetization";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  FilterBar,
  Input,
  LeaderboardTable,
  Notice,
  RankingPage,
  SectionHeader,
  Select,
  SiteUiLink,
  type DataTableColumn,
  type LeaderboardMetric,
  type TabNavItem,
} from "@statsconnect/site-ui";
import { PageSetup } from "@/components/network/PageStates";
import { badgeImage, NO_CLAN_BADGE_IMAGE } from "@/lib/clash/assets";
import { stripSupercellColorTags } from "@/lib/clash/format";
import type { ApiClanRanking, ApiLeaderboard, ApiLocation, ApiPlayerRanking, RankingKind } from "@/lib/clash/types";
import { demoClanWarRankings, demoClans, demoClansForLocation, demoLeaderboards, demoLocations, demoPlayersForBoard, demoRankingHref } from "@/lib/leaderboardDemoData";
import {
  GLOBAL_LOCATION_ID,
  errorMessage,
  isClashDemoDataMode,
  isConvexConfigured,
  leaderboardAction,
  leaderboardsAction,
  locationsAction,
  rankingsAction,
} from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import {
  leaderboardSnapshotQuery,
  leaderboardSnapshotsQuery,
  type HistoricalLeaderboardDetail,
  type HistoricalLeaderboardSnapshotId,
} from "@/lib/history";
import { publicAsset } from "@/lib/publicAsset";
import { useRouter } from "@/lib/router";
import { LeaderboardArchive } from "./LeaderboardArchive";

type LeaderboardView = RankingKind | "history";
type RankingDataMode = "live" | "demo";

const VIEWS: Array<{ view: LeaderboardView; label: string; caption: string }> = [
  { view: "players", label: "Players", caption: "Top Players" },
  { view: "clans", label: "Clans", caption: "Top Clans" },
  { view: "clanwars", label: "Clan Wars", caption: "Clan Wars" },
  { view: "history", label: "History", caption: "History" },
];

const SCORE_SENTINEL = 2147483647;
const PAGE_SIZES = ["25", "50", "100"] as const;
type PageSize = (typeof PAGE_SIZES)[number];
const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

type DisplayRanking = {
  tag: string;
  name: string;
  rank: number;
  previousRank?: number;
  score?: number;
  previousScore?: number;
  scoreChange?: number;
  clanTag?: string;
  clanName?: string;
  badge?: string;
  members?: number;
  location?: string;
};

export default function LeaderboardsPage() {
  if (isClashDemoDataMode) return <DemoLeaderboards />;
  if (!isConvexConfigured) return <PageSetup feature="leaderboards" />;
  return <Leaderboards />;
}

function viewHref(view: LeaderboardView) {
  return view === "players" ? "/leaderboards" : `/leaderboards?view=${view}`;
}

function viewTabs(active: LeaderboardView): TabNavItem[] {
  return VIEWS.map((item) => ({ label: item.label, href: viewHref(item.view), active: item.view === active }));
}

function useLeaderboardView(): LeaderboardView {
  const router = useRouter();
  return parseLeaderboardView(router.query.view);
}

function rowFilter(rows: DisplayRanking[], query: string) {
  if (!query) return rows;
  return rows.filter((row) => [row.name, row.tag, row.clanName, row.clanTag, row.location].some((value) => value?.toLocaleLowerCase().includes(query)));
}

function DemoLeaderboards() {
  const view = useLeaderboardView();
  const kind = view === "history" ? "players" : view;
  const [locationId, setLocationId] = useState(GLOBAL_LOCATION_ID);
  const [boardId, setBoardId] = useState(demoLeaderboards[0].id);
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<PageSize>("25");
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase());

  useDocumentHead({
    title: "Leaderboards preview | StatsConnect · Clash Royale statistics",
    description: "Local-only demo data for reviewing the Clash Royale rankings interface.",
  });

  const activeBoard = demoLeaderboards.find((board) => board.id === boardId) ?? demoLeaderboards[0];
  const activeLocation = demoLocations.find((location) => location.id === locationId) ?? demoLocations[0];
  const rows = useMemo(() => {
    if (kind === "players") return normalisePlayers(demoPlayersForBoard(activeBoard.id));
    const source = kind === "clanwars" ? demoClanWarRankings : demoClans;
    return normaliseClans(demoClansForLocation(source, locationId), kind);
  }, [activeBoard.id, kind, locationId]);
  const filteredRows = useMemo(() => rowFilter(rows, deferredSearch), [deferredSearch, rows]);

  useEffect(() => {
    setSearch("");
    setPageSize("25");
  }, [boardId, kind, locationId]);

  const scopeName = kind === "players" ? activeBoard.name ?? "Demo season" : activeLocation.name;
  const picker = kind === "players" ? (
    <Select
      size="sm"
      label="Board"
      value={String(activeBoard.id)}
      onValueChange={(value) => setBoardId(Number(value))}
      options={demoLeaderboards.map((board) => ({ value: String(board.id), label: board.name }))}
    />
  ) : (
    <Select
      size="sm"
      label="Region"
      value={String(locationId)}
      onValueChange={(value) => setLocationId(Number(value))}
      options={demoLocations.map((location) => ({ value: String(location.id), label: location.name }))}
    />
  );

  return (
    <RankingPage
      title="Leaderboards"
      eyebrow={<Badge tone="warning">Demo data · local only</Badge>}
      description="Review the rankings interface with deterministic local data. No Convex requests are made in this mode."
      tabs={viewTabs(view)}
      tabsLabel="Leaderboard type"
      filters={view === "history" ? undefined : <RankingFilters kind={kind} picker={picker} search={search} onSearch={setSearch} pageSize={pageSize} onPageSize={setPageSize} />}
    >
      {view === "history" ? (
        <Notice tone="info" title="History requires Convex captures">
          The local preview includes current ranking rows so you can review layout, search, tabs, and responsive behavior. Historical comparisons are unavailable without real Convex captures.
        </Notice>
      ) : (
        <RankingResults
          kind={kind}
          scopeName={scopeName}
          rows={filteredRows}
          sourceTotal={rows.length}
          pageSize={Number(pageSize)}
          query={search}
          archived={false}
          mode="demo"
          insights={<Insights detail={undefined} loading={false} kind={kind} mode="demo" />}
        />
      )}
    </RankingPage>
  );
}

function Leaderboards() {
  const convex = useConvex();
  const view = useLeaderboardView();
  const kind = view === "history" ? "players" : view;
  const isHistory = view === "history";
  const [locationId, setLocationId] = useState(GLOBAL_LOCATION_ID);
  const [boardId, setBoardId] = useState<number>();
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<PageSize>("25");
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase());

  useDocumentHead({
    title: "Leaderboards | StatsConnect · Clash Royale statistics",
    description: "Live Clash Royale player, clan, and clan-war rankings with searchable results and real historical movement from StatsConnect.",
  });

  const getLocations = useAction(locationsAction);
  const getRankings = useAction(rankingsAction);
  const getBoards = useAction(leaderboardsAction);
  const getBoard = useAction(leaderboardAction);

  const locationsQuery = useQuery({
    queryKey: ["locations"],
    queryFn: async () => (await getLocations({})).locations.data.items ?? [],
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !isHistory && kind !== "players",
  });
  const boardsQuery = useQuery({
    queryKey: ["leaderboards"],
    queryFn: async () => namedBoards((await getBoards({})).leaderboards.data.items ?? []),
    staleTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !isHistory && kind === "players",
  });
  const activeBoard = boardId ?? boardsQuery.data?.[0]?.id;
  const boardQuery = useQuery({
    queryKey: ["leaderboard", activeBoard],
    queryFn: async () => (await getBoard({ leaderboardId: activeBoard!, limit: 100 })).leaderboard.data.items ?? [],
    enabled: !isHistory && kind === "players" && typeof activeBoard === "number",
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rankingsQuery = useQuery({
    queryKey: ["rankings", kind, locationId],
    queryFn: async () => (await getRankings({ kind, locationId, limit: 100 })).rankings.data.items ?? [],
    enabled: !isHistory && kind !== "players",
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const boardKey = kind === "players"
    ? typeof activeBoard === "number" ? `event:${activeBoard}` : undefined
    : `rankings:${kind}:${locationId}`;
  const snapshotsQuery = useQuery({
    queryKey: ["leaderboard-snapshots", boardKey, "rankings-desk"],
    queryFn: () => convex.query(leaderboardSnapshotsQuery, { boardKey: boardKey!, limit: 3 }),
    enabled: !isHistory && Boolean(boardKey),
    staleTime: 2 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const snapshots = snapshotsQuery.data ?? [];
  const latestSnapshotId = snapshots[0]?.id;
  const previousSnapshotId = snapshots[1]?.id;
  const historyQuery = useQuery({
    queryKey: ["leaderboard-history-detail", latestSnapshotId, previousSnapshotId, "rankings-desk"],
    queryFn: () => convex.query(leaderboardSnapshotQuery, {
      snapshotId: latestSnapshotId as HistoricalLeaderboardSnapshotId,
      ...(previousSnapshotId ? { compareToId: previousSnapshotId as HistoricalLeaderboardSnapshotId } : {}),
      limit: 100,
    }),
    enabled: !isHistory && Boolean(latestSnapshotId),
    staleTime: 2 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const { global, countries } = useMemo(() => splitLocations(locationsQuery.data ?? []), [locationsQuery.data]);
  const activeBoardName = boardsQuery.data?.find((board) => board.id === activeBoard)?.name;
  const activeLocationName = [...global, ...countries].find((location) => location.id === locationId)?.name ?? "Global";
  const scopeName = kind === "players" ? activeBoardName ?? "Current event" : activeLocationName;
  const activeQuery = kind === "players" ? boardQuery : rankingsQuery;
  const liveRows = useMemo(
    () => kind === "players"
      ? boardQuery.data ? normalisePlayers(boardQuery.data) : undefined
      : rankingsQuery.data ? normaliseClans(rankingsQuery.data as ApiClanRanking[], kind) : undefined,
    [boardQuery.data, kind, rankingsQuery.data],
  );
  const archivedRows = useMemo(() => normaliseHistory(historyQuery.data), [historyQuery.data]);
  const rows = liveRows ?? archivedRows;
  const isArchiveFallback = liveRows === undefined && archivedRows.length > 0;
  const filteredRows = useMemo(() => rowFilter(rows, deferredSearch), [deferredSearch, rows]);

  useEffect(() => {
    setSearch("");
    setPageSize("25");
  }, [activeBoard, kind, locationId]);

  const picker = kind === "players" ? (
    <Select
      size="sm"
      label="Board"
      value={activeBoard === undefined ? null : String(activeBoard)}
      placeholder="Loading boards…"
      disabled={!boardsQuery.data?.length}
      onValueChange={(value) => setBoardId(Number(value))}
      options={(boardsQuery.data ?? []).map((board) => ({ value: String(board.id), label: board.name }))}
    />
  ) : (
    <Select
      size="sm"
      label="Region"
      value={String(locationId)}
      onValueChange={(value) => setLocationId(Number(value))}
      options={[...global, ...countries].map((location) => ({ value: String(location.id), label: location.name }))}
    />
  );

  const loading = activeQuery.isLoading && !rows.length;

  return (
    <RankingPage
      title="Leaderboards"
      description="Compare live player, clan, and Clan War rankings—and see who is moving."
      tabs={viewTabs(view)}
      tabsLabel="Leaderboard type"
      filters={isHistory ? undefined : <RankingFilters kind={kind} picker={picker} search={search} onSearch={setSearch} pageSize={pageSize} onPageSize={setPageSize} />}
    >
      {isHistory ? <LeaderboardArchive /> : (
        <>
          {activeQuery.error && !rows.length ? <Notice tone="negative" title="We couldn’t load that data">{errorMessage(activeQuery.error)}</Notice> : null}
          {loading || rows.length ? (
            <RankingResults
              kind={kind}
              scopeName={scopeName}
              rows={filteredRows}
              sourceTotal={rows.length}
              pageSize={Number(pageSize)}
              query={search}
              loading={loading}
              archived={isArchiveFallback}
              liveError={activeQuery.error ? errorMessage(activeQuery.error) : undefined}
              ad={(
                <AdSenseUnit
                  clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
                  slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
                  serveAds={import.meta.env.PROD}
                  className="cr-ad"
                />
              )}
              insights={<Insights detail={historyQuery.data} loading={snapshotsQuery.isLoading || historyQuery.isLoading} kind={kind} mode="live" />}
            />
          ) : !activeQuery.error ? (
            <EmptyState
              title="No ranked entries yet"
              detail="This board is active but has not published meaningful scores. Try another board or region."
            />
          ) : null}
        </>
      )}
    </RankingPage>
  );
}

function RankingFilters({ kind, picker, search, onSearch, pageSize, onPageSize }: {
  kind: RankingKind;
  picker: ReactNode;
  search: string;
  onSearch: (value: string) => void;
  pageSize: PageSize;
  onPageSize: (value: PageSize) => void;
}) {
  return (
    <FilterBar
      label="Ranking controls"
      filters={(
        <>
          {picker}
          <Select size="sm" label="Rows" value={pageSize} onValueChange={onPageSize} options={PAGE_SIZES.map((size) => ({ value: size, label: size }))} />
        </>
      )}
      search={(
        <Input
          size="sm"
          type="search"
          icon={<Search />}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={kind === "players" ? "Search player, tag, or clan" : "Search clan, tag, or region"}
          aria-label="Search this ranking"
        />
      )}
    />
  );
}

function RankingResults({ kind, scopeName, rows, sourceTotal, pageSize, query, loading = false, archived, liveError, mode = "live", ad, insights }: {
  kind: RankingKind;
  scopeName: string;
  rows: DisplayRanking[];
  sourceTotal: number;
  pageSize: number;
  query: string;
  loading?: boolean;
  archived: boolean;
  liveError?: string;
  mode?: RankingDataMode;
  ad?: ReactNode;
  insights: ReactNode;
}) {
  const visible = rows.slice(0, pageSize);
  const caption = VIEWS.find((item) => item.view === kind)?.caption ?? "Ranking";
  const summary = archived
    ? "Showing the latest saved production capture while the live board is unavailable."
    : mode === "demo" ? `${sourceTotal} demo entries, ranked in preview order.` : `${sourceTotal} live entries, ranked in official order.`;
  const isPlayers = kind === "players";

  const metrics = useMemo<LeaderboardMetric<DisplayRanking>[]>(() => [{
    key: "score",
    header: isPlayers ? "Trophies" : kind === "clanwars" ? "War trophies" : "Clan score",
    value: (row) => row.score,
    primary: true,
  }], [isPlayers, kind]);

  const extraColumns = useMemo<DataTableColumn<DisplayRanking>[]>(() => [
    {
      key: "movement",
      header: "Movement",
      role: "metric",
      width: "140px",
      sortValue: (row) => (row.previousRank ? row.previousRank - row.rank : null),
      cell: (row) => <Movement rankChange={row.previousRank ? row.previousRank - row.rank : undefined} scoreChange={row.scoreChange} />,
    },
    isPlayers
      ? { key: "clan", header: "Clan", role: "text", width: "26%", cell: (row) => row.clanName ? (row.clanTag && mode === "live" ? <SiteUiLink className="sc-link-quiet" href={`/clans/${row.clanTag.replace(/^#/, "")}`}>{stripSupercellColorTags(row.clanName)}</SiteUiLink> : stripSupercellColorTags(row.clanName)) : <span className="sc-muted">No clan</span> }
      : { key: "region", header: "Region", role: "text", width: "22%", cell: (row) => [row.location, typeof row.members === "number" ? `${row.members}/50` : undefined].filter(Boolean).join(" · ") || "—" },
  ], [isPlayers, mode]);

  return (
    <div className="cr-ranking">
      <div className="cr-ranking__main">
        <SectionHeader title="Full ranking" action={<span className="sc-caption">{scopeName} · {summary}</span>} />
        {liveError && archived ? <Notice tone="warning">Live refresh failed: {liveError} The saved capture below is still available.</Notice> : null}
        <LeaderboardTable
          rows={visible}
          getRowKey={(row) => row.tag}
          getRank={(row) => row.rank}
          caption={`${caption} · ${scopeName}`}
          entityHeader={isPlayers ? "Player" : "Clan"}
          entity={(row) => ({
            name: stripSupercellColorTags(row.name),
            href: rankingHref(row, kind, mode),
            icon: row.badge ? <ClanBadge src={row.badge} /> : undefined,
            sub: `#${row.tag.replace(/^#/, "")}`,
          })}
          metrics={metrics}
          extraColumns={extraColumns}
          manualSort={false}
          loading={loading}
          empty={(
            <EmptyState compact title={`No matches for “${query}”`} detail="Try a shorter name, clan, or tag." />
          )}
          expandLabel={(row) => `Show details for ${stripSupercellColorTags(row.name)}`}
        />
        {rows.length > visible.length ? <p className="sc-caption">Showing {visible.length} of {rows.length} matching entries. Choose a larger row count to see more.</p> : null}
        {ad}
      </div>
      {insights}
    </div>
  );
}

function ClanBadge({ src }: { src: string }) {
  const [source, setSource] = useState(src);
  return <img src={publicAsset(source)} alt="" width={24} height={24} loading="lazy" onError={() => source !== NO_CLAN_BADGE_IMAGE && setSource(NO_CLAN_BADGE_IMAGE)} />;
}

function Movement({ rankChange, scoreChange }: { rankChange?: number; scoreChange?: number }) {
  if (rankChange === undefined && scoreChange === undefined) return <span className="sc-muted">—</span>;
  if (rankChange === 0 && (scoreChange === undefined || scoreChange === 0)) return <span className="cr-delta cr-delta--flat">Held rank</span>;
  const tone = rankChange && rankChange > 0 ? "up" : rankChange && rankChange < 0 ? "down" : "flat";
  return (
    <span className={`cr-delta cr-delta--${tone}`}>
      {rankChange !== undefined && rankChange !== 0 ? `${rankChange > 0 ? "+" : ""}${rankChange} ranks` : "Same rank"}
      {scoreChange !== undefined && scoreChange !== 0 ? <small>{scoreChange > 0 ? "+" : ""}{scoreChange.toLocaleString()} score</small> : null}
    </span>
  );
}

function Insights({ detail, loading, kind, mode = "live" }: { detail: HistoricalLeaderboardDetail | null | undefined; loading: boolean; kind: RankingKind; mode?: RankingDataMode }) {
  const movers = useMemo(() => detail?.entries.filter((entry) => typeof entry.rankChange === "number" && entry.rankChange > 0).sort((a, b) => (b.rankChange ?? 0) - (a.rankChange ?? 0)).slice(0, 5) ?? [], [detail]);
  const movementDescription = mode === "demo" ? "Movement is not calculated for local fixture rows." : "Changes between real StatsConnect captures.";
  const movementEmpty = mode === "demo" ? "Movement is unavailable in this fixture preview; real Convex captures are required." : "This board needs two changed captures before movement analysis appears.";
  const archiveDescription = mode === "demo" ? "The local preview does not include saved history." : "What StatsConnect has observed in production.";
  const archiveEmpty = mode === "demo" ? "History requires Convex captures and is unavailable in this local preview." : "The live board works now. Saved comparisons will appear after the crawler records it.";
  return (
    <aside className="cr-ranking__aside" aria-label="Ranking insights">
      <Card>
        <CardHeader title="Biggest movers" />
        <CardBody className="sc-stack">
          <p className="sc-caption">{movementDescription}</p>
          {loading ? <p className="sc-muted" role="status">Comparing saved observations…</p> : null}
          {!loading && movers.length ? (
            <ol className="cr-movers">
              {movers.map((entry) => (
                <li key={entry.tag}>
                  <SiteUiLink className="sc-link-quiet" href={kind === "players" ? `/players/${entry.tag}` : `/clans/${entry.tag}`}>{stripSupercellColorTags(entry.name)}</SiteUiLink>
                  <span className="sc-caption sc-num">Now #{entry.rank}</span>
                  <span className="cr-delta cr-delta--up sc-num">+{entry.rankChange}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {!loading && detail && !movers.length ? <p className="sc-muted">No upward rank changes in the two newest saved captures.</p> : null}
          {!loading && !detail ? <p className="sc-muted">{movementEmpty}</p> : null}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Saved history" />
        <CardBody className="sc-stack">
          <p className="sc-caption">{archiveDescription}</p>
          {detail ? (
            <dl className="cr-facts">
              <div><dt>Changed captures</dt><dd>{detail.board.snapshotCount.toLocaleString()}</dd></div>
              <div><dt>First observed</dt><dd>{dateTime.format(detail.board.firstObservedAt)}</dd></div>
              <div><dt>Latest check</dt><dd>{dateTime.format(detail.snapshot.lastObservedAt)}</dd></div>
              <div><dt>Compared with</dt><dd>{detail.comparedAt ? dateTime.format(detail.comparedAt) : "Waiting for a change"}</dd></div>
            </dl>
          ) : <p className="sc-muted">{archiveEmpty}</p>}
          <Button href="/leaderboards?view=history" size="sm" variant="ghost">Explore every captured board ↗</Button>
        </CardBody>
      </Card>
    </aside>
  );
}

function splitLocations(locations: ApiLocation[]) {
  const global = locations.filter((location) => !location.isCountry);
  const countries = locations.filter((location) => location.isCountry).sort((a, b) => a.name.localeCompare(b.name));
  return { global: global.length ? global : [{ id: GLOBAL_LOCATION_ID, name: "Global" }], countries };
}

function namedBoards(boards: ApiLeaderboard[]) {
  const byName = new Map<string, ApiLeaderboard & { name: string }>();
  for (const board of boards) {
    if (!board.name) continue;
    const existing = byName.get(board.name);
    if (!existing || board.id > existing.id) byName.set(board.name, { ...board, name: board.name });
  }
  return [...byName.values()].sort((a, b) => b.id - a.id);
}

function normalisePlayers(rows: ApiPlayerRanking[]): DisplayRanking[] {
  return rows.map((row, index) => ({ tag: row.tag, name: row.name, rank: row.rank ?? index + 1, previousRank: row.previousRank, score: row.score === SCORE_SENTINEL ? undefined : row.score, clanTag: row.clan?.tag, clanName: row.clan?.name }));
}

function normaliseClans(rows: ApiClanRanking[], kind: RankingKind): DisplayRanking[] {
  return rows.map((row, index) => ({ tag: row.tag, name: row.name, rank: row.rank ?? index + 1, previousRank: row.previousRank, score: kind === "clanwars" ? row.clanWarTrophies : row.clanScore, badge: badgeImage(row.badgeId, row.badgeUrls), members: row.members, location: row.location?.name }));
}

function normaliseHistory(detail: HistoricalLeaderboardDetail | null | undefined): DisplayRanking[] {
  return detail?.entries.map((entry) => ({ tag: entry.tag, name: entry.name, rank: entry.rank, previousRank: entry.previousRank, score: entry.score ?? entry.trophies, previousScore: entry.previousScore, scoreChange: entry.scoreChange, clanTag: entry.clanTag, clanName: entry.clanName })) ?? [];
}

function parseLeaderboardView(value: string | string[] | undefined): LeaderboardView {
  if (value === "clans" || value === "clanwars" || value === "history") return value;
  return "players";
}

function rankingHref(row: DisplayRanking, kind: RankingKind, mode: RankingDataMode = "live") {
  if (mode === "demo") return demoRankingHref(kind);
  const tag = row.tag.replace(/^#/, "");
  return kind === "players" ? `/players/${tag}` : `/clans/${tag}`;
}
