import { useState, type FormEvent } from "react";
import { Search, Star } from "lucide-react";
import { Button, DataTable, EmptyState, Entity, FilterBar, Input, Notice, RankingPage, SectionHeader, SiteUiLink, type DataTableColumn } from "@statsconnect/site-ui";
import { PageSetup } from "@/components/network/PageStates";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { directorySizeQuery, isConvexConfigured, searchPlayersQuery } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { normalizeTag } from "@/lib/clash/profileIdentity";
import type { FavoriteProfile } from "@/lib/recentProfiles";
import { useRouter } from "@/lib/router";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

type Row = { tag: string; name: string; clanName?: string; clanTag?: string; trophies?: number };
type Toggle = (profile: Omit<FavoriteProfile, "kind">) => void;

/**
 * Player lookup by name. The official API has no player search, so this
 * reads the directory the pipeline builds from leaderboards, clan rosters,
 * battle logs and profiles people open; a miss does not mean the player does
 * not exist, and the page says so.
 */
export default function PlayerSearchPage() {
  const router = useRouter();
  const term = typeof router.query.q === "string" ? router.query.q.trim() : "";
  const personalization = usePersonalization();
  const favorites: FavoriteProfile[] = personalization.profiles
    .filter((profile) => profile.kind === "players")
    .map(({ tag, name, clan }) => ({ kind: "players" as const, tag, name, clan }));

  useDocumentHead(isConvexConfigured ? {
    title: `${term ? `${term} | Player Search` : "Player Search"} | StatsConnect · Clash Royale statistics`,
    description: "Find a Clash Royale player by name or by tag.",
  } : {});

  const onToggle: Toggle = (profile) => {
    const existing = favorites.some((favorite) => favorite.tag === profile.tag);
    void (existing ? personalization.untrack("players", profile.tag) : personalization.track({ kind: "players", ...profile }));
  };

  if (!isConvexConfigured) {
    return (
      <>
        <Favorites favorites={favorites} onToggle={onToggle} />
        <PageSetup feature="player search" />
      </>
    );
  }

  return (
    <RankingPage
      title="Find a player"
      description="Search by name, or paste a player tag. Both land on the same profile."
      filters={<FilterBar label="Player search" filters={<NameSearch initial={term} />} actions={<Button href="/players/compare">Compare two players</Button>} />}
    >
      <div className="cr-meta-stack">
        <Favorites favorites={favorites} onToggle={onToggle} />
        <Results term={term} favorites={favorites} onToggle={onToggle} />
      </div>
    </RankingPage>
  );
}

/** Name or tag: a valid tag opens the profile, anything else searches the directory (`?q=`). */
function NameSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = value.trim();
    if (!query) return;
    let tag: string | undefined;
    try {
      tag = query.startsWith("#") ? normalizeTag(query) : undefined;
    } catch {
      tag = undefined;
    }
    void router.push(tag ? `/players/${tag}` : { pathname: "/players", query: { q: query } });
  }
  return (
    <form className="cr-pair-form cr-name-search" role="search" onSubmit={submit}>
      <Input size="sm" type="search" icon={<Search />} value={value} onChange={(event) => setValue(event.target.value)} placeholder="Player name or #TAG" aria-label="Player name or tag" />
      <Button size="sm" variant="primary" type="submit">Search</Button>
    </form>
  );
}

