import { AlertCircle, Check, Copy, Hammer, Info, LoaderCircle, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import type { FunctionReturnType } from "convex/server";
import {
  Badge,
  Button,
  Card as Panel,
  CardBody,
  CardHeader,
  EmptyState,
  FilterBar,
  Input,
  Notice,
  RateBar,
  Select,
} from "@statsconnect/site-ui";
import { DeckStrip } from "@/components/network/DeckStrip";
import { BlockSkeleton } from "@/features/meta/shared";
import { copyDeckLink, UNKNOWN_CARD_IMAGE } from "@/lib/clash/assets";
import { META_MODES, modeLabel, type MetaMode } from "@/lib/clash/battles";
import type { Card, Player } from "@/lib/clash/domain";
import { usePlayerAcquisition } from "@/lib/clash/profileAcquisition";
import { normalizeTag } from "@/lib/clash/tag";
import { errorMessage } from "@/lib/convex";
import {
  deckCost,
  discoverDecksQuery,
  findReplacements,
  personalizeDecks,
  selectWarDecks,
  type DiscoveryDeck,
  type DiscoverySort,
  type PersonalizedDeck,
} from "@/lib/deckDiscovery";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

type DiscoveryView = "discover" | "war";

type DeckDiscoveryProps = {
  cards: Card[];
  view: DiscoveryView;
  catalogMessage?: string;
  onUseDeck: (cards: Card[], deckHash: string) => void;
};

type TrophyBand = "all" | "under5000" | "5000to6999" | "7000to8999" | "9000plus";

const TROPHY_BANDS: readonly { value: TrophyBand; label: string }[] = [
  { value: "all", label: "All observed" },
  { value: "under5000", label: "Under 5,000" },
  { value: "5000to6999", label: "5,000–6,999" },
  { value: "7000to8999", label: "7,000–8,999" },
  { value: "9000plus", label: "9,000+" },
];

function trophyRange(band: TrophyBand) {
  if (band === "under5000") return { maxTrophies: 4999 };
  if (band === "5000to6999") return { minTrophies: 5000, maxTrophies: 6999 };
  if (band === "7000to8999") return { minTrophies: 7000, maxTrophies: 8999 };
  if (band === "9000plus") return { minTrophies: 9000 };
  return {};
}

function numeric(value: string, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function cardsForIds(ids: readonly number[], catalog: Map<number, Card>): Card[] {
  return ids.map((id) => catalog.get(id) ?? { id, name: "Unknown Card", elixir: 0, rarity: "Common", image: UNKNOWN_CARD_IMAGE });
}

export function DeckDiscovery({ cards, view, catalogMessage, onUseDeck }: DeckDiscoveryProps) {
  const [tagInput, setTagInput] = useState("");
  const [playerTag, setPlayerTag] = useState("");
  const [tagError, setTagError] = useState("");
  const [mode, setMode] = useState<MetaMode>("pathOfLegends");
  const [windowDays, setWindowDays] = useState<1 | 7>(7);
  const [sort, setSort] = useState<DiscoverySort>("rating");
  const [includeCardIds, setIncludeCardIds] = useState<number[]>([]);
  const [excludeCardIds, setExcludeCardIds] = useState<number[]>([]);
  const [minElixir, setMinElixir] = useState("0");
  const [maxElixir, setMaxElixir] = useState("9");
  const [minCycle, setMinCycle] = useState("0");
  const [maxCycle, setMaxCycle] = useState("36");
  const [minEvolutions, setMinEvolutions] = useState("0");
  const [maxEvolutions, setMaxEvolutions] = useState("8");
  const [trophyBand, setTrophyBand] = useState<TrophyBand>("all");
  const [arenaName, setArenaName] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(20);

  const catalog = useMemo(() => new Map(
    cards.filter((card): card is Card & { id: number } => typeof card.id === "number").map((card) => [card.id, card]),
  ), [cards]);
  const trophy = trophyRange(trophyBand);
  const discovery = useConvexOneShot(
    discoverDecksQuery,
    view === "discover"
      ? {
          mode,
          windowDays,
          includeCardIds,
          excludeCardIds,
          minEvolutions: numeric(minEvolutions, 0),
          maxEvolutions: numeric(maxEvolutions, 8),
          ...trophy,
          ...(arenaName.trim() ? { arenaName: arenaName.trim() } : {}),
          sort,
          limit: 100,
        }
      : "skip",
    { staleTime: 15 * 60_000 },
  );
  const warDiscovery = useConvexOneShot(
    discoverDecksQuery,
    view === "war" ? { mode: "clanWar", windowDays: 7, sort: "rating", limit: 100 } : "skip",
    { staleTime: 15 * 60_000 },
  );

  const playerQuery = usePlayerAcquisition(playerTag, { enabled: Boolean(playerTag) });
  const player = playerQuery.data;

  const costFiltered = useMemo(() => {
    const minAverage = numeric(minElixir, 0);
    const maxAverage = numeric(maxElixir, 9);
    const cycleMin = numeric(minCycle, 0);
    const cycleMax = numeric(maxCycle, 36);
    return (discovery?.decks ?? []).filter((deck) => {
      const cost = deckCost(deck.cardIds, catalog);
      if (!cost) return minAverage <= 0 && maxAverage >= 9 && cycleMin <= 0 && cycleMax >= 36;
      return cost.average >= minAverage && cost.average <= maxAverage && cost.cycle >= cycleMin && cost.cycle <= cycleMax;
    });
  }, [catalog, discovery?.decks, maxCycle, maxElixir, minCycle, minElixir]);
  const personalized = useMemo(() => (player ? personalizeDecks(costFiltered, player) : null), [costFiltered, player]);
  const visibleDecks: Array<DiscoveryDeck | PersonalizedDeck> = personalized ?? costFiltered;
  const displayedDecks = visibleDecks.slice(0, visibleLimit);
  const personalizedWar = useMemo(() => (player && warDiscovery ? personalizeDecks(warDiscovery.decks, player) : []), [player, warDiscovery]);
  const warSet = useMemo(() => selectWarDecks(personalizedWar), [personalizedWar]);

  function connectPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const normalized = normalizeTag(tagInput);
      setTagError("");
      setPlayerTag(normalized);
    } catch (error) {
      setTagError(errorMessage(error));
    }
  }

  async function copyDeck(deck: DiscoveryDeck) {
    const link = copyDeckLink(deck.cardIds);
    if (!link) {
      setCopyNotice("This observed row does not contain eight valid card ids.");
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopyNotice("Official Clash Royale deck link copied.");
    } catch {
      setCopyNotice("Copying was blocked by your browser.");
    }
  }

  function loadBuilder(deck: DiscoveryDeck) {
    const resolved = deck.cardIds.map((cardId) => catalog.get(cardId)).filter((card): card is Card & { id: number } => Boolean(card));
    if (resolved.length !== 8) {
      setCopyNotice("The live card catalog has not resolved every card in this deck yet.");
      return;
    }
    onUseDeck(resolved, deck.deckHash);
  }

  return (
    <div className="cr-meta-stack">
      <PlayerSeed
        tagInput={tagInput}
        setTagInput={setTagInput}
        onSubmit={connectPlayer}
        loading={playerQuery.isRefreshing}
        player={player}
        error={tagError || playerQuery.errorMessage || ""}
        onClear={() => { setPlayerTag(""); setTagInput(""); }}
      />

      {view === "war" ? (
        <WarDiscovery
          player={player}
          loading={warDiscovery === undefined || playerQuery.isRefreshing}
          dataAvailable={Boolean(warDiscovery?.decks.length)}
          warSet={warSet}
          observed={personalizedWar}
          catalog={catalog}
          copyNotice={copyNotice}
          onCopy={copyDeck}
          onUse={loadBuilder}
        />
      ) : (
        <>
          <Panel aria-labelledby="filters-heading">
            <CardHeader title={<span id="filters-heading">Deck filters</span>} />
            <CardBody className="sc-stack">
              <FilterBar
                label="Deck filters"
                filters={(
                  <>
                    <Select<MetaMode> size="sm" label="Mode" value={mode} onValueChange={setMode} options={META_MODES.map((item) => ({ value: item, label: modeLabel(item) }))} />
                    <Select size="sm" label="Time window" value={String(windowDays)} onValueChange={(value) => setWindowDays(Number(value) as 1 | 7)} options={[{ value: "1", label: "Last day" }, { value: "7", label: "Last 7 days" }]} />
                    <Select<DiscoverySort> size="sm" label="Sort by" value={sort} onValueChange={setSort} options={[{ value: "rating", label: "Rating" }, { value: "popularity", label: "Popularity" }, { value: "winRate", label: "Win rate" }]} />
                    <Select<TrophyBand> size="sm" label="Trophy band" value={trophyBand} onValueChange={setTrophyBand} options={TROPHY_BANDS} />
                  </>
                )}
                search={<Input size="sm" value={arenaName} onChange={(event) => setArenaName(event.target.value)} placeholder="Arena contains, e.g. Legendary" aria-label="Arena contains" />}
              />
              <div className="cr-range-grid">
                <RangeFields label="Average elixir" min={minElixir} max={maxElixir} onMin={setMinElixir} onMax={setMaxElixir} step="0.1" />
                <RangeFields label="4-card cycle" min={minCycle} max={maxCycle} onMin={setMinCycle} onMax={setMaxCycle} step="1" />
                <RangeFields label="Evolution count" min={minEvolutions} max={maxEvolutions} onMin={setMinEvolutions} onMax={setMaxEvolutions} step="1" />
              </div>
              <div className="cr-two-up">
                <CardRule label="Must include" cards={cards} selected={includeCardIds} blocked={excludeCardIds} onChange={setIncludeCardIds} />
                <CardRule label="Must exclude" cards={cards} selected={excludeCardIds} blocked={includeCardIds} onChange={setExcludeCardIds} />
              </div>
            </CardBody>
          </Panel>

          {catalogMessage ? <Notice tone="warning" icon={<AlertCircle />}>{catalogMessage} Elixir filters can only evaluate cards present in the loaded catalog.</Notice> : null}
          {discovery === undefined ? (
            <Panel aria-label="Ranking observed decks">
              <CardBody className="sc-stack">
                <p className="sc-muted" role="status"><strong>Ranking observed decks</strong> · Reading the bounded battle-log sample and applying your filters.</p>
                <BlockSkeleton count={4} height={88} />
              </CardBody>
            </Panel>
          ) : (
            <Panel aria-labelledby="discovery-results-heading" aria-live="polite">
              <CardHeader
                title={<span id="discovery-results-heading">{player ? `Recommended for ${player.name}` : `${modeLabel(mode)} results`}</span>}
                action={<span className="sc-caption sc-num">{displayedDecks.length} shown from {discovery.totalRanked} ranked decks · {discovery.windowDays}-day sample</span>}
              />
              <CardBody className="sc-stack">
                <CoverageNotes discovery={discovery} trophyBand={trophyBand} arenaName={arenaName} player={player} />
                {copyNotice ? <Notice tone="info">{copyNotice}</Notice> : null}
                {visibleDecks.length ? (
                  <>
                    <ol className="cr-deck-rows">
                      {displayedDecks.map((deck, index) => (
                        <li key={deck.deckHash}>
                          <ObservedDeckRow deck={deck} displayRank={index + 1} catalog={catalog} player={player} observed={discovery.decks} onCopy={copyDeck} onUse={loadBuilder} />
                        </li>
                      ))}
                    </ol>
                    {displayedDecks.length < visibleDecks.length ? (
                      <Button className="cr-center" onClick={() => setVisibleLimit((current) => current + 20)}>
                        Show {Math.min(20, visibleDecks.length - displayedDecks.length)} more decks
                      </Button>
                    ) : null}
                  </>
                ) : <EmptyResults hasRanked={discovery.totalRanked > 0} hasCatalog={catalog.size > 0} />}
              </CardBody>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function PlayerSeed({ tagInput, setTagInput, onSubmit, loading, player, error, onClear }: {
  tagInput: string;
  setTagInput: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  loading: boolean;
  player?: Player;
  error: string;
  onClear: () => void;
}) {
  return (
    <Panel aria-labelledby="player-seed-heading">
      <CardHeader title={<span id="player-seed-heading">Match decks to your collection</span>}>
        <p className="sc-caption">Use a player tag to account for owned cards and their reported levels. The tag fetch is read-only.</p>
      </CardHeader>
      <CardBody className="sc-stack">
        <form onSubmit={onSubmit} className="cr-inline-form">
          <Input icon={<Search />} value={tagInput} onChange={(event) => setTagInput(event.target.value)} placeholder="#PLAYER TAG" autoComplete="off" aria-label="Player tag" />
          <Button type="submit" variant="primary" disabled={loading} icon={loading ? <LoaderCircle className="cr-spin" /> : <Sparkles />}>{loading ? "Loading" : "Personalize"}</Button>
          {player ? <Button variant="ghost" onClick={onClear} icon={<X />}>Clear</Button> : null}
        </form>
        {player ? <Notice tone="positive" icon={<Check />}>Using {player.name} · #{player.tag} · {player.cards.length} owned cards reported</Notice> : null}
        {error ? <Notice tone="negative">{error}</Notice> : null}
      </CardBody>
    </Panel>
  );
}

function RangeFields({ label, min, max, onMin, onMax, step }: { label: string; min: string; max: string; onMin: (value: string) => void; onMax: (value: string) => void; step: string }) {
  return (
    <fieldset className="cr-range">
      <legend className="cr-label">{label}</legend>
      <Input size="sm" type="number" inputMode="decimal" min="0" step={step} value={min} onChange={(event) => onMin(event.target.value)} aria-label={`${label} minimum`} placeholder="Min" />
      <span className="sc-muted" aria-hidden="true">–</span>
      <Input size="sm" type="number" inputMode="decimal" min="0" step={step} value={max} onChange={(event) => onMax(event.target.value)} aria-label={`${label} maximum`} placeholder="Max" />
    </fieldset>
  );
}

function CardRule({ label, cards, selected, blocked, onChange }: { label: string; cards: Card[]; selected: number[]; blocked: number[]; onChange: (value: number[]) => void }) {
  const [choice, setChoice] = useState<string | null>(null);
  const indexed = new Map(cards.filter((card): card is Card & { id: number } => typeof card.id === "number").map((card) => [card.id, card]));
  const options = cards
    .filter((card): card is Card & { id: number } => typeof card.id === "number" && !selected.includes(card.id) && !blocked.includes(card.id))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((card) => ({ value: String(card.id), label: card.name }));
  function add() {
    const id = Number(choice);
    if (!choice || !Number.isFinite(id) || selected.includes(id) || blocked.includes(id)) return;
    onChange([...selected, id]);
    setChoice(null);
  }
  return (
    <div className="sc-stack">
      <div className="cr-inline-form">
        <Select size="sm" label={label} value={choice} onValueChange={setChoice} placeholder="Choose a card" options={options} />
        <Button size="sm" onClick={add} disabled={!choice}>Add</Button>
      </div>
      {selected.length ? (
        <ul className="cr-chips">
          {selected.map((cardId) => (
            <li key={cardId}>
              <Button size="sm" variant="secondary" iconEnd={<X />} onClick={() => onChange(selected.filter((id) => id !== cardId))} aria-label={`Remove ${indexed.get(cardId)?.name ?? cardId} filter`}>
                {indexed.get(cardId)?.name ?? `Card ${cardId}`}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CoverageNotes({ discovery, trophyBand, arenaName, player }: { discovery: NonNullable<FunctionReturnType<typeof discoverDecksQuery>>; trophyBand: TrophyBand; arenaName: string; player?: Player }) {
  return (
    <div className="sc-stack">
      {player
        ? <p className="sc-caption cr-inline-icon cr-wrap"><Sparkles aria-hidden="true" /><span><strong>Personal score:</strong> 50 points observed rating + 30 ownership + 20 level readiness. Level readiness uses each card’s reported level as a share of its max level.</span></p>
        : <p className="sc-caption cr-inline-icon cr-wrap"><Info aria-hidden="true" /><span><strong>Rating:</strong> 80% conservative win-rate estimate + 20% relative popularity. Small samples are intentionally penalized.</span></p>}
      {trophyBand !== "all" && !discovery.trophyFilterApplied ? <Notice tone="warning" icon={<AlertCircle />}>Trophy data has not reached this ranking window yet, so the requested trophy band was not applied.</Notice> : null}
      {trophyBand !== "all" && discovery.trophyFilterApplied ? <Notice tone="info" icon={<ShieldCheck />}>Trophy band applied to decks with observed starting-trophy samples ({discovery.trophyCoverage.decks}/{discovery.totalRanked} ranked decks covered).</Notice> : null}
      {arenaName.trim() && !discovery.arenaFilterApplied ? <Notice tone="warning" icon={<AlertCircle />}>Arena data is not available in this window yet, so the arena filter was not applied.</Notice> : null}
    </div>
  );
}

function ObservedDeckRow({ deck, displayRank, catalog, player, observed, onCopy, onUse }: { deck: DiscoveryDeck | PersonalizedDeck; displayRank: number; catalog: Map<number, Card>; player?: Player; observed: DiscoveryDeck[]; onCopy: (deck: DiscoveryDeck) => void; onUse: (deck: DiscoveryDeck) => void }) {
  const cost = deckCost(deck.cardIds, catalog);
  const isPersonal = "personalScore" in deck;
  const replacements = isPersonal && player ? findReplacements(deck, observed, player) : [];
  return (
    <article className="cr-deck-row">
      <div className="cr-deck-row__rank">
        <span className="sc-caption sc-num">#{displayRank}</span>
        <strong className="sc-num">{isPersonal ? `${deck.personalScore.toFixed(0)}/100` : `${(deck.rating * 100).toFixed(0)}/100`}</strong>
        <span className="sc-caption">{isPersonal ? "personal score" : "observed rating"}</span>
      </div>
      <div className="cr-deck-row__main">
        <h3 className="cr-deck-row__title">{deckSignature(deck, catalog)}</h3>
        <DeckStrip cards={cardsForIds(deck.cardIds, catalog)} evolutionIds={deck.evolutionIds} label="Deck cards" />
      </div>
      <dl className="cr-deck-row__metrics">
        <div>
          <dt className="cr-label">Win rate</dt>
          <dd><RateBar value={deck.winRate}>{(deck.winRate * 100).toFixed(1)}%</RateBar><span className="sc-caption sc-num">{deck.wins}/{deck.uses} games won</span></dd>
        </div>
        <div>
          <dt className="cr-label">Popularity</dt>
          <dd><span className="sc-num">{(deck.usageRate * 100).toFixed(2)}%</span><span className="sc-caption sc-num">{deck.uses.toLocaleString()} observations</span></dd>
        </div>
        <div>
          <dt className="cr-label">Elixir / cycle</dt>
          <dd><span className="sc-num">{cost ? `${cost.average.toFixed(1)} / ${cost.cycle}` : "Unavailable"}</span><span className="sc-caption">{deck.evolutionIds.length} evolution{deck.evolutionIds.length === 1 ? "" : "s"}</span></dd>
        </div>
      </dl>
      <div className="cr-deck-row__actions">
        <Button size="sm" icon={<Hammer />} onClick={() => onUse(deck)}>Use in builder</Button>
        <Button size="sm" variant="ghost" icon={<Copy />} onClick={() => onCopy(deck)}>Copy to game</Button>
      </div>
      {isPersonal ? <PersonalFit deck={deck} catalog={catalog} replacements={replacements} /> : null}
    </article>
  );
}

const WIN_CONDITIONS = new Set([
  "Balloon", "Battle Ram", "Electro Giant", "Elixir Golem", "Giant", "Goblin Barrel", "Goblin Drill",
  "Goblin Giant", "Golem", "Graveyard", "Hog Rider", "Lava Hound", "Miner", "Mortar", "Ram Rider",
  "Royal Giant", "Royal Hogs", "Skeleton Barrel", "Three Musketeers", "Wall Breakers", "X-Bow",
]);

/** A compact, honest label from cards in the deck—not a guessed archetype. */
function deckSignature(deck: DiscoveryDeck, catalog: Map<number, Card>) {
  const cards = deck.cardIds.map((cardId) => catalog.get(cardId)).filter((card): card is Card => Boolean(card));
  const anchors = cards.filter((card) => WIN_CONDITIONS.has(card.name));
  const fallback = [...cards].sort((left, right) => right.elixir - left.elixir || left.name.localeCompare(right.name));
  const names = (anchors.length ? anchors : fallback).slice(0, 2).map((card) => card.name);
  return names.length ? `${names.join(" + ")} deck` : "Observed deck";
}

function PersonalFit({ deck, catalog, replacements }: { deck: PersonalizedDeck; catalog: Map<number, Card>; replacements: ReturnType<typeof findReplacements> }) {
  return (
    <details className="cr-note cr-deck-row__fit">
      <summary>Why this score and what to swap</summary>
      <div className="cr-note__body">
        <p className="cr-chips">
          <Badge>Observed <strong className="sc-num">{(deck.rating * 50).toFixed(1)}/50</strong></Badge>
          <Badge>Owned <strong className="sc-num">{(deck.ownershipScore * 30).toFixed(1)}/30</strong></Badge>
          <Badge>Level-ready <strong className="sc-num">{(deck.readinessScore * 20).toFixed(1)}/20</strong></Badge>
        </p>
        {deck.missingCardIds.length === 0 && deck.underleveledCardIds.length === 0 ? (
          <p className="cr-inline-icon cr-wrap cr-delta--up"><Check aria-hidden="true" />All eight cards are owned and none falls materially below this collection’s typical level ratio.</p>
        ) : replacements.map((suggestion) => {
          const weak = catalog.get(suggestion.cardId);
          return (
            <div key={suggestion.cardId}>
              <strong>{deck.missingCardIds.includes(suggestion.cardId) ? "Missing" : "Underleveled"}: {weak?.name ?? `Card ${suggestion.cardId}`}</strong>
              {suggestion.options.length ? (
                <ul>
                  {suggestion.options.map((option) => (
                    <li key={option.cardId}>{catalog.get(option.cardId)?.name ?? `Card ${option.cardId}`} — appears in an observed deck sharing {option.sharedCards} of the other 7 cards ({option.observedUses} games in that deck’s sample).</li>
                  ))}
                </ul>
              ) : <p>No owned replacement appeared in a sufficiently similar observed deck. The data does not support a reliable swap.</p>}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function WarDiscovery({ player, loading, dataAvailable, warSet, observed, catalog, copyNotice, onCopy, onUse }: { player?: Player; loading: boolean; dataAvailable: boolean; warSet: ReturnType<typeof selectWarDecks>; observed: PersonalizedDeck[]; catalog: Map<number, Card>; copyNotice: string; onCopy: (deck: DiscoveryDeck) => void; onUse: (deck: DiscoveryDeck) => void }) {
  return (
    <Panel aria-labelledby="war-set-heading">
      <CardHeader title={<span id="war-set-heading">Four-deck war set</span>} action={<span className="sc-caption">7-day Clan War observations · no card overlaps</span>} />
      <CardBody className="sc-stack">
        {!player ? (
          <EmptyState icon={<ShieldCheck />} title="Connect a player tag first" detail="War sets must be built from cards the player actually owns, so there is no generic or pretend result." />
        ) : loading ? (
          <>
            <p className="sc-muted" role="status"><strong>Ranking observed decks</strong> · Reading the bounded battle-log sample and applying your filters.</p>
            <BlockSkeleton count={4} height={88} />
          </>
        ) : !dataAvailable ? (
          <EmptyState icon={<AlertCircle />} title="No ranked Clan War decks yet" detail="The battle crawler has not produced enough five-game deck samples for this window. Try Discovery in another mode while the war sample grows." />
        ) : !warSet.complete ? (
          <EmptyState
            icon={<AlertCircle />}
            title={`Only ${warSet.decks.length} non-overlapping deck${warSet.decks.length === 1 ? "" : "s"} found`}
            detail={`${warSet.eligibleDecks} observed Clan War decks use only owned cards, but the current sample cannot form four disjoint eight-card decks. Showing a partial set would not be a valid war recommendation.`}
          />
        ) : (
          <>
            <p className="sc-caption cr-inline-icon cr-wrap"><Info aria-hidden="true" /><span>Selected by exact search over the strongest {Math.min(warSet.eligibleDecks, 40)} fully-owned observed decks. Scores use observed results, ownership, and reported card levels.</span></p>
            {copyNotice ? <Notice tone="info">{copyNotice}</Notice> : null}
            <ol className="cr-deck-rows">
              {warSet.decks.map((deck, index) => (
                <li key={deck.deckHash}>
                  <ObservedDeckRow deck={deck} displayRank={index + 1} catalog={catalog} player={player} observed={observed} onCopy={onCopy} onUse={onUse} />
                </li>
              ))}
            </ol>
          </>
        )}
      </CardBody>
    </Panel>
  );
}

function EmptyResults({ hasRanked, hasCatalog }: { hasRanked: boolean; hasCatalog: boolean }) {
  return (
    <EmptyState
      icon={<AlertCircle />}
      title={hasRanked ? "No decks match every filter" : "No ranked decks in this sample"}
      detail={!hasCatalog ? "The card catalog is unavailable, so elixir and cycle filters cannot be evaluated." : hasRanked ? "Remove one include/exclude rule or widen the elixir, cycle, evolution, trophy, or arena range." : "A deck needs at least five observations before it enters discovery. Try a 7-day window or another mode."}
    />
  );
}
