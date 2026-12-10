import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Entity,
  EntityChip,
  FilterBar,
  Input,
  RankingPage,
  RateBar,
  Select,
  SiteUiLink,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  TierList,
  rateScale,
  type DataTableColumn,
  type SortState,
  type TierItem,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { PageError, PageSetup } from "@/components/network/PageStates";
import { META_MODES, modeLabel, type MetaMode } from "@/lib/clash/battles";
import { cardSlug } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import {
  filterCardCatalog,
  normalizeFiltersForSegment,
  type CardCatalogSegment,
  type CardFilterElixir,
  type CardFilterRarity,
  type CardFilters,
  type CardFilterVariant,
  type CardMetaRecord,
  type CardMetaTier,
} from "@/lib/cardMetaSelectors";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { useCardMeta } from "@/lib/useCardMeta";
import { RarityLabel } from "./cardBits";

type CardLibrary = ReturnType<typeof useCardLibrary>;
type WindowDays = 1 | 7;
type View = "table" | "tiers";

const RARITIES: readonly CardFilterRarity[] = ["All", "Common", "Rare", "Epic", "Legendary", "Champion"];
const ELIXIRS: readonly CardFilterElixir[] = ["All", "1", "2", "3", "4", "5", "6+"];
const VARIANTS: readonly CardFilterVariant[] = ["All", "Evolutions", "Heroes", "Base"];
const TIERS: readonly CardMetaTier[] = ["S", "A", "B", "C"];
const EMPTY_FILTERS: CardFilters = { query: "", rarity: "All", elixir: "All", variant: "All" };
const SUMMARY = "Every card, ranked by how often it's played and how often it wins.";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const count = (value: number) => Math.round(value).toLocaleString();

/** Card library: every card as one sortable table (or the tier list), filtered in place. */
export default function CardsPage() {
  useDocumentHead({
    title: "Card Stats & Tier List | StatsConnect · Clash Royale statistics",
    description: "Explore observed Clash Royale card usage, win rate, tiers, and movement with honest sample coverage.",
    canonical: "/cards",
  });
  return isConvexConfigured ? <CardLibraryPage /> : <PageSetup feature="the card meta workspace" />;
}

function CardLibraryPage() {
  const library = useCardLibrary();
  if (library.error && !library.isLoading) return <PageError message={errorMessage(library.error)} action={<CardsHomeButton />} />;
  return <CardWorkspace library={library} />;
}

function CardsHomeButton() {
  const { locale } = useI18n();
  return <Button href="/" size="sm">{locale === "es" ? "Inicio de Clash Royale" : "Clash Royale home"}</Button>;
}

