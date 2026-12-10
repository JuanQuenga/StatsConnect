import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { Search } from "lucide-react";
import { Button, DataTable, EmptyState, Entity, FilterBar, Input, Notice, RankingPage, SectionHeader, Select, SiteUiLink } from "@statsconnect/site-ui";
import { PageSetup } from "@/components/network/PageStates";
import { badgeImage } from "@/lib/clash/assets";
import { errorMessage, isConvexConfigured, searchClansAction } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { useRouter } from "@/lib/router";
import { ClanBadgeIcon } from "./ClanBadgeIcon";
import { cleanClanTag } from "./clanHeader";

type Filters = { name: string; minMembers?: number; minScore?: number };
const ANY = "any";

export default function ClanSearchPage() {
  const { locale, t } = useI18n();
  useDocumentHead({
    title: `${t("nav.clans")} | StatsConnect · Clash Royale statistics`,
    description: locale === "es" ? "Busca clanes de Clash Royale por nombre, tamaño y puntuación." : "Find Clash Royale clans by name, size and clan score.",
    canonical: "/clans/search",
  });
  if (!isConvexConfigured) return <PageSetup feature="clan search" />;
  return <ClanSearch />;
}

function ClanSearch() {
  const { formatNumber, locale, t } = useI18n();
  const spanish = locale === "es";
  const router = useRouter();
  const searchClans = useAction(searchClansAction);
  const [draft, setDraft] = useState<Filters>({ name: "" });
  const [submitted, setSubmitted] = useState<Filters | null>(null);

  // `/clans/search?name=…` is where the site-wide search box sends a clan name,
  // so arriving with one should run the search rather than just prefill it.
  const seed = typeof router.query.name === "string" ? router.query.name.trim() : "";
  useEffect(() => {
    if (!router.isReady || !seed) return;
    setDraft({ name: seed });
    setSubmitted({ name: seed });
  }, [router.isReady, seed]);

  const query = useQuery({
    queryKey: ["clan-search", submitted],
    queryFn: async () => {
      if (!submitted) return [];
      const payload = await searchClans({
        name: submitted.name || undefined,
        minMembers: submitted.minMembers,
        minScore: submitted.minScore,
        limit: 50,
      });
      return payload.results.data.items ?? [];
    },
    enabled: Boolean(submitted),
    retry: false,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted({ ...draft });
  }

  const results = query.data ?? [];
  const loading = Boolean(submitted) && query.isLoading;

  return (
    <RankingPage
      title={spanish ? "Buscar un clan" : "Find a Clan"}
      description={spanish ? "Busca el directorio en vivo por nombre y filtra por tamaño y puntuación." : "Search the live clan directory by name, then filter by size and score."}
      filters={(
        <form onSubmit={submit} className="cr-search-form">
          <FilterBar
            label={t("clan.searchFilters")}
            filters={(
              <>
                <Select
                  size="sm"
                  label={t("clan.membersStat")}
                  value={draft.minMembers === undefined ? ANY : String(draft.minMembers)}
                  onValueChange={(value) => setDraft((current) => ({ ...current, minMembers: value === ANY ? undefined : Number(value) }))}
                  options={[
                    { value: ANY, label: "Any size" },
                    { value: "10", label: "10+ members" },
                    { value: "25", label: "25+ members" },
                    { value: "40", label: "40+ members" },
                  ]}
                />
                <Select
                  size="sm"
                  label={t("clan.score")}
                  value={draft.minScore === undefined ? ANY : String(draft.minScore)}
                  onValueChange={(value) => setDraft((current) => ({ ...current, minScore: value === ANY ? undefined : Number(value) }))}
                  options={[
                    { value: ANY, label: "Any score" },
                    { value: "20000", label: "20,000+" },
                    { value: "40000", label: "40,000+" },
                    { value: "60000", label: "60,000+" },
                  ]}
                />
              </>
            )}
            search={(
              <Input
                size="sm"
                type="search"
                icon={<Search />}
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                placeholder={spanish ? "Nombre del clan (mín. 3 caracteres)" : "Clan name (min 3 characters)"}
                aria-label={spanish ? "Nombre del clan" : "Clan name"}
              />
            )}
            actions={<Button type="submit" size="sm" variant="primary">{spanish ? "Buscar" : "Search"}</Button>}
          />
        </form>
      )}
    >
      <div className="sc-stack">
      <p className="sc-caption">
        Searches the live directory the game itself uses, so a clan created a minute ago is already findable. Looking
        for a person instead? <SiteUiLink className="sc-link" href="/players">Find a player</SiteUiLink>.
      </p>
      {query.error ? <Notice tone="negative" title={t("state.errorTitle")}>{errorMessage(query.error)}</Notice> : null}
      {submitted && !query.error ? (
        <section className="sc-stack" aria-labelledby="clan-results">
          <SectionHeader
            id="clan-results"
            title={spanish ? "Resultados" : "Results"}
            action={results.length ? <span className="sc-caption sc-num">{formatNumber(results.length)} {spanish ? "clanes encontrados" : "clans found"}</span> : undefined}
          />
          <DataTable
            columns={[
              {
                key: "clan",
                header: t("clan.clan"),
                role: "entity",
                cell: (clan) => (
                  <Entity
                    name={clan.name}
                    href={`/clans/${cleanClanTag(clan.tag)}`}
                    icon={<ClanBadgeIcon src={badgeImage(clan.badgeId, clan.badgeUrls)} />}
                    sub={[`#${cleanClanTag(clan.tag)}`, clan.location?.name].filter(Boolean).join(" · ")}
                  />
                ),
              },
              { key: "members", header: spanish ? "Miembros" : "Members", role: "metric", width: "128px", sortValue: (clan) => clan.members ?? 0, cell: (clan) => `${clan.members ?? "—"} / 50` },
              { key: "score", header: spanish ? "Puntuación" : "Score", role: "metric", primary: true, width: "120px", sortValue: (clan) => clan.clanScore ?? 0, cell: (clan) => clan.clanScore === undefined ? "—" : formatNumber(clan.clanScore) },
              { key: "required", header: spanish ? "Requeridos" : "Required", role: "metric", width: "136px", sortValue: (clan) => clan.requiredTrophies ?? 0, cell: (clan) => formatNumber(clan.requiredTrophies ?? 0) },
              { key: "war", header: spanish ? "Trofeos de guerra" : "War Trophies", role: "metric", width: "168px", sortValue: (clan) => clan.clanWarTrophies ?? 0, cell: (clan) => formatNumber(clan.clanWarTrophies ?? 0) },
            ]}
            rows={results}
            getRowKey={(clan) => clan.tag}
            caption={spanish ? "Resultados" : "Results"}
            loading={loading}
            stickyHeader={false}
            empty={<EmptyState compact title={t("clan.noResults")} />}
            expandLabel={(clan) => `${t("clan.details")}: ${clan.name}`}
          />
        </section>
      ) : null}
      </div>
    </RankingPage>
  );
}
