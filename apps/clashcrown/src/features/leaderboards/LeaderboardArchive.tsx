import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConvex } from "convex/react";
import {
  Button,
  EmptyState,
  FilterBar,
  LeaderboardTable,
  Notice,
  SectionHeader,
  Select,
  StatCard,
  StatGrid,
  type DataTableColumn,
  type LeaderboardMetric,
} from "@statsconnect/site-ui";
import { stripSupercellColorTags } from "@/lib/clash/format";
import {
  leaderboardBoardsQuery,
  leaderboardSnapshotQuery,
  leaderboardSnapshotsQuery,
  type HistoricalLeaderboard,
  type HistoricalLeaderboardDetail,
} from "@/lib/history";

const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
type Entry = HistoricalLeaderboardDetail["entries"][number];

/** The `?view=history` tab: browse every captured board and compare two observations. */
export function LeaderboardArchive() {
  const convex = useConvex();
  const [chosenBoard, setChosenBoard] = useState<string>();
  const [chosenSnapshot, setChosenSnapshot] = useState<string>();
  const [chosenComparison, setChosenComparison] = useState<string>();
  const boardsQuery = useQuery({
    queryKey: ["historical-leaderboards"],
    queryFn: () => convex.query(leaderboardBoardsQuery, { limit: 120 }),
    retry: false,
  });
  const boards = boardsQuery.data ?? [];
  const boardKey = chosenBoard ?? boards[0]?.key;
  const activeBoard = boards.find((board) => board.key === boardKey);
  const snapshotsQuery = useQuery({
    queryKey: ["leaderboard-snapshots", boardKey],
    queryFn: () => boardKey ? convex.query(leaderboardSnapshotsQuery, { boardKey, limit: 80 }) : Promise.resolve([]),
    enabled: Boolean(boardKey),
    retry: false,
  });
  const snapshots = snapshotsQuery.data ?? [];

  useEffect(() => {
    setChosenSnapshot(undefined);
    setChosenComparison(undefined);
  }, [boardKey]);

  const snapshotId = chosenSnapshot ?? snapshots[0]?.id;
  const selectedSnapshot = snapshots.find((snapshot) => snapshot.id === snapshotId);
  const defaultComparison = useMemo(() => snapshots.find((snapshot) => snapshot.id !== snapshotId), [snapshotId, snapshots]);
  const comparisonSelection = chosenComparison === "none" ? undefined : chosenComparison ?? defaultComparison?.id;
  const selectedComparison = snapshots.find((snapshot) => snapshot.id === comparisonSelection);
  const detailQuery = useQuery({
    queryKey: ["leaderboard-history-detail", selectedSnapshot?.id, selectedComparison?.id],
    queryFn: () => selectedSnapshot
      ? convex.query(leaderboardSnapshotQuery, {
          snapshotId: selectedSnapshot.id,
          ...(selectedComparison ? { compareToId: selectedComparison.id } : {}),
          limit: 100,
        })
      : Promise.resolve(null),
    enabled: Boolean(selectedSnapshot),
    retry: false,
  });

  if (boardsQuery.error) return <Notice tone="negative">The historical board catalog could not be loaded.</Notice>;
  if (!boardsQuery.isLoading && !boards.length) {
    return (
      <EmptyState
        title="No leaderboard observations yet"
        detail="Open a live leaderboard or let the crawler complete a discovery pass. History begins with that real API response; earlier boards are not backfilled from guesses."
        action={<Button href="/leaderboards" size="sm">Open live leaderboards</Button>}
      />
    );
  }

  return (
    <div className="sc-stack">
      <FilterBar
        label="Leaderboard history controls"
        filters={(
          <>
            <Select
              size="sm"
              label="API board"
              value={boardKey ?? null}
              placeholder="Loading boards…"
              disabled={!boards.length}
              onValueChange={setChosenBoard}
              options={boards.map((board) => ({ value: board.key, label: `${board.name} · ${kindLabel(board)}` }))}
            />
            <Select
              size="sm"
              label="Observation"
              value={snapshotId ?? null}
              placeholder="No observations"
              disabled={!snapshots.length}
              onValueChange={setChosenSnapshot}
              options={snapshots.map((snapshot) => ({ value: snapshot.id, label: dateTime.format(snapshot.observedAt) }))}
            />
            <Select
              size="sm"
              label="Compare against"
              value={selectedComparison?.id ?? "none"}
              disabled={snapshots.length < 2}
              onValueChange={setChosenComparison}
              options={[
                { value: "none", label: "No comparison" },
                ...snapshots.filter((snapshot) => snapshot.id !== snapshotId).map((snapshot) => ({ value: snapshot.id, label: dateTime.format(snapshot.observedAt) })),
              ]}
            />
          </>
        )}
      />
      {activeBoard ? (
        <section aria-label="Board coverage" className="sc-stack">
          <StatGrid columns={3}>
            <StatCard label="First captured" value={dateTime.format(activeBoard.firstObservedAt)} />
            <StatCard label="Changed snapshots" value={activeBoard.snapshotCount.toLocaleString()} />
            <StatCard label="Last checked" value={dateTime.format(activeBoard.lastObservedAt)} />
          </StatGrid>
          <p className="sc-caption">{snapshots.length < activeBoard.snapshotCount ? `Showing the newest ${snapshots.length} retained observations.` : "All retained observations are available in this picker."}</p>
        </section>
      ) : null}
      {snapshotsQuery.error || detailQuery.error ? <Notice tone="negative">Those snapshots could not be compared right now.</Notice> : null}
      {!snapshotsQuery.isLoading && boardKey && !snapshots.length ? (
        <EmptyState title="No saved rows for this board" detail="The board is known, but a ranked result has not been captured yet." />
      ) : (
        <HistoryTable detail={detailQuery.data ?? undefined} loading={boardsQuery.isLoading || snapshotsQuery.isLoading || detailQuery.isLoading} />
      )}
    </div>
  );
}