function CardWorkspace({ library }: { library: CardLibrary }) {
  const { locale } = useI18n();
  const tr = (en: string, es: string) => (locale === "es" ? es : en);
  const [mode, setMode] = useState<MetaMode>("pathOfLegends");
  const [windowDays, setWindowDays] = useState<WindowDays>(7);
  const [segment, setSegment] = useState<CardCatalogSegment>("cards");
  const [view, setView] = useState<View>("table");
  const [filters, setFilters] = useState<CardFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortState>({ key: "usage", direction: "descending" });
  const meta = useCardMeta(mode, windowDays);

  const isTowers = segment === "towerTroops";
  const catalog = isTowers ? library.towerTroops : library.cards;
  const metaById = isTowers ? meta.towerById : meta.byId;
  const loading = library.isLoading || (isTowers ? meta.towerLoading : meta.loading);
  const decksObserved = isTowers ? meta.towerDecksObserved : meta.decksObserved;
  // Tower Troops have no tiers, so the tier list only exists for regular cards.
  const activeView: View = isTowers ? "table" : view;

  const visible = useMemo(
    () => [...filterCardCatalog(catalog, filters)].sort((left, right) => left.name.localeCompare(right.name)),
    [catalog, filters],
  );
  const filtered = filters.query !== "" || filters.rarity !== "All" || filters.elixir !== "All" || filters.variant !== "All";
  const update = <K extends keyof CardFilters>(key: K, value: CardFilters[K]) => setFilters((current) => ({ ...current, [key]: value }));

  const sample = [
    loading ? "Loading stats…" : `${count(decksObserved)} decks observed`,
    modeLabel(mode),
    windowDays === 1 ? "last 24 hours" : "last 7 days",
    ...(filtered ? [`${visible.length} of ${catalog.length} shown`] : []),
  ].join(" · ");

  return (
    <Tabs
      value={segment}
      onValueChange={(value) => {
        const next = value as CardCatalogSegment;
        setSegment(next);
        setFilters((current) => normalizeFiltersForSegment(next, next === "towerTroops" ? { ...current, elixir: "All" } : current));
      }}
      className="cr-tabs-root"
    >
      <RankingPage
        title="Cards"
        description={`${SUMMARY} ${tr("Open a card for its matchups, trends, and best decks.", "Abre una carta para ver sus enfrentamientos, tendencias y mejores mazos.")}`}
        updated={<span aria-live="polite">{sample}</span>}
        tabs={(
          <TabsList aria-label="Card type">
            <TabsTab value="cards">Cards · {library.cards.length}</TabsTab>
            <TabsTab value="towerTroops">Tower Troops · {library.towerTroops.length}</TabsTab>
          </TabsList>
        )}
        filters={(
          <FilterBar
            label="Card filters"
            filters={(
              <>
                <Select<MetaMode> size="sm" label="Mode" value={mode} onValueChange={setMode} options={META_MODES.map((item) => ({ value: item, label: modeLabel(item) }))} />
                <Select size="sm" label="Time window" value={String(windowDays)} onValueChange={(value) => setWindowDays(Number(value) as WindowDays)} options={[{ value: "1", label: "24h" }, { value: "7", label: "7 days" }]} />
                <Select<CardFilterRarity> size="sm" label="Rarity" value={filters.rarity} onValueChange={(value) => update("rarity", value)} options={RARITIES.map((item) => ({ value: item, label: item === "All" ? "All" : <RarityLabel rarity={item} /> }))} />
                {!isTowers ? (
                  <>
                    <Select<CardFilterElixir> size="sm" label="Elixir" value={filters.elixir} onValueChange={(value) => update("elixir", value)} options={ELIXIRS.map((item) => ({ value: item, label: item }))} />
                    <Select<CardFilterVariant> size="sm" label="Type" value={filters.variant} onValueChange={(value) => update("variant", value)} options={VARIANTS.map((item) => ({ value: item, label: item }))} />
                  </>
                ) : null}
              </>
            )}
            search={(
              <Input
                size="sm"
                type="search"
                icon={<Search />}
                value={filters.query}
                onChange={(event) => update("query", event.currentTarget.value)}
                placeholder={isTowers ? "Search Tower Troops" : "Search cards"}
                aria-label={isTowers ? "Search Tower Troops" : "Search cards"}
              />
            )}
            actions={!isTowers ? (
              <span className="cr-segmented" role="group" aria-label={tr("View", "Vista")}>
                <Button size="sm" variant={view === "table" ? "secondary" : "ghost"} aria-pressed={view === "table"} onClick={() => setView("table")}>{tr("Table", "Tabla")}</Button>
                <Button size="sm" variant={view === "tiers" ? "secondary" : "ghost"} aria-pressed={view === "tiers"} onClick={() => setView("tiers")}>Tier list</Button>
              </span>
            ) : null}
          />
        )}
      >
        <TabsPanel value={segment} className="cr-meta-panel">
          <h2 className="sc-visually-hidden">{modeLabel(mode)} · {windowDays === 1 ? "last 24 hours" : "last 7 days"}</h2>
          {!loading && visible.length === 0 ? (
            <EmptyState
              title="No cards match"
              detail="Try a different name or clear a filter."
              action={<Button size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</Button>}
            />
          ) : activeView === "tiers" ? (
            <CardTierList cards={visible} metaById={metaById} loading={loading} />
          ) : (
            <CardTable cards={visible} metaById={metaById} loading={loading} isTowers={isTowers} sort={sort} onSortChange={setSort} />
          )}
          <p className="sc-caption">
            Usage is the share of observed decks that include a card; win rate is its wins over its games. Cards under{" "}
            {meta.report ? `${count(meta.report.minTierUses)} uses` : "the sample floor"} are marked low sample and get no tier. Stats come from
            crawled battle logs, not every Clash Royale match. <SiteUiLink href="/meta" className="sc-link">Full meta report</SiteUiLink>
          </p>
        </TabsPanel>
      </RankingPage>
    </Tabs>
  );
}

function observed(meta: CardMetaRecord | undefined): meta is CardMetaRecord {
  return Boolean(meta && meta.status.kind === "observed");
}

