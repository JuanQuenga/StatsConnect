import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { Button, EmptyState, EntityChip, Input, SectionHeader, Select, SiteUiLink } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import type { CardReport } from "@/lib/analytics";
import type { Card } from "@/lib/clash/domain";
import { discoverDecksQuery } from "@/lib/deckDiscovery";
import { DECK_SORTS, MAX_FILTER_CARDS, toggleCardFilter, topUsedCardIds, type DeckSort, type MetaState } from "@/lib/metaReport";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import type { MetaChange } from "./MetaPage";
import { useMetaCopy } from "./metaCopy";
import { cardFor, DataNote, DeckTable, type CardIndex } from "./shared";

const PAGE_SIZE = 24;
type FilterList = "include" | "exclude";

export function MetaDecksView({ state, onChange, byId, cards, cardReport }: {
  state: MetaState;
  onChange: MetaChange;
  byId: CardIndex;
  cards: readonly Card[];
  cardReport: CardReport | undefined;
}) {
  const { copy, count } = useMetaCopy();
  const result = useConvexOneShot(discoverDecksQuery, {
    mode: state.mode,
    windowDays: state.windowDays,
    sort: state.sort,
    includeCardIds: state.include,
    excludeCardIds: state.exclude,
    limit: 100,
  }, { staleTime: 15 * 60_000 });
  const filterKey = `${state.mode}:${state.windowDays}:${state.sort}:${state.include.join(",")}:${state.exclude.join(",")}`;
  const [paging, setPaging] = useState({ key: filterKey, visible: PAGE_SIZE });
  const visible = paging.key === filterKey ? paging.visible : PAGE_SIZE;
  const quickIds = topUsedCardIds(cardReport?.tiers ?? [], 12);
  const hasFilters = state.include.length + state.exclude.length > 0;
  const atLimit = state.include.length >= MAX_FILTER_CARDS;

  function toggle(cardId: number, list: FilterList) {
    onChange(toggleCardFilter(state, cardId, list));
  }

  const activeFilters = [
    ...state.include.map((id) => ({ id, list: "include" as const, label: copy.withCard(cardFor(id, byId).name) })),
    ...state.exclude.map((id) => ({ id, list: "exclude" as const, label: copy.withoutCard(cardFor(id, byId).name) })),
  ];

  return (
    <section className="cr-meta-stack" aria-labelledby="meta-decks-title">
      <SectionHeader
        id="meta-decks-title"
        title={copy.views.decks}
        action={(
          <Select<DeckSort>
            size="sm"
            label={copy.sortGroup}
            value={state.sort}
            onValueChange={(sort) => onChange({ sort })}
            options={DECK_SORTS.map((sort) => ({ value: sort, label: copy.sorts[sort] }))}
          />
        )}
      />

      <div className="cr-deck-filters">
        {quickIds.length ? (
          <div className="cr-chips" role="group" aria-label={copy.popularCards}>
            {quickIds.map((id) => {
              const card = cardFor(id, byId);
              const on = state.include.includes(id);
              return (
                <EntityChip
                  key={id}
                  name={card.name}
                  icon={<CardImage card={card} className="cr-fit" />}
                  pressed={on}
                  label={copy.requireCard(card.name)}
                  onSelect={!on && atLimit ? undefined : () => toggle(id, "include")}
                />
              );
            })}
          </div>
        ) : null}
        <CardPicker cards={cards} include={state.include} exclude={state.exclude} onPick={toggle} />
        <div className="cr-filter-summary">
          <p className="sc-caption" role="status" aria-live="polite">
            {result ? copy.resultCount(count(result.matched), count(result.totalRanked)) : copy.heroSampleLoading}
          </p>
          {activeFilters.length ? (
            <ul className="cr-chips">
              {activeFilters.map((filter) => (
                <li key={`${filter.list}-${filter.id}`}>
                  <Button size="sm" variant={filter.list === "exclude" ? "danger" : "secondary"} onClick={() => toggle(filter.id, filter.list)} aria-label={copy.removeFilter(filter.label)} iconEnd={<X />}>
                    {filter.label}
                  </Button>
                </li>
              ))}
              <li><Button size="sm" variant="ghost" onClick={() => onChange({ include: [], exclude: [] })}>{copy.clearFilters}</Button></li>
            </ul>
          ) : null}
          {atLimit ? <p className="sc-muted">{copy.filterLimit}</p> : null}
          <SiteUiLink href="/decks" className="sc-link cr-push-end">{copy.advancedSearch} ›</SiteUiLink>
        </div>
      </div>

      <DeckTable
        decks={result?.decks.slice(0, visible) ?? []}
        byId={byId}
        caption={copy.views.decks}
        loading={!result}
        empty={hasFilters ? (
          <EmptyState compact title={copy.noDecksMatch} detail={copy.noDecksMatchHint} action={<Button size="sm" onClick={() => onChange({ include: [], exclude: [] })}>{copy.clearFilters}</Button>} />
        ) : undefined}
      />
      {result && result.decks.length > visible ? (
        <Button className="cr-center" onClick={() => setPaging({ key: filterKey, visible: visible + PAGE_SIZE })}>{copy.showMore}</Button>
      ) : null}
      <DataNote>
        <p>{copy.ratingTitle}</p>
        {result ? <p>{copy.deckNote(result.totalRanked)}</p> : null}
        <p>{copy.sourceNote}</p>
      </DataNote>
    </section>
  );
}