function usePlayerColumns(favorites: FavoriteProfile[], onToggle: Toggle): DataTableColumn<Row>[] {
  return [
    { key: "player", header: "Player", role: "entity", cell: (row) => <Entity name={row.name} href={`/players/${row.tag}`} sub={`#${row.tag}`} /> },
    { key: "clan", header: "Clan", role: "text", cell: (row) => row.clanName ? row.clanTag ? <SiteUiLink className="sc-link-quiet" href={`/clans/${row.clanTag}`}>{row.clanName}</SiteUiLink> : row.clanName : <span className="sc-muted">—</span> },
    { key: "trophies", header: "Trophies", role: "metric", primary: true, width: "104px", cell: (row) => row.trophies !== undefined ? row.trophies.toLocaleString() : <span className="sc-muted">—</span> },
    {
      key: "favorite",
      header: "Favorite",
      role: "text",
      align: "end",
      width: "88px",
      cell: (row) => {
        const favorite = favorites.some((item) => item.tag === row.tag);
        return (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`${favorite ? "Remove" : "Add"} ${row.name} ${favorite ? "from" : "to"} favorites`}
            aria-pressed={favorite}
            onClick={() => onToggle({ tag: row.tag, name: row.name, clan: row.clanName })}
          >
            <Star aria-hidden="true" fill={favorite ? "currentColor" : "none"} />
          </Button>
        );
      },
    },
  ];
}

function Favorites({ favorites, onToggle }: { favorites: FavoriteProfile[]; onToggle: Toggle }) {
  const columns = usePlayerColumns(favorites, onToggle);
  return (
    <section className="sc-stack" aria-labelledby="players-favorites">
      <SectionHeader id="players-favorites" title="Favorites" />
      {favorites.length ? (
        <DataTable columns={columns} rows={favorites.map((item) => ({ tag: item.tag, name: item.name, clanName: item.clan }))} getRowKey={(row) => row.tag} caption="Favorites" stickyHeader={false} />
      ) : <EmptyState compact title="No favorites yet. Star a player in the results below." />}
      <p className="sc-caption">{favorites.length ? "Tracked players are saved locally and sync across paired browsers when available." : "Track a player in the search results to keep them here."}</p>
    </section>
  );
}

function Results({ term, favorites, onToggle }: { term: string; favorites: FavoriteProfile[]; onToggle: Toggle }) {
  const results = useConvexOneShot(searchPlayersQuery, term ? { query: term, limit: 25 } : "skip", { staleTime: 60_000 });
  const directorySize = useConvexOneShot(directorySizeQuery, {}, { staleTime: 5 * 60_000 });
  const columns = usePlayerColumns(favorites, onToggle);
  const known = directorySize ? `${directorySize.toLocaleString()} players` : "the directory";

  if (!term) {
    return (
      <section className="sc-stack" aria-labelledby="players-results">
        <SectionHeader id="players-results" title="Search by name" />
        <p className="sc-muted">
          Type a player name above. Names come from {known} StatsConnect has seen on leaderboards, in clan rosters and in battle logs — a tag always works, and using one adds that player to the directory.
        </p>
      </section>
    );
  }

  const title = results && results.players.length ? `Players matching “${term}”` : "Results";
  return (
    <section className="sc-stack" aria-labelledby="players-results">
      <SectionHeader id="players-results" title={title} />
      {results === undefined ? (
        <DataTable columns={columns} rows={[]} loading getRowKey={(row) => row.tag} caption={title} stickyHeader={false} />
      ) : !results.players.length ? (
        results.tag ? (
          <Notice tone="info" action={<Button size="sm" href={`/players/${results.tag}`}>Open #{results.tag}</Button>}>
            No player named “{term}” is in the directory, but that string is a valid tag.
          </Notice>
        ) : (
          <EmptyState compact title={`No player called “${term}” is in the directory yet.`} detail="Open them once by tag and their name becomes searchable for everyone." />
        )
      ) : (
        <>
          <DataTable columns={columns} rows={results.players} getRowKey={(row) => row.tag} caption={title} stickyHeader={false} />
          <p className="sc-caption">
            Searching {known}. Names are not unique in Clash Royale — the players seen most often are listed first.
            {results.tag ? <> “{term}” is also a valid tag: <SiteUiLink className="sc-link" href={`/players/${results.tag}`}>open #{results.tag}</SiteUiLink>.</> : null}
          </p>
        </>
      )}
    </section>
  );
}
