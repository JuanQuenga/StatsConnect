import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Clock3,
  Download,
  Share2,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  FilterBar,
  Input,
  Page,
  PageHeader,
  PlayerHeader,
  Select,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  type DataTableColumn,
} from "@statsconnect/site-ui";
import { profileHref } from "@/components/shell/RouterLink";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { clubBadgeUrl, profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { normalizeTag, readableMode, trophies } from "@/lib/format";
import { routePath } from "@/lib/paths";
import { shareContent } from "@/lib/share";
import type {
  ClubActivityEvent,
  ClubActivityType,
  ClubCommunityResponse,
  ClubHistoryResponse,
  ClubProfile,
} from "@/lib/types";
import { useI18n, type Translator } from "@/lib/i18n";

type ClubSearch = { tag?: string };
type ClubMember = NonNullable<ClubProfile["members"]>[number];
type RosterSort = "trophies" | "name" | "role" | "activity" | "change";

export const Route = createFileRoute("/clubs")({
  validateSearch: (search: Record<string, unknown>): ClubSearch => ({
    tag: typeof search.tag === "string" ? search.tag : undefined,
  }),
  component: ClubsPage,
});

function csvCell(value: string | number | undefined): string {
  const text = value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadCsv(filename: string, rows: Array<Array<string | number | undefined>>) {
  const blob = new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function formatDate(timestamp: number | undefined, locale: string, t: Translator) {
  return timestamp
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(timestamp)
    : t("common.notTracked");
}

function relativeAge(timestamp: number | undefined, t: Translator) {
  if (!timestamp) return t("common.notCrawled");
  const days = Math.floor((Date.now() - timestamp) / 86_400_000);
  if (days <= 0) return t("common.today");
  if (days === 1) return t("common.oneDayAgo");
  return t("common.daysAgo", { count: days });
}

function eventText(event: ClubActivityEvent, t: Translator) {
  if (event.type === "join") return t("club.joined", { role: readableMode(event.toRole || "member") });
  if (event.type === "leave") return t("club.left");
  if (event.type === "role_change") {
    return t("club.roleMoved", { from: readableMode(event.fromRole || "member"), to: readableMode(event.toRole || "member") });
  }
  return t((event.trophyDelta || 0) >= 0 ? "club.gained" : "club.lost", { count: trophies(Math.abs(event.trophyDelta || 0)) });
}

function eventIcon(type: ClubActivityType) {
  if (type === "join") return <UserPlus className="size-4 text-positive" />;
  if (type === "leave") return <UserMinus className="size-4 text-negative" />;
  if (type === "role_change") return <ShieldCheck className="size-4 text-info" />;
  return <Activity className="size-4 text-muted-foreground" />;
}

function HistoryChart({ history }: { history: ClubHistoryResponse }) {
  const { t, date } = useI18n();
  const snapshots = history.snapshots;
  if (snapshots.length < 2) {
    return (
      <EmptyState
        title={t("club.historyStarts")}
        detail={t("club.historyStartsDetail")}
      />
    );
  }
  const width = 720;
  const height = 190;
  const padding = 18;
  const trophyValues = snapshots.map((snapshot) => snapshot.trophies);
  const min = Math.min(...trophyValues);
  const max = Math.max(...trophyValues);
  const spread = Math.max(max - min, 1);
  const points = snapshots.map((snapshot, index) => {
    const x = padding + (index / Math.max(snapshots.length - 1, 1)) * (width - padding * 2);
    const y = height - padding - ((snapshot.trophies - min) / spread) * (height - padding * 2);
    return `${x},${y}`;
  }).join(" ");
  const memberPoints = snapshots.map((snapshot, index) => {
    const x = padding + (index / Math.max(snapshots.length - 1, 1)) * (width - padding * 2);
    const y = height - padding - (snapshot.memberCount / 30) * (height - padding * 2);
    return `${x},${y}`;
  }).join(" ");

  return (
    <Card>
      <CardHeader
        level={3}
        title={t("club.trajectory")}
        action={
          <span className="flex gap-3 text-caption text-muted-foreground">
            <span><i className="mr-1 inline-block size-2 rounded-full bg-chart-1" />{t("common.trophies")}</span>
            <span><i className="mr-1 inline-block size-2 rounded-full bg-chart-2" />{t("common.members")}</span>
          </span>
        }
      />
      <CardBody>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" role="img" aria-label={t("club.historyAria")}>
          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} className="stroke-border" />
          <polyline points={points} fill="none" className="stroke-chart-1" strokeWidth="3" strokeLinejoin="round" />
          <polyline points={memberPoints} fill="none" className="stroke-chart-2" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        <div className="flex justify-between gap-3 text-caption text-sc-fg-3 tabular-nums">
          <span>{date(snapshots[0].recordedAt)}</span>
          <span className="text-center">{trophies(min)}–{trophies(max)} {t("common.trophies").toLocaleLowerCase()}</span>
          <span>{date(snapshots.at(-1)!.recordedAt)}</span>
        </div>
      </CardBody>
    </Card>
  );
}

function CommunityActivity({ data }: { data?: ClubCommunityResponse }) {
  const { t } = useI18n();
  if (!data?.clubs.length) return null;
  return (
    <section aria-labelledby="club-recent">
      <h2 id="club-recent" className="mb-3 text-title-lg font-semibold">{t("club.recent")}</h2>
      <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {data.clubs.slice(0, 6).map((club) => (
          <li key={club.tag}>
            <Link to="/clubs" search={{ tag: club.tag }} className="flex items-center gap-3 rounded-card border border-border bg-card p-3 transition-colors hover:border-input hover:bg-secondary">
              <img src={clubBadgeUrl(club.badgeId)} alt="" className="size-10 object-contain" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{club.name}</p>
                <p className="text-caption text-muted-foreground tabular-nums">{club.memberCount}/30 · {trophies(club.trophies)} {t("common.trophies").toLocaleLowerCase()}</p>
              </div>
              <div className="text-right text-caption tabular-nums">
                <p className="text-muted-foreground">{t("club.changes", { count: club.activity7d })}</p>
                <p className={club.trophyChange7d >= 0 ? "text-positive" : "text-negative"}>
                  {club.trophyChange7d >= 0 ? "+" : ""}{trophies(club.trophyChange7d)}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClubsPage() {
  const { t, locale, date } = useI18n();
  const { tag: rawTag } = Route.useSearch();
  const [draft, setDraft] = useState(rawTag || "");
  const [rosterSearch, setRosterSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [rosterSort, setRosterSort] = useState<RosterSort>("trophies");
  const [eventFilter, setEventFilter] = useState<ClubActivityType | "all">("all");
  const tag = rawTag ? normalizeTag(rawTag) : null;

  const clubQuery = useQuery({
    ...brawlData.club(tag),
    enabled: Boolean(tag),
  });
  const historyQuery = useQuery({
    ...brawlData.clubHistory(tag),
    enabled: Boolean(tag && clubQuery.data),
  });
  const communityQuery = useQuery(brawlData.clubCommunity(20));

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const next = normalizeTag(draft);
    if (next) window.location.assign(routePath(`/clubs?tag=${encodeURIComponent(next)}`));
  }

  const club = clubQuery.data;
  const liveMembers = club?.members || [];
  const historyData = historyQuery.data;
  const historyRoster = historyData?.roster;
  const historyEvents = historyData?.events;
  const trackedByTag = useMemo(
    () => new Map((historyRoster || []).map((member) => [member.tag, member])),
    [historyRoster],
  );
  const trophyChangeByTag = useMemo(() => {
    const changes = new Map<string, number>();
    for (const event of historyEvents || []) {
      changes.set(event.playerTag, (changes.get(event.playerTag) || 0) + (event.trophyDelta || 0));
    }
    return changes;
  }, [historyEvents]);
  const roles = useMemo(
    () => [...new Set(liveMembers.map((member) => member.role || "member"))].sort(),
    [liveMembers],
  );
  const members = useMemo(
    () => liveMembers
      .filter((member) => {
        const query = rosterSearch.trim().toLowerCase();
        return (!query || member.name.toLowerCase().includes(query) || member.tag.toLowerCase().includes(query))
          && (roleFilter === "all" || (member.role || "member") === roleFilter);
      })
      .sort((a, b) => {
        if (rosterSort === "name") return a.name.localeCompare(b.name);
        if (rosterSort === "role") return (a.role || "member").localeCompare(b.role || "member");
        if (rosterSort === "activity") return (trackedByTag.get(b.tag)?.lastProfileAt || 0) - (trackedByTag.get(a.tag)?.lastProfileAt || 0);
        if (rosterSort === "change") return (trophyChangeByTag.get(b.tag) || 0) - (trophyChangeByTag.get(a.tag) || 0);
        return b.trophies - a.trophies;
      }),
    [liveMembers, roleFilter, rosterSearch, rosterSort, trophyChangeByTag, trackedByTag],
  );
  const history = historyData;
  const average = liveMembers.length
    ? Math.round(liveMembers.reduce((total, member) => total + member.trophies, 0) / liveMembers.length)
    : 0;
  const filteredEvents = useMemo(
    () => (historyEvents || []).filter((event) => eventFilter === "all" || event.type === eventFilter),
    [eventFilter, historyEvents],
  );

  function exportRoster() {
    downloadCsv(`${(club?.name || "club").replaceAll(" ", "-")}-roster.csv`, [
      [t("common.name"), t("common.tag"), t("common.role"), t("common.trophies"), t("club.trackedChange"), t("club.firstSeen"), t("club.lastProfile")],
      ...members.map((member) => {
        const tracked = trackedByTag.get(member.tag);
        return [member.name, member.tag, member.role, member.trophies, trophyChangeByTag.get(member.tag) || 0, formatDate(tracked?.firstSeenAt, locale, t), formatDate(tracked?.lastProfileAt, locale, t)];
      }),
    ]);
  }

  function exportActivity() {
    downloadCsv(`${(club?.name || "club").replaceAll(" ", "-")}-activity.csv`, [
      [t("common.date"), t("common.player"), t("common.tag"), t("common.event"), t("club.fromRole"), t("club.toRole"), t("club.fromTrophies"), t("club.toTrophies"), t("club.delta")],
      ...filteredEvents.map((event) => [formatDate(event.recordedAt, locale, t), event.playerName, event.playerTag, event.type, event.fromRole, event.toRole, event.fromTrophies, event.toTrophies, event.trophyDelta]),
    ]);
  }

  const roleLabel = (member: ClubMember) => readableMode(member.role || "member");
  const rosterColumns: DataTableColumn<ClubMember>[] = [
    {
      key: "member",
      header: t("club.member"),
      role: "entity",
      cell: (member) => (
        <span className="flex min-w-0 items-center gap-2">
          <img src={profileIconUrl(member.icon?.id)} alt="" className="size-6 shrink-0 rounded-sm object-contain" />
          <span className="min-w-0">
            <Link to="/players" search={{ tag: member.tag }} className="block truncate font-medium hover:text-primary">{member.name}</Link>
            <span className="block truncate text-caption text-muted-foreground">{member.tag}</span>
          </span>
        </span>
      ),
    },
    { key: "role", header: t("common.role"), role: "text", width: "120px", cell: roleLabel },
    {
      key: "last",
      header: t("club.lastProfile"),
      role: "text",
      width: "200px",
      cell: (member) => {
        const tracked = trackedByTag.get(member.tag);
        const staleDays = tracked?.lastProfileAt ? Math.floor((Date.now() - tracked.lastProfileAt) / 86_400_000) : null;
        return (
          <span className="inline-flex items-center gap-2">
            <span className={staleDays !== null && staleDays >= 7 ? "text-negative" : "text-muted-foreground"}>{relativeAge(tracked?.lastProfileAt, t)}</span>
            {staleDays !== null && staleDays >= 7 ? <Badge tone="negative">{t("club.inactive")}</Badge> : null}
          </span>
        );
      },
    },
    {
      key: "change",
      header: t("club.trackedChange"),
      role: "metric",
      width: "144px",
      cell: (member) => {
        const change = trophyChangeByTag.get(member.tag) || 0;
        return <span className={change > 0 ? "text-positive" : change < 0 ? "text-negative" : "text-muted-foreground"}>{change > 0 ? "+" : ""}{trophies(change)}</span>;
      },
    },
    { key: "trophies", header: t("common.trophies"), role: "metric", primary: true, width: "112px", cell: (member) => trophies(member.trophies) },
  ];

  return (
    <Page className="flex flex-col gap-5">
      <PageHeader
        title={t("club.title")}
        description={t("club.description")}
        meta={
          <form onSubmit={onSearch} className="flex w-full max-w-md gap-2 sm:w-96">
            <Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="#CLUB_TAG" aria-label={t("club.enter")} className="flex-1" />
            <Button type="submit" variant="primary">{t("common.load")}</Button>
          </form>
        }
      />

      {!tag ? <EmptyState title={t("club.enter")} detail={t("club.enterDetail")} /> : null}
      {tag && clubQuery.isLoading ? <PageStatus tone="loading">{t("club.loading")}</PageStatus> : null}
      {clubQuery.error ? <PageStatus tone="error">{clubQuery.error instanceof Error ? clubQuery.error.message : t("club.loadFailed")}</PageStatus> : null}

      {club ? (
        <>
          <PlayerHeader
            headingLevel={2}
            game="brawl-stars"
            name={club.name}
            tag={club.tag}
            avatar={<Avatar src={clubBadgeUrl(club.badgeId)} />}
            meta={[
              readableMode(club.type || "unknown"),
              ...(history?.trackedSinceAt ? [<span key="since" className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden />{t("club.trackingSince", { date: date(history.trackedSinceAt) })}</span>] : []),
            ]}
            shareAction={<ClubShareButton name={club.name} tag={club.tag} t={t} />}
            stats={[
              { label: t("common.trophies"), value: trophies(club.trophies || 0) },
              { label: t("common.required"), value: trophies(club.requiredTrophies || 0) },
              { label: t("common.members"), value: `${liveMembers.length}/30` },
              { label: t("common.average"), value: trophies(average) },
              { label: t("club.activeRoster"), value: history ? String(history.summary.activeMembers) : "—" },
              {
                label: t("club.memberMovement"),
                value: history ? `${history.summary.trophyChange >= 0 ? "+" : ""}${trophies(history.summary.trophyChange)}` : "—",
                delta: history && history.summary.trophyChange !== 0 ? { value: "", direction: history.summary.trophyChange > 0 ? "up" : "down" } : undefined,
              },
            ]}
          />
          <p className="-mt-2 max-w-3xl text-sm text-muted-foreground">{club.description || t("club.noDescription")}</p>

          {historyQuery.isLoading ? <PageStatus tone="loading">{t("club.loadingActivity")}</PageStatus> : null}
          {historyQuery.error ? <PageStatus tone="error">{t("club.activityUnavailable")}</PageStatus> : null}

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Tabs defaultValue="roster" className="min-w-0">
              <TabsList>
                <TabsTab value="roster">{t("club.roster")}</TabsTab>
                <TabsTab value="activity">{t("club.activity")} {history?.events.length ? <span className="sc-tab__count sc-num">{history.events.length}</span> : null}</TabsTab>
              </TabsList>
              <TabsPanel value="roster" className="flex flex-col gap-3 pt-3">
                <FilterBar
                  label={t("club.roster")}
                  filters={
                    <>
                      <Select
                        size="sm"
                        label={t("common.role")}
                        value={roleFilter}
                        onValueChange={(value) => setRoleFilter(value || "all")}
                        options={[{ value: "all", label: t("club.allRoles") }, ...roles.map((role) => ({ value: role, label: readableMode(role) }))]}
                      />
                      <Select
                        size="sm"
                        label={t("club.sortTrophies").split(":")[0] || t("club.sortTrophies")}
                        showLabel={false}
                        value={rosterSort}
                        onValueChange={(value) => setRosterSort((value || "trophies") as RosterSort)}
                        options={[
                          { value: "trophies", label: t("club.sortTrophies") },
                          { value: "change", label: t("club.sortChange") },
                          { value: "activity", label: t("club.sortActivity") },
                          { value: "name", label: t("club.sortName") },
                          { value: "role", label: t("club.sortRole") },
                        ]}
                      />
                    </>
                  }
                  search={<Input size="sm" type="search" value={rosterSearch} onChange={(event) => setRosterSearch(event.target.value)} placeholder={t("club.filterRoster")} aria-label={t("club.filterRoster")} />}
                  actions={<Button size="sm" variant="secondary" onClick={exportRoster} icon={<Download />}>{t("club.exportRoster")}</Button>}
                />
                <DataTable
                  caption={t("club.roster")}
                  columns={rosterColumns}
                  rows={members}
                  getRowKey={(member) => member.tag}
                  empty={<EmptyState title={t("club.noMatches")} detail={t("club.noMatchesDetail")} compact />}
                  expandLabel={(member) => t("common.showDetails", { name: member.name })}
                  detailsLabel={t("common.details")}
                />
                <p className="text-caption text-sc-fg-3">{t("club.inactiveDetail")}</p>
              </TabsPanel>
              <TabsPanel value="activity" className="flex flex-col gap-3 pt-3">
                <FilterBar
                  label={t("club.activity")}
                  filters={
                    <Select
                      size="sm"
                      label={t("club.activity")}
                      value={eventFilter}
                      onValueChange={(value) => setEventFilter(value as ClubActivityType | "all")}
                      options={(["all", "join", "leave", "role_change", "trophy_change"] as const).map((type) => ({ value: type, label: type === "all" ? t("club.allChanges") : readableMode(type) }))}
                    />
                  }
                  actions={<Button size="sm" variant="secondary" onClick={exportActivity} icon={<Download />}>{t("club.exportActivity")}</Button>}
                />
                {filteredEvents.length ? (
                  <Card as="ul" className="divide-y divide-border">
                    {filteredEvents.map((event, index) => (
                      <li key={`${event.recordedAt}-${event.playerTag}-${event.type}-${index}`} className="flex gap-3 px-4 py-2.5">
                        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary">{eventIcon(event.type)}</span>
                        <div className="min-w-0 flex-1">
                          <p><Link to="/players" search={{ tag: event.playerTag }} className="font-medium hover:text-primary">{event.playerName}</Link> <span className="text-muted-foreground">{eventText(event, t)}</span></p>
                          <p className="text-caption text-sc-fg-3">{formatDate(event.recordedAt, locale, t)} · {event.playerTag}</p>
                        </div>
                      </li>
                    ))}
                  </Card>
                ) : <EmptyState title={t("club.noChanges")} detail={t("club.noChangesDetail")} />}
              </TabsPanel>
            </Tabs>

            <aside className="flex min-w-0 flex-col gap-4">
              {history ? (
                <Card>
                  <CardBody>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                      {[
                        { Icon: Users, label: t("club.activeRoster"), value: history.summary.activeMembers, tone: "text-info" },
                        { Icon: UserPlus, label: t("club.joins"), value: history.summary.joins, tone: "text-positive" },
                        { Icon: UserMinus, label: t("club.leaves"), value: history.summary.leaves, tone: "text-negative" },
                        { Icon: ShieldCheck, label: t("club.roleMoves"), value: history.summary.roleChanges, tone: "text-info" },
                        { Icon: history.summary.trophyChange >= 0 ? TrendingUp : TrendingDown, label: t("club.memberMovement"), value: `${history.summary.trophyChange >= 0 ? "+" : ""}${trophies(history.summary.trophyChange)}`, tone: history.summary.trophyChange >= 0 ? "text-positive" : "text-negative" },
                      ].map(({ Icon, label, value, tone }) => (
                        <div key={label} className="min-w-0">
                          <p className="flex items-center gap-1.5 text-label uppercase text-muted-foreground"><Icon className={`size-3.5 ${tone}`} aria-hidden />{label}</p>
                          <p className="text-stat tabular-nums">{value}</p>
                        </div>
                      ))}
                    </div>
                  </CardBody>
                </Card>
              ) : null}
              {history ? <HistoryChart history={history} /> : null}
            </aside>
          </div>
        </>
      ) : null}

      <CommunityActivity data={communityQuery.data} />
    </Page>
  );
}

/** Club leaders share one link in Discord and the whole roster lands here. */
function ClubShareButton({ name, tag, t }: { name: string; tag: string; t: Translator }) {
  const [label, setLabel] = useState<string | null>(null);
  async function share() {
    try {
      const result = await shareContent({ title: `${name} · StatsConnect Brawl Stars`, text: `${name} (${tag})`, url: window.location.href });
      setLabel(result === "copied" ? t("profile.linkCopied") : t("profile.shared"));
    } catch {
      setLabel(t("profile.notShared"));
    }
    window.setTimeout(() => setLabel(null), 1800);
  }
  return <Button variant="secondary" onClick={() => void share()} icon={<Share2 />}>{label || t("common.share")}</Button>;
}
