import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useConvex } from "convex/react";
import { Badge, Button, Card, CardBody, CardHeader, DataTable, EmptyState, ProfilePage, SectionHeader, StatCard, StatGrid, type StatCardProps } from "@statsconnect/site-ui";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { playerHistoryQuery, type PathSnapshot, type PlayerHistorySnapshot } from "@/lib/history";
import { useI18n } from "@/lib/i18n";
import { useProfileTabs } from "./profileHeader";

const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default function PlayerHistoryPage() {
  const params = useParams({ strict: false });
  const tag = typeof params.tag === "string" ? params.tag.replace(/^#/, "").toUpperCase() : "";
  if (!isConvexConfigured) return <PageSetup feature="player history" />;
  if (!tag) return <PageError message="A player tag is required to open history." />;
  return <PlayerHistory tag={tag} />;
}

function formatNumber(value?: number) {
  return value === undefined ? "—" : value.toLocaleString();
}

function PlayerHistory({ tag }: { tag: string }) {
  const convex = useConvex();
  const { t } = useI18n();
  const tabs = useProfileTabs(tag, "history");
  const query = useQuery({
    queryKey: ["player-history", tag],
    queryFn: () => convex.query(playerHistoryQuery, { tag, limit: 80 }),
    retry: false,
  });
  const snapshots = query.data ?? [];
  const latest = snapshots.find((snapshot) => snapshot.source === "api_profile");
  const name = latest?.name ?? `#${tag}`;

  useDocumentHead(query.isLoading || query.error ? {} : {
    title: `${name} History | StatsConnect · Clash Royale statistics`,
    description: "Timestamped StatsConnect Clash Royale player observations and API-provided Path of Legends snapshots.",
  });

  if (query.isLoading) return <PageLoading label="observed player history" />;
  if (query.error) return <PageError message="StatsConnect could not read this player’s Clash Royale history right now." />;

  const newest = snapshots[0];
  const stats: StatCardProps[] = [
    { label: t("profile.trophies"), value: formatNumber(newest?.trophies) },
    { label: t("profile.best"), value: formatNumber(newest?.bestTrophies) },
    { label: t("profile.battles"), value: formatNumber(newest?.totals?.battleCount) },
    { label: t("profile.wins"), value: formatNumber(newest?.totals?.wins) },
    { label: "Cards owned", value: formatNumber(newest?.collection?.cardsOwned) },
    { label: "Maxed cards", value: formatNumber(newest?.collection?.maxedCards) },
  ];

  return (
    <ProfilePage
      header={{
        name,
        tag: `#${tag}`,
        game: "clash-royale",
        group: latest?.clanName ? { name: latest.clanName, href: latest.clanTag ? `/clans/${latest.clanTag.replace(/^#/, "")}` : undefined } : undefined,
        meta: [latest?.arenaName, newest ? `observed ${dateTime.format(newest.lastObservedAt)}` : null].filter(Boolean),
        stats: snapshots.length ? stats : [],
        tabs,
        tabsLabel: t("player.sections"),
      }}
    >
      <p className="sc-muted">A timeline of this player’s observed trophy, collection, deck, and clan changes. It begins when StatsConnect first sees a change.</p>
      {!snapshots.length ? (
        <EmptyState
          title="No observations yet"
          detail="Load the live player profile once to create the first snapshot. StatsConnect does not fabricate earlier seasons."
          action={<Button size="sm" variant="primary" href={`/players/${tag}`}>Load player profile</Button>}
        />
      ) : (
        <>
          <Coverage snapshots={snapshots} />
          <RankedComparison snapshot={latest} />
          <Timeline snapshots={snapshots} />
        </>
      )}
    </ProfilePage>
  );
}

function Coverage({ snapshots }: { snapshots: PlayerHistorySnapshot[] }) {
  const oldest = snapshots.at(-1)!;
  const newest = snapshots[0]!;
  return (
    <section className="sc-stack" aria-label="History coverage">
      <StatGrid columns={3}>
        <StatCard label="First observed" value={dateTime.format(oldest.observedAt)} />
        <StatCard label="Meaningful changes" value={snapshots.length.toLocaleString()} />
        <StatCard label="Detailed snapshots" value={snapshots.filter((snapshot) => snapshot.source === "api_profile").length.toLocaleString()} />
      </StatGrid>
      <p className="sc-caption">Coverage runs through {dateTime.format(newest.lastObservedAt)}. Repeated views with no change do not create extra entries.</p>
    </section>
  );
}

function RankedComparison({ snapshot }: { snapshot?: PlayerHistorySnapshot }) {
  const path = snapshot?.path;
  const rows: Array<{ label: string; value?: PathSnapshot }> = [
    { label: "Current season snapshot", value: path?.current },
    { label: "Last season snapshot", value: path?.last },
    { label: "Personal-best snapshot", value: path?.best },
  ];
  return (
    <Card aria-labelledby="history-ranked">
      <CardHeader title={<span id="history-ranked">Ranked season comparison</span>} />
      <CardBody className="sc-stack">
        <StatGrid columns={3}>
          {rows.map(({ label, value }) => (
            <StatCard key={label} label={label} value={formatNumber(value?.trophies)} hint={value?.rank ? `Rank #${value.rank.toLocaleString()}` : "No leaderboard placement"} />
          ))}
        </StatGrid>
        <p className="sc-caption">
          Ranked seasons reset. These values compare the current, previous, and best recorded finish as observed {snapshot ? dateTime.format(snapshot.observedAt) : "—"}; season names are not available.
        </p>
      </CardBody>
    </Card>
  );
}

type Row = { snapshot: PlayerHistorySnapshot; previous?: PlayerHistorySnapshot };

function delta(value?: number, prior?: number) {
  if (value === undefined) return <span className="sc-muted">—</span>;
  const change = prior === undefined ? undefined : value - prior;
  return (
    <span className="cr-delta">
      {value.toLocaleString()}
      {change ? <small className={change > 0 ? "cr-delta--up" : "cr-delta--down"}>{change > 0 ? "+" : ""}{change.toLocaleString()}</small> : null}
    </span>
  );
}

function sourceLabel(source: PlayerHistorySnapshot["source"]) {
  if (source === "api_profile") return "Profile snapshot";
  if (source === "battle_log") return "Battle-log update";
  return "Trophy snapshot";
}

function Timeline({ snapshots }: { snapshots: PlayerHistorySnapshot[] }) {
  const rows: Row[] = snapshots.map((snapshot, index) => ({ snapshot, previous: snapshots[index + 1] }));
  return (
    <section className="sc-stack" aria-labelledby="history-changes">
      <SectionHeader id="history-changes" title="Profile changes" />
      <p className="sc-caption">Recorded changes, newest first.</p>
      <DataTable
        columns={[
          {
            key: "when",
            header: "Observed",
            role: "entity",
            cell: ({ snapshot }) => (
              <span className="sc-stack cr-tight">
                <time dateTime={new Date(snapshot.observedAt).toISOString()} className="sc-num">{dateTime.format(snapshot.observedAt)}</time>
                <Badge tone={snapshot.source === "api_profile" ? "info" : "neutral"}>{sourceLabel(snapshot.source)}</Badge>
              </span>
            ),
          },
          { key: "trophies", header: "Trophies", role: "metric", primary: true, width: "104px", cell: ({ snapshot, previous }) => delta(snapshot.trophies, previous?.trophies) },
          { key: "best", header: "Best", role: "metric", width: "96px", cell: ({ snapshot, previous }) => delta(snapshot.bestTrophies, previous?.bestTrophies) },
          { key: "battles", header: "Battles", role: "metric", width: "96px", cell: ({ snapshot, previous }) => delta(snapshot.totals?.battleCount, previous?.totals?.battleCount) },
          { key: "wins", header: "Wins", role: "metric", width: "96px", cell: ({ snapshot, previous }) => delta(snapshot.totals?.wins, previous?.totals?.wins) },
          { key: "cards", header: "Cards owned", role: "metric", width: "104px", cell: ({ snapshot, previous }) => delta(snapshot.collection?.cardsOwned, previous?.collection?.cardsOwned) },
          { key: "levels", header: "Card levels", role: "metric", width: "104px", cell: ({ snapshot, previous }) => delta(snapshot.collection?.totalLevels, previous?.collection?.totalLevels) },
          { key: "maxed", header: "Maxed", role: "metric", width: "88px", cell: ({ snapshot, previous }) => delta(snapshot.collection?.maxedCards, previous?.collection?.maxedCards) },
          { key: "evolutions", header: "Evolutions", role: "metric", width: "96px", cell: ({ snapshot, previous }) => delta(snapshot.collection?.evolvedCards, previous?.collection?.evolvedCards) },
          {
            key: "context",
            header: "Clan · arena",
            role: "text",
            cell: ({ snapshot, previous }) => (
              <span className="sc-caption">
                {snapshot.clanName ?? "No clan recorded"}{previous && snapshot.clanTag !== previous.clanTag ? " · changed" : ""} · {snapshot.arenaName ?? "Arena not recorded"}
                {snapshot.currentDeck?.length ? ` · ${snapshot.currentDeck.length} deck cards` : ""}
              </span>
            ),
          },
        ]}
        rows={rows}
        getRowKey={({ snapshot }) => snapshot.id}
        caption="Profile changes"
        stickyHeader={false}
      />
      <p className="sc-caption">Earlier trophy-only entries may not include deck or collection details. Observations are snapshots, not continuous tracking.</p>
    </section>
  );
}
