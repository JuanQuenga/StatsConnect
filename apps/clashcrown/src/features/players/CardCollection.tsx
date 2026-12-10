import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Button, Card, CardBody, CardHeader, EmptyState, FilterBar, Input, Notice, Select, SiteUiLink } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { cardSlug } from "@/lib/clash/cards";
import type { Card as ClashCard, Player } from "@/lib/clash/domain";
import { buildCardUpgradePlan, MAX_CARD_LEVEL } from "@/lib/clash/upgradeCosts";

const RARITIES = ["All", "Common", "Rare", "Epic", "Legendary", "Champion"] as const;
const OWNERSHIP = ["All", "Owned", "Missing"] as const;
const SORTS = ["Level: high to low", "Level: low to high", "Upgrade ready", "Rarity", "Name"] as const;
const RARITY_ORDER: readonly ClashCard["rarity"][] = ["Champion", "Legendary", "Epic", "Rare", "Common"];
type CollectionCard = ClashCard & { owned: boolean; upgradeReady: boolean };

function cardKey(card: ClashCard): string {
  return typeof card.id === "number" ? `id:${card.id}` : `name:${card.name.toLowerCase()}`;
}

/** Owned cards merged with the live catalog, so missing cards show too. */
function mergeCollection(ownedCards: ClashCard[], catalogCards: ClashCard[]): CollectionCard[] {
  const owned = new Map(ownedCards.map((card) => [cardKey(card), card]));
  const merged = catalogCards.map((catalogCard) => {
    const ownedCard = owned.get(cardKey(catalogCard));
    if (ownedCard) owned.delete(cardKey(catalogCard));
    const card = ownedCard
      ? { ...catalogCard, ...ownedCard, canEvolve: catalogCard.canEvolve || ownedCard.canEvolve, evolutionImage: ownedCard.evolutionImage ?? catalogCard.evolutionImage, heroImage: ownedCard.heroImage ?? catalogCard.heroImage, owned: true }
      : { ...catalogCard, owned: false };
    return { ...card, upgradeReady: card.owned && buildCardUpgradePlan(card).ready };
  });
  for (const card of owned.values()) merged.push({ ...card, owned: true, upgradeReady: buildCardUpgradePlan({ ...card, owned: true }).ready });
  return merged;
}

export function CardCollection({ player, catalogCards = [], catalogLoading = false, catalogError = false }: { player: Player; catalogCards?: ClashCard[]; catalogLoading?: boolean; catalogError?: boolean }) {
  const [search, setSearch] = useState("");
  const [rarity, setRarity] = useState<(typeof RARITIES)[number]>("All");
  const [ownership, setOwnership] = useState<(typeof OWNERSHIP)[number]>("All");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("Level: high to low");
  const [expanded, setExpanded] = useState(false);
  const hasCatalog = catalogCards.length > 0;
  const available = player.cardCollectionAvailable ?? player.cards.length > 0;
  const collection = useMemo(() => mergeCollection(player.cards, catalogCards), [catalogCards, player.cards]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return collection
      .filter((card) => (!query || card.name.toLowerCase().includes(query)) && (rarity === "All" || card.rarity === rarity) && (ownership === "All" || (ownership === "Owned") === card.owned))
      .sort((a, b) => {
        if (sort === "Level: high to low") return (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name);
        if (sort === "Level: low to high") return (a.level ?? Number.MAX_SAFE_INTEGER) - (b.level ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name);
        if (sort === "Upgrade ready") return Number(b.upgradeReady) - Number(a.upgradeReady) || (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name);
        if (sort === "Rarity") return RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name);
      });
  }, [collection, ownership, rarity, search, sort]);
  const shown = expanded ? filtered : filtered.slice(0, 24);
  const ownedCount = collection.filter((card) => card.owned).length;

  if (!available) {
    return (
      <Card aria-labelledby="profile-collection">
        <CardHeader title={<span id="profile-collection">Card Collection</span>} />
        <CardBody><EmptyState compact title="No cards available" detail="The API did not return this player’s card collection." /></CardBody>
      </Card>
    );
  }

  return (
    <Card aria-labelledby="profile-collection">
      <CardHeader
        title={<span id="profile-collection">Card Collection</span>}
        action={<span className="sc-caption sc-num">{ownedCount} owned · {hasCatalog ? collection.length - ownedCount : "—"} missing · {collection.filter((card) => card.upgradeReady).length} ready</span>}
      />
      <CardBody className="sc-stack">
        <FilterBar
          label="Collection filters"
          filters={(
            <>
              <Select size="sm" label="Rarity" value={rarity} onValueChange={setRarity} options={RARITIES.map((value) => ({ value, label: value }))} />
              <Select size="sm" label="Ownership" value={ownership} onValueChange={setOwnership} disabled={!hasCatalog} options={OWNERSHIP.map((value) => ({ value, label: value }))} />
              <Select size="sm" label="Sort" value={sort} onValueChange={setSort} options={SORTS.map((value) => ({ value, label: value }))} />
            </>
          )}
          search={<Input size="sm" type="search" icon={<Search />} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search collection" aria-label="Search collection" />}
        />
        {catalogLoading ? <p className="sc-caption" role="status">Loading the live card catalog to identify missing cards…</p> : null}
        {catalogError ? <Notice tone="warning">The live catalog could not be loaded. Owned cards are still shown, but missing-card totals and filters are unavailable.</Notice> : null}
        {filtered.length ? (
          <ul className="cr-collection">
            {shown.map((card) => {
              const maxed = card.level !== undefined && card.level >= MAX_CARD_LEVEL;
              const status = !card.owned ? "Not owned" : card.upgradeReady ? "Ready" : maxed ? "Max" : card.level !== undefined ? `Lv ${card.level}` : "Owned";
              return (
                <li key={cardKey(card)} className={card.owned ? undefined : "cr-collection__missing"}>
                  <SiteUiLink href={`/cards/${cardSlug(card.name)}`} aria-label={`${card.name}, ${card.owned ? "owned" : "missing"}`} className="cr-collection__card">
                    <CardImage card={card} />
                    <span className={`cr-collection__status${card.upgradeReady ? " cr-collection__status--ready" : ""}`}>{status}</span>
                  </SiteUiLink>
                </li>
              );
            })}
          </ul>
        ) : <p className="sc-muted">No cards match those collection filters.</p>}
        {filtered.length > 24 ? (
          <Button size="sm" variant="ghost" className="cr-center" onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Show fewer cards" : `Show all ${filtered.length} cards`}
          </Button>
        ) : null}
      </CardBody>
    </Card>
  );
}
