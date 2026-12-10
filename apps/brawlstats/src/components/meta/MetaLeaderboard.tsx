import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, DataTable, Input, RateBar, Skeleton, rateScale, type DataTableColumn, type SortState } from "@statsconnect/site-ui";
import { formatPercent } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { BoardRow, BoardSortKey, SortDirection } from "@/lib/meta-board";
import { BrawlerPortrait, brawlerName, signed, TierBadge, type MetaLookups } from "./shared";

const PAGE = 100;

export function MetaLeaderboard({ rows, lookups, sort, dir, query, selected, onSort, onQuery, onSelect }: {
  rows: BoardRow[];
  lookups: MetaLookups;
  sort: BoardSortKey;
  dir: SortDirection;
  query: string;
  selected?: number;
  onSort: (key: BoardSortKey) => void;
  onQuery: (value: string) => void;
  onSelect: (id: number) => void;
}) {
  const { t, number } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const needle = query.trim().toLowerCase();
  const filtered = needle ? rows.filter((row) => brawlerName(lookups, row.brawlerId).toLowerCase().includes(needle)) : rows;
  const visible = expanded ? filtered : filtered.slice(0, PAGE);
  // Rank always reflects score order, whatever the visible sort.
  const rank = useMemo(() => new Map([...rows].sort((a, b) => b.score - a.score).map((row, index) => [row.brawlerId, index + 1])), [rows]);
  const useMax = useMemo(() => rateScale(rows.map((row) => row.useRate / 100)), [rows]);

  const columns = useMemo<DataTableColumn<BoardRow>[]>(() => {
    const metric = (key: BoardSortKey, header: string, cell: (row: BoardRow) => React.ReactNode, extra: Partial<DataTableColumn<BoardRow>> = {}): DataTableColumn<BoardRow> => ({
      key,
      header,
      role: "metric",
      sortValue: () => 0,
      cell,
      ...extra,
    });
    return [
      { key: "rank", header: "#", role: "rank", cell: (row) => <span className="sc-num text-muted-foreground">{rank.get(row.brawlerId)}</span> },
      {
        key: "brawler",
        header: t("meta.brawler"),
        role: "entity",
        cell: (row) => (
          <button
            type="button"
            onClick={() => onSelect(row.brawlerId)}
            aria-pressed={selected === row.brawlerId}
            className="flex min-w-0 items-center gap-2 rounded-sm text-left outline-none hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            <BrawlerPortrait id={row.brawlerId} name="" className="size-6" />
            <span className="min-w-0">
              <span className={row.qualified ? "block truncate font-medium" : "block truncate font-medium text-muted-foreground"}>{brawlerName(lookups, row.brawlerId)}</span>
              {!row.qualified ? <span className="block text-caption text-sc-fg-3">{t("meta.lowSample")}</span> : null}
            </span>
            <TierBadge tier={row.tier} className="ml-1 max-sm:hidden" />
          </button>
        ),
      },
      metric("score", t("meta.score"), (row) => row.score.toFixed(1), { primary: true, width: "88px" }),
      metric("win", t("meta.winRate"), (row) => <RateBar value={row.winRate / 100}>{formatPercent(row.winRate)}</RateBar>, { width: "128px" }),
      metric("use", t("meta.useRate"), (row) => <RateBar value={row.useRate / 100} kind="usage" max={useMax}>{formatPercent(row.useRate, 2)}</RateBar>, { width: "128px" }),
      metric("delta", t("meta.useDelta"), (row) => (
        <span className={row.useDelta === null ? "text-muted-foreground" : row.useDelta >= 0 ? "text-positive" : "text-negative"}>
          {row.useDelta === null ? "—" : signed(row.useDelta)}
        </span>
      ), { width: "96px" }),
      metric("star", t("meta.starShort"), (row) => formatPercent(row.starRate), { width: "88px" }),
      metric("picks", t("meta.picks"), (row) => number(row.picks), { width: "96px" }),
    ];
  }, [lookups, number, onSelect, rank, selected, t, useMax]);

  const sortState: SortState = { key: sort, direction: dir === "desc" ? "descending" : "ascending" };

  return (
    <div className="flex flex-col gap-3">
      <Input
        size="sm"
        type="search"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder={t("meta.searchBrawlers")}
        aria-label={t("meta.searchBrawlers")}
        icon={<Search />}
        className="max-w-xs"
      />
      <DataTable
        caption={t("meta.boardTitle")}
        columns={columns}
        rows={visible}
        getRowKey={(row) => String(row.brawlerId)}
        sort={sortState}
        manualSort
        onSortChange={(next) => {
          if (next && next.key !== "rank" && next.key !== "brawler") onSort(next.key as BoardSortKey);
          else if (!next) onSort(sort);
        }}
        empty={t("meta.noMatches", { query })}
        expandLabel={(row) => t("common.showDetails", { name: brawlerName(lookups, row.brawlerId) })}
        detailsLabel={t("common.details")}
      />
      {filtered.length > PAGE ? (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => setExpanded((value) => !value)}>
            {expanded ? t("meta.showTop", { count: PAGE }) : t("meta.showAll", { count: filtered.length })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function MetaLeaderboardSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton width={256} height={28} />
      {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} shape="block" height={40} />)}
    </div>
  );
}