function CardTable({ cards, metaById, loading, isTowers, sort, onSortChange }: {
  cards: readonly Card[];
  metaById: ReadonlyMap<number, CardMetaRecord>;
  loading: boolean;
  isTowers: boolean;
  sort: SortState;
  onSortChange: (sort: SortState) => void;
}) {
  const { locale } = useI18n();
  const tr = (en: string, es: string) => (locale === "es" ? es : en);
  const metaOf = (card: Card) => metaById.get(card.id ?? -1);
  const usageMax = rateScale(cards.map((card) => metaOf(card)?.usageRate));
  const countLabel = isTowers ? "decks" : "games";
  const columns: DataTableColumn<Card>[] = [
    { key: "rank", header: "#", role: "rank", cell: (_card, index) => <span className="sc-num">{index + 1}</span> },
    {
      key: "card",
      header: isTowers ? "Tower Troop" : "Card",
      role: "entity",
      sortValue: (card) => card.name,
      cell: (card) => (
        <Entity
          name={card.name}
          href={`/cards/${cardSlug(card.name)}`}
          icon={<CardImage card={card} portrait="highest" className="cr-fit" />}
          sub={isTowers ? card.rarity : `${card.rarity} · ${card.elixir || "?"} elixir`}
        />
      ),
    },
    ...(!isTowers ? [{
      key: "tier",
      header: "Tier",
      role: "text" as const,
      align: "center" as const,
      width: "88px",
      sortValue: (card: Card) => {
        const tier = metaOf(card)?.tier;
        return tier ? TIERS.length - TIERS.indexOf(tier) : null;
      },
      cell: (card: Card) => {
        const tier = metaOf(card)?.tier;
        return tier ? <Badge tone={tier === "S" ? "accent" : "neutral"} aria-label={`${tier} tier`}>{tier}</Badge> : <span className="sc-muted">–</span>;
      },
    }] : []),
    {
      key: "usage",
      header: "Usage",
      role: "metric",
      width: "128px",
      sortValue: (card) => metaOf(card)?.usageRate ?? null,
      cell: (card) => {
        const meta = metaOf(card);
        return meta ? <RateBar kind="usage" value={meta.usageRate} max={usageMax}>{percent(meta.usageRate)}</RateBar> : <span className="sc-muted">{loading ? "…" : "Not seen yet"}</span>;
      },
    },
    {
      key: "win",
      header: "Win rate",
      role: "metric",
      primary: true,
      width: "128px",
      sortValue: (card) => (observed(metaOf(card)) ? metaOf(card)!.winRate : null),
      cell: (card) => {
        const meta = metaOf(card);
        if (!meta) return <span className="sc-muted">–</span>;
        return meta.status.kind === "insufficient" ? <Badge tone="warning">Low sample</Badge> : <RateBar value={meta.winRate}>{percent(meta.winRate)}</RateBar>;
      },
    },
    {
      key: "uses",
      header: isTowers ? "Decks" : "Games",
      role: "metric",
      width: "104px",
      sortValue: (card) => metaOf(card)?.uses ?? null,
      cell: (card) => {
        const meta = metaOf(card);
        return meta ? count(meta.uses) : "–";
      },
      detailLabel: countLabel,
    },
    ...(!isTowers ? [{
      key: "trend",
      header: tr("Trend", "Tendencia"),
      role: "metric" as const,
      width: "104px",
      sortValue: (card: Card) => metaOf(card)?.movement?.usageDelta ?? null,
      cell: (card: Card) => {
        const delta = metaOf(card)?.movement?.usageDelta;
        if (!delta) return <span className="sc-muted">–</span>;
        return (
          <span className={`cr-delta cr-delta--${delta > 0 ? "up" : "down"}`} title={`Usage ${delta > 0 ? "up" : "down"} ${Math.abs(delta * 100).toFixed(1)} points`}>
            {delta > 0 ? "▲" : "▼"} {Math.abs(delta * 100).toFixed(1)}
          </span>
        );
      },
    }, {
      key: "elixir",
      header: "Elixir",
      role: "metric" as const,
      width: "92px",
      sortValue: (card: Card) => card.elixir || null,
      defaultDirection: "ascending" as const,
      cell: (card: Card) => card.elixir || "?",
    }] : []),
  ];

  return (
    <DataTable
      className="cr-card-table"
      columns={columns}
      rows={cards}
      getRowKey={(card) => String(card.id ?? card.name)}
      caption={isTowers ? tr("Tower Troops by usage and win rate", "Tropas de torre por uso y victorias") : tr("Cards by usage and win rate", "Cartas por uso y victorias")}
      sort={sort}
      onSortChange={onSortChange}
      loading={loading && cards.length === 0}
      loadingRows={12}
      expandLabel={(card) => `${card.name}: details`}
    />
  );
}

function CardTierList({ cards, metaById, loading }: { cards: readonly Card[]; metaById: ReadonlyMap<number, CardMetaRecord>; loading: boolean }) {
  const { locale } = useI18n();
  if (loading) return <EmptyState compact title="Loading tiers…" />;
  const byScore = [...cards].sort((left, right) => (metaById.get(right.id ?? -1)?.score ?? -1) - (metaById.get(left.id ?? -1)?.score ?? -1) || left.name.localeCompare(right.name));
  const item = (card: Card): TierItem => {
    const meta = metaById.get(card.id ?? -1);
    return {
      key: String(card.id ?? card.name),
      name: card.name,
      href: `/cards/${cardSlug(card.name)}`,
      icon: <CardImage card={card} portrait="highest" className="cr-fit" />,
      meta: meta && meta.status.kind === "observed" ? percent(meta.winRate) : undefined,
      label: meta ? `${card.name} · ${percent(meta.usageRate)} used · ${percent(meta.winRate)} win` : card.name,
    };
  };
  const groups = TIERS.map((tier) => ({ tier, items: byScore.filter((card) => metaById.get(card.id ?? -1)?.tier === tier).map(item) }));
  const untiered = byScore.filter((card) => !metaById.get(card.id ?? -1)?.tier);
  return (
    <div className="sc-stack">
      <TierList groups={groups} label="Card tier list" hideEmpty />
      {untiered.length ? (
        <section className="sc-stack" aria-labelledby="cards-low-sample">
          <h3 id="cards-low-sample" className="cr-label">{locale === "es" ? "Muestra baja · sin nivel" : "Low sample · no tier"}</h3>
          <ul className="cr-chips">
            {untiered.map((card) => <li key={card.id ?? card.name}><EntityChip {...item(card)} /></li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
