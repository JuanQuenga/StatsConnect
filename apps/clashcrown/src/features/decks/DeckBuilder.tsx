import { Check, Copy, RefreshCcw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card as Panel,
  CardBody,
  CardHeader,
  EmptyState,
  FilterBar,
  Input,
  Notice,
  Select,
  SiteUiLink,
  StatCard,
  StatGrid,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { averageElixir, copyDeckLink, fourCardCycle } from "@/lib/clash/assets";
import { deckHash, META_MODES, modeLabel, type MetaMode } from "@/lib/clash/battles";
import { cardSlug } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import { deckMetaQuery, isConvexConfigured } from "@/lib/convex";
import { parseIdList, serializeIdList } from "@/lib/metaReport";
import { useRouter } from "@/lib/router";
import { DEFAULT_META_MODE, DEFAULT_META_WINDOW } from "@/lib/useCardMeta";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

type DeckBuilderProps = {
  cards: Card[];
  source: string;
  initialCards?: Card[];
  initialKey?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
};

const RARITIES = ["All", "Common", "Rare", "Epic", "Legendary", "Champion"] as const;

export function DeckBuilder({ cards, source, initialCards = [], initialKey = "", onRefresh, isRefreshing = false }: DeckBuilderProps) {
  const router = useRouter();
  const include = typeof router.query.include === "string" ? router.query.include : undefined;
  // TanStack parses a single id as a number, so normalise whatever shape arrives.
  const deckParam = serializeIdList(parseIdList(router.query.deck));
  const [selected, setSelected] = useState<Card[]>(initialCards.slice(0, 8));
  const [seededSlug, setSeededSlug] = useState("");
  const [seededDeck, setSeededDeck] = useState("");
  const [appliedKey, setAppliedKey] = useState(initialKey);
  const [search, setSearch] = useState("");
  const [rarity, setRarity] = useState("All");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!initialKey || initialKey === appliedKey) return;
    setSelected(initialCards.slice(0, 8));
    setAppliedKey(initialKey);
    setNotice("Observed deck loaded into the builder.");
  }, [appliedKey, initialCards, initialKey]);

  // `/decks?tool=builder&deck=id,id,…` (from the meta report) loads a whole observed deck.
  useEffect(() => {
    if (!deckParam || deckParam === seededDeck) return;
    const byId = new Map(cards.flatMap((card) => (typeof card.id === "number" ? [[card.id, card] as const] : [])));
    const seeded = parseIdList(deckParam).flatMap((id) => {
      const card = byId.get(id);
      return card ? [card] : [];
    });
    if (!seeded.length) return;
    setSeededDeck(deckParam);
    setSelected(seeded);
    setNotice("Observed deck loaded into the builder.");
  }, [cards, deckParam, seededDeck]);

  useEffect(() => {
    if (!include || include === seededSlug) return;
    const card = cards.find((item) => cardSlug(item.name) === include);
    if (!card) return;
    setSeededSlug(include);
    setSelected((current) => (current.some((item) => item.id === card.id) ? current : [card, ...current].slice(0, 8)));
  }, [cards, include, seededSlug]);

  const filteredCards = useMemo(() => cards.filter((card) => {
    const matchesSearch = card.name.toLowerCase().includes(search.trim().toLowerCase());
    return matchesSearch && (rarity === "All" || card.rarity === rarity);
  }), [cards, rarity, search]);
  const costs = useMemo(() => selected.map((card) => ({ elixirCost: card.elixir })), [selected]);
  const average = averageElixir(costs);
  const cycle = fourCardCycle(costs);

  function toggleCard(card: Card) {
    const exists = selected.some((item) => item.id === card.id || item.name === card.name);
    if (exists) {
      setSelected((items) => items.filter((item) => item.id !== card.id && item.name !== card.name));
      setNotice("");
      return;
    }
    if (selected.length >= 8) {
      setNotice("A Clash Royale deck can only contain eight cards. Remove one first.");
      return;
    }
    setSelected((items) => [...items, card]);
    setNotice("");
  }

  async function copyDeck() {
    if (selected.length !== 8) {
      setNotice("Select exactly eight cards before copying your deck.");
      return;
    }
    const ids = selected.map((card) => card.id).filter((id): id is number => typeof id === "number");
    const link = copyDeckLink(ids);
    const value = link ?? selected.map((card) => card.name).join(", ");
    try {
      await navigator.clipboard.writeText(value);
      setNotice(link ? "Official Clash Royale deck link copied." : "Deck list copied.");
    } catch {
      setNotice("Copying was blocked by your browser. Try again from a secure page.");
    }
  }

  return (
    <div className="cr-meta-stack">
      <Panel aria-labelledby="builder-heading">
        <CardHeader
          title={<span id="builder-heading">Manual builder</span>}
          action={(
            <span className="cr-row-actions">
              <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={() => { setSelected([]); setNotice(""); }}>Clear</Button>
              <Button size="sm" variant="primary" icon={<Copy />} onClick={() => void copyDeck()}>Copy deck</Button>
            </span>
          )}
        >
          <p className="sc-caption">{source}. Choose any eight cards or load an observed deck from Discovery.</p>
        </CardHeader>
        <CardBody className="sc-stack">
          <div className="cr-builder">
            <ul className="cr-builder__slots" aria-label="Selected deck">
              {Array.from({ length: 8 }).map((_, index) => {
                const card = selected[index];
                return (
                  <li key={card ? `${card.id ?? card.name}-${index}` : `empty-${index}`}>
                    {card ? (
                      <button type="button" className="cr-builder__slot" onClick={() => toggleCard(card)} aria-label={`Remove ${card.name}`} title={`Remove ${card.name}`}>
                        <CardImage card={card} className="cr-fit" />
                      </button>
                    ) : <span className="cr-builder__slot cr-builder__slot--empty"><span className="sc-num">{index + 1}</span></span>}
                  </li>
                );
              })}
            </ul>
            <StatGrid columns={3} className="cr-builder__stats">
              <StatCard label="Cards" value={`${selected.length}/8`} />
              <StatCard label="Average elixir" value={selected.length ? average.toFixed(1) : "—"} />
              <StatCard label="4-card cycle" value={selected.length >= 4 ? String(cycle) : "—"} />
            </StatGrid>
          </div>
          {notice ? <Notice tone="info">{notice}</Notice> : null}
        </CardBody>
      </Panel>

      {isConvexConfigured ? <DeckPerformance cards={selected} /> : null}

      <Panel aria-labelledby="catalog-heading">
        <CardHeader title={<span id="catalog-heading">Pick cards</span>} />
        <CardBody className="sc-stack">
          <FilterBar
            label="Card filters"
            filters={<Select size="sm" label="Filter rarity" value={rarity} onValueChange={setRarity} options={RARITIES.map((item) => ({ value: item, label: item }))} />}
            search={<Input size="sm" type="search" icon={<Search />} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search cards" aria-label="Search cards" />}
            actions={onRefresh ? <Button size="sm" variant="ghost" onClick={onRefresh} disabled={isRefreshing} icon={<RefreshCcw className={isRefreshing ? "cr-spin" : undefined} />}>Refresh catalog</Button> : null}
          />
          {filteredCards.length ? (
            <ul className="cr-picker-grid">
              {filteredCards.map((card) => {
                const active = selected.some((item) => item.id === card.id || item.name === card.name);
                return (
                  <li key={card.id ?? card.name}>
                    <button type="button" className="cr-picker-card" onClick={() => toggleCard(card)} aria-pressed={active}>
                      {active ? <Check className="cr-picker-card__check" aria-hidden="true" /> : null}
                      <span className="cr-picker-card__art"><CardImage card={card} className="cr-fit" /></span>
                      <strong>{card.name}</strong>
                      <span className="sc-caption">{card.rarity} · {card.elixir || "?"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState compact title="No cards match those filters." />}
        </CardBody>
      </Panel>
    </div>
  );
}

function DeckPerformance({ cards }: { cards: Card[] }) {
  const [mode, setMode] = useState<MetaMode>(DEFAULT_META_MODE);
  const ids = cards.map((card) => card.id).filter((id): id is number => typeof id === "number");
  const complete = ids.length === 8;
  const hash = complete ? deckHash(ids, []) : "";
  const stats = useConvexOneShot(deckMetaQuery, complete ? { deckHash: hash, mode, windowDays: DEFAULT_META_WINDOW } : "skip", { staleTime: 15 * 60_000 });

  return (
    <Panel aria-labelledby="deck-performance-heading">
      <CardHeader
        title={<span id="deck-performance-heading">Exact-deck performance</span>}
        action={<Select<MetaMode> size="sm" label="Battle mode" value={mode} onValueChange={setMode} options={META_MODES.map((item) => ({ value: item, label: modeLabel(item) }))} />}
      />
      <CardBody className="sc-stack">
        {!complete ? <p className="sc-muted">Pick all eight cards to look this deck up in the battle-log statistics.</p>
          : stats === undefined ? <p className="sc-muted" role="status">Looking up this deck…</p>
            : stats.uses === 0 ? <EmptyState compact title={`This exact list has not appeared in the ${modeLabel(mode)} sample from the last ${DEFAULT_META_WINDOW} days.`} detail="Rare does not mean bad; there is simply no observed result to report." />
              : (
                <StatGrid columns={3}>
                  <StatCard label="Games observed" value={stats.uses.toLocaleString()} hint={`last ${stats.windowDays} days`} />
                  <StatCard label="Win rate" value={`${(stats.winRate * 100).toFixed(1)}%`} hint={`${stats.wins.toLocaleString()} wins`} />
                  <StatCard label="Crowns per game" value={stats.crownsPerGame.toFixed(2)} hint="towers taken" />
                </StatGrid>
              )}
        <p className="sc-caption">Matched on the exact eight cards. Numbers are from crawled battle logs, not the official API. <SiteUiLink href="/meta" className="sc-link">Open the meta report</SiteUiLink>.</p>
      </CardBody>
    </Panel>
  );
}