function HistoryTable({ detail, loading }: { detail?: HistoricalLeaderboardDetail; loading: boolean }) {
  const isClan = detail?.board.kind === "clans" || detail?.board.kind === "clanwars";
  const metrics = useMemo<LeaderboardMetric<Entry>[]>(() => [{
    key: "score",
    header: detail?.board.kind === "clanwars" ? "War trophies" : detail?.board.kind === "clans" ? "Clan score" : "Score",
    value: (entry) => entry.score ?? entry.trophies,
    primary: true,
  }], [detail?.board.kind]);
  const extra = useMemo<DataTableColumn<Entry>[]>(() => [{
    key: "change",
    header: "Change",
    role: "metric",
    width: "136px",
    cell: (entry) => entry.rankChange === undefined && entry.scoreChange === undefined
      ? <span className="sc-muted">New / not compared</span>
      : (
        <span className={`cr-delta cr-delta--${entry.rankChange && entry.rankChange > 0 ? "up" : entry.rankChange && entry.rankChange < 0 ? "down" : "flat"}`}>
          {entry.rankChange !== undefined ? `${entry.rankChange > 0 ? "+" : ""}${entry.rankChange} ranks` : null}
          {entry.scoreChange !== undefined ? <small>{entry.scoreChange > 0 ? "+" : ""}{entry.scoreChange.toLocaleString()} score</small> : null}
        </span>
      ),
  }], []);

  return (
    <section className="sc-stack" aria-label={detail?.board.name ?? "Saved leaderboard"}>
      {detail ? <SectionHeader title={detail.board.name} /> : null}
      <LeaderboardTable
        rows={detail?.entries ?? []}
        getRowKey={(entry) => entry.tag}
        getRank={(entry) => entry.rank}
        caption={detail?.board.name ?? "Saved leaderboard"}
        entityHeader={isClan ? "Clan" : "Player"}
        entity={(entry) => ({ name: stripSupercellColorTags(entry.name), href: `${isClan ? "/clans" : "/players"}/${entry.tag}`, sub: `#${entry.tag}` })}
        metrics={metrics}
        extraColumns={extra}
        loading={loading && !detail}
        empty="The API returned no ranked entries in this observation."
      />
      {detail ? (
        <p className="sc-caption">
          Captured {dateTime.format(detail.snapshot.observedAt)} from the official API. {detail.comparedAt
            ? `Changes compare with ${dateTime.format(detail.comparedAt)}.`
            : "Choose a second observation to calculate changes."} The archive stores at most the top 200 entries per snapshot; changed snapshots roll off after two years, while each board’s first capture is retained.
        </p>
      ) : null}
    </section>
  );
}

function kindLabel(board: HistoricalLeaderboard) {
  if (board.kind === "event") return "Event / season board";
  if (board.kind === "clanwars") return "Clan wars";
  return board.kind === "clans" ? "Clan ranking" : "Player ranking";
}