/**
 * Searchable card combobox. The Require/Exclude select decides which list a
 * picked card joins; arrow keys move through matches, Enter picks, Escape closes.
 */
function CardPicker({ cards, include, exclude, onPick }: {
  cards: readonly Card[];
  include: readonly number[];
  exclude: readonly number[];
  onPick: (cardId: number, list: FilterList) => void;
}) {
  const { copy } = useMetaCopy();
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [list, setList] = useState<FilterList>("include");
  const listId = useId();

  const matches = useMemo(() => {
    const query = term.trim().toLowerCase();
    if (!query) return [];
    const taken = new Set([...include, ...exclude]);
    return cards
      .filter((card): card is Card & { id: number } => typeof card.id === "number" && !taken.has(card.id))
      .filter((card) => card.name.toLowerCase().includes(query))
      .sort((left, right) => Number(!left.name.toLowerCase().startsWith(query)) - Number(!right.name.toLowerCase().startsWith(query)) || left.name.localeCompare(right.name))
      .slice(0, 8);
  }, [cards, exclude, include, term]);
  const expanded = open && term.trim().length > 0;

  function pick(cardId: number) {
    onPick(cardId, list);
    setTerm("");
    setActive(0);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && matches.length) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % matches.length);
    } else if (event.key === "ArrowUp" && matches.length) {
      event.preventDefault();
      setActive((index) => (index - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter" && expanded && matches[active]) {
      event.preventDefault();
      pick(matches[active].id);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="cr-picker">
      <Select<FilterList>
        size="sm"
        label={copy.filterModeGroup}
        showLabel={false}
        value={list}
        onValueChange={setList}
        options={[{ value: "include", label: copy.filterRequire }, { value: "exclude", label: copy.filterExclude }]}
      />
      <div className="cr-picker__field">
        <Input
          size="sm"
          icon={<Search />}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-label={copy.filterSearch}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && matches[active] ? `${listId}-${matches[active].id}` : undefined}
          placeholder={copy.filterSearchPlaceholder}
          value={term}
          onChange={(event) => { setTerm(event.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        <ul id={listId} role="listbox" aria-label={copy.filterSearch} className="cr-picker__list" hidden={!expanded}>
          {matches.length ? matches.map((card, index) => (
            <li
              key={card.id}
              id={`${listId}-${card.id}`}
              role="option"
              aria-selected={index === active}
              className="cr-picker__option"
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(card.id)}
            >
              <CardImage card={card} className="cr-card-icon" />
              <span>{card.name}</span>
              <small className="sc-caption">{list === "include" ? copy.filterRequire : copy.filterExclude}</small>
            </li>
          )) : <li className="cr-picker__empty sc-muted" role="presentation">{copy.noCardMatches}</li>}
        </ul>
      </div>
    </div>
  );
}
