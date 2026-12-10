import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { Search } from "lucide-react";
import { Badge, Button, DataTable, EmptyState, FilterBar, Input, Notice, RankingPage, SectionHeader, type BadgeTone, type DataTableColumn } from "@statsconnect/site-ui";
import { PageSetup } from "@/components/network/PageStates";
import { formatApiDate } from "@/lib/clash/format";
import type { ApiTournament } from "@/lib/clash/types";
import { errorMessage, globalTournamentsAction, isConvexConfigured, searchTournamentsAction } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";

/** Supercell's Global Tournaments plus a name search over open community tournaments. */
export default function TournamentsPage() {
  useDocumentHead({
    title: "Tournaments | StatsConnect · Clash Royale statistics",
    description: "Live Global Tournaments and open community tournaments in Clash Royale.",
  });
  return isConvexConfigured ? <Tournaments /> : <PageSetup feature="tournaments" />;
}

function Tournaments() {
  const getGlobal = useAction(globalTournamentsAction);
  const searchTournaments = useAction(searchTournamentsAction);
  const [draft, setDraft] = useState("");
  const [term, setTerm] = useState("");

  const globalQuery = useQuery({
    queryKey: ["global-tournaments"],
    queryFn: async () => (await getGlobal({})).tournaments.data.items ?? [],
    retry: false,
  });

  const searchQuery = useQuery({
    queryKey: ["tournament-search", term],
    queryFn: async () => (await searchTournaments({ name: term, limit: 50 })).tournaments.data.items ?? [],
    enabled: term.length >= 3,
    retry: false,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTerm(draft.trim());
  }

  return (
    <RankingPage
      title="Tournaments"
      description="Supercell’s Global Tournaments, plus open community tournaments you can search by name."
    >
      <div className="cr-sections">
      <section className="sc-stack" aria-labelledby="tournaments-global">
        <SectionHeader id="tournaments-global" title="Global Tournaments" />
        {globalQuery.error ? (
          <Notice tone="negative">{errorMessage(globalQuery.error)}</Notice>
        ) : (
          <TournamentTable
            caption="Global Tournaments"
            rows={globalQuery.data ?? []}
            loading={globalQuery.isLoading}
            emptyMessage="No Global Tournament is running right now. Supercell starts one roughly twice a month — search below for a community tournament you can join in the meantime."
          />
        )}
        {globalQuery.data?.length ? <p className="sc-caption">Run by Supercell, roughly twice a month.</p> : null}
      </section>

      <section className="sc-stack" aria-labelledby="tournaments-search">
        <SectionHeader id="tournaments-search" title="Search community tournaments" />
        <form onSubmit={submit}>
          <FilterBar
            label="Search community tournaments"
            filters={(
              <span className="cr-inline-form cr-grow">
                <Input
                  icon={<Search />}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Tournament name (min 3 characters)"
                  aria-label="Tournament name"
                />
                <Button type="submit" variant="primary">Search</Button>
              </span>
            )}
          />
        </form>
      </section>

      {term.length >= 3 ? (
        <section className="sc-stack" aria-labelledby="tournaments-results">
          <SectionHeader id="tournaments-results" title="Search results" />
          {searchQuery.error ? (
            <Notice tone="negative">{errorMessage(searchQuery.error)}</Notice>
          ) : (
            <TournamentTable
              caption={`Open tournaments matching “${term}”`}
              rows={searchQuery.data ?? []}
              loading={searchQuery.isLoading}
              emptyMessage={`No open tournament matches “${term}”. The API only returns tournaments that are still accepting players, so a full or finished one will not show up here.`}
            />
          )}
        </section>
      ) : null}
      </div>
    </RankingPage>
  );
}

function statusTone(status?: string): BadgeTone {
  const value = (status ?? "").toLowerCase();
  if (value === "inprogress") return "positive";
  if (value === "inpreparation") return "info";
  return "neutral";
}

function humanize(value?: string) {
  if (!value) return "Unknown";
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
}

const columns: DataTableColumn<ApiTournament>[] = [
  {
    key: "name",
    header: "Name",
    role: "entity",
    sortValue: (row) => row.name ?? row.tag,
    cell: (row) => <span className="cr-ellipsis"><strong>{row.name ?? row.tag}</strong></span>,
  },
  { key: "status", header: "Status", role: "text", width: "128px", sortValue: (row) => row.status ?? null, cell: (row) => <Badge tone={statusTone(row.status)}>{humanize(row.status)}</Badge> },
  {
    key: "players",
    header: "Players",
    role: "metric",
    primary: true,
    width: "120px",
    sortValue: (row) => row.capacity ?? 0,
    cell: (row) => `${row.capacity ?? 0} / ${row.maxCapacity ?? 0}`,
  },
  { key: "level", header: "Level cap", role: "metric", width: "120px", sortValue: (row) => row.levelCap ?? null, cell: (row) => row.levelCap ?? "—" },
  {
    key: "starts",
    header: "Starts",
    role: "text",
    width: "136px",
    cell: (row) => <span className="sc-num">{row.startedTime ? formatApiDate(row.startedTime) : formatApiDate(row.createdTime)}</span>,
  },
  {
    key: "prize",
    header: "Prize",
    role: "metric",
    width: "112px",
    sortValue: (row) => row.firstPlaceCardPrize ?? null,
    cell: (row) => (row.firstPlaceCardPrize ? `${row.firstPlaceCardPrize.toLocaleString()} cards` : "—"),
  },
];

function TournamentTable({ caption, rows, loading, emptyMessage }: { caption: string; rows: ApiTournament[]; loading: boolean; emptyMessage: string }) {
  if (!loading && rows.length === 0) {
    // First sentence as the statement, the rest as the explanation.
    const split = emptyMessage.indexOf(". ");
    return split > 0
      ? <EmptyState compact title={emptyMessage.slice(0, split + 1)} detail={emptyMessage.slice(split + 2)} />
      : <EmptyState compact title={emptyMessage} />;
  }
  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.tag}
      caption={caption}
      loading={loading}
      loadingRows={4}
      stickyHeader={false}
      empty={<EmptyState compact title={emptyMessage} />}
      expandLabel={(row) => `${row.name ?? row.tag}: details`}
    />
  );
}
