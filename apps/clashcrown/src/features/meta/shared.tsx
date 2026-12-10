import { useMemo, useState, type ReactNode } from "react";
import { Check, Copy, Hammer, Swords } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogTrigger,
  EmptyState,
  Entity,
  RateBar,
  Skeleton,
  TierList,
  buttonClassName,
  rateScale,
  type DataTableColumn,
  type TierItem,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { DeckStrip } from "@/components/network/DeckStrip";
import type { CardMover, TierRow } from "@/lib/analytics";
import { averageElixir, copyDeckLink, UNKNOWN_CARD_IMAGE } from "@/lib/clash/assets";
import { cardSlug } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import { deckBuilderHref } from "@/lib/metaReport";
import { clashBackend } from "@/lib/platformBackend";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { useMetaCopy } from "./metaCopy";

export type CardIndex = Map<number, Card>;

export function cardFor(id: number, byId: CardIndex): Card {
  return byId.get(id) ?? { id, name: `Card ${id}`, elixir: 0, rarity: "Common", image: UNKNOWN_CARD_IMAGE };
}

export function cardsFor(ids: readonly number[], byId: CardIndex): Card[] {
  return ids.map((id) => cardFor(id, byId));
}

export function cardHref(id: number, byId: CardIndex): string {
  const card = byId.get(id);
  return card ? `/cards/${cardSlug(card.name)}` : "/cards";
}

export function archetypeName(coreCardIds: readonly number[], byId: CardIndex): string {
  return coreCardIds.map((id) => cardFor(id, byId).name).join(" + ");
}

/** A compact methodology line that expands on demand. */
export function DataNote({ children, warning }: { children: ReactNode; warning?: ReactNode }) {
  const { copy } = useMetaCopy();
  return (
    <details className="cr-note">
      <summary>
        {copy.aboutData}
        {warning ? <Badge tone="warning">{warning}</Badge> : null}
      </summary>
      <div className="cr-note__body">{children}</div>
    </details>
  );
}

export function BlockSkeleton({ count = 3, height = 72 }: { count?: number; height?: number }) {
  const { copy } = useMetaCopy();
  return (
    <div className="cr-skeleton-stack" role="status" aria-label={copy.loading}>
      {Array.from({ length: count }, (_, index) => <Skeleton key={index} shape="block" height={height} />)}
    </div>
  );
}

export function CardIcon({ id, byId }: { id: number; byId: CardIndex }) {
  return <CardImage card={cardFor(id, byId)} className="cr-card-icon" />;
}

export type TableDeck = {
  deckHash: string;
  cardIds: number[];
  evolutionIds: number[];
  uses: number;
  winRate: number;
  usageRate: number;
  rating?: number;
};

const deckMatchupsQuery = clashBackend.meta.deckMatchups;

function evolutionIdsFromHash(deckHash: string): number[] {
  return deckHash.split("-").filter((token) => token.endsWith("e")).map((token) => Number(token.slice(0, -1))).filter((id) => Number.isInteger(id));
}

/**
 * Observed decks as one DataTable: rank, the eight cards, win rate and usage
 * with inline rate bars, games, elixir and the deck actions. On mobile the
 * row keeps rank, cards and win rate; the rest folds into the detail row.
 */
export function DeckTable({ decks, byId, caption, showMatchups = true, loading = false, empty, startRank = 1 }: {
  decks: readonly TableDeck[];
  byId: CardIndex;
  caption: string;
  showMatchups?: boolean;
  loading?: boolean;
  empty?: ReactNode;
  startRank?: number;
}) {
  const { copy, pct, count } = useMetaCopy();
  const usageMax = useMemo(() => rateScale(decks.map((deck) => deck.usageRate)), [decks]);
  const hasRating = decks.some((deck) => deck.rating !== undefined);
  const columns = useMemo<DataTableColumn<TableDeck>[]>(() => {
    const list: DataTableColumn<TableDeck>[] = [
      { key: "rank", header: "#", role: "rank", cell: (_deck, index) => <span className="sc-num">{startRank + index}</span> },
      {
        key: "deck",
        header: "Deck",
        role: "entity",
        width: "44%",
        cell: (deck, index) => (
          <DeckStrip cards={cardsFor(deck.cardIds, byId)} evolutionIds={deck.evolutionIds} size="sm" label={copy.deckLabel(startRank + index)} />
        ),
      },
      {
        key: "win",
        header: copy.winRate,
        role: "metric",
        primary: true,
        width: "112px",
        cell: (deck) => <RateBar value={deck.winRate}>{pct(deck.winRate)}</RateBar>,
      },
      {
        key: "usage",
        header: copy.usage,
        role: "metric",
        width: "112px",
        cell: (deck) => <RateBar kind="usage" value={deck.usageRate} max={usageMax}>{pct(deck.usageRate, 2)}</RateBar>,
      },
      { key: "games", header: copy.games, role: "metric", width: "80px", cell: (deck) => count(deck.uses) },
      {
        key: "elixir",
        header: copy.elixir,
        role: "metric",
        width: "72px",
        cell: (deck) => {
          const elixir = averageElixir(deck.cardIds.map((id) => ({ elixirCost: byId.get(id)?.elixir })));
          return elixir ? elixir.toFixed(1) : "–";
        },
      },
    ];
    if (hasRating) {
      list.splice(2, 0, {
        key: "rating",
        header: "Rating",
        role: "metric",
        width: "72px",
        cell: (deck) => (deck.rating === undefined ? "–" : String(Math.round(deck.rating * 100))),
      });
    }
    list.push({
      key: "actions",
      header: <span className="sc-visually-hidden">Actions</span>,
      detailLabel: "Actions",
      role: "text",
      width: showMatchups ? "156px" : "124px",
      align: "end",
      cell: (deck, index) => <DeckActions deck={deck} byId={byId} rank={startRank + index} showMatchups={showMatchups} />,
    });
    return list;
  }, [byId, copy, count, hasRating, pct, showMatchups, startRank, usageMax]);

  if (!loading && !decks.length) return <>{empty ?? <EmptyState title={copy.emptyDecks} detail={copy.emptyHint} />}</>;
  return (
    <DataTable
      className="cr-deck-table"
      columns={columns}
      rows={decks}
      getRowKey={(deck) => deck.deckHash}
      caption={caption}
      loading={loading}
      loadingRows={6}
      empty={empty ?? <EmptyState compact title={copy.emptyDecks} detail={copy.emptyHint} />}
      expandLabel={(_deck, index) => `${copy.deckLabel(startRank + index)}: details`}
      stickyHeader={false}
    />
  );
}

function DeckActions({ deck, byId, rank, showMatchups }: { deck: TableDeck; byId: CardIndex; rank: number; showMatchups: boolean }) {
  const { copy } = useMetaCopy();
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const link = copyDeckLink(deck.cardIds);

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 2200);
  }

  return (
    <span className="cr-row-actions">
      {link ? (
        <Button size="icon-sm" variant="ghost" href={link} target="_blank" rel="noopener noreferrer" aria-label={copy.copyToGame}>
          <span aria-hidden="true">↗</span>
        </Button>
      ) : null}
      <Button size="icon-sm" variant="ghost" onClick={() => void copyLink()} disabled={!link} aria-label={copied === "copied" ? copy.linkCopied : copy.copyLink}>
        {copied === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </Button>
      <Button size="icon-sm" variant="ghost" href={deckBuilderHref(deck.cardIds)} aria-label={copy.openBuilder}>
        <Hammer aria-hidden="true" />
      </Button>
      {showMatchups ? (
        <Dialog>
          <DialogTrigger className={buttonClassName({ variant: "ghost", size: "icon-sm" })} aria-label={`${copy.matchups}: ${copy.deckLabel(rank)}`}>
            <Swords aria-hidden="true" />
          </DialogTrigger>
          <DialogContent size="lg" title={`${copy.matchups} · ${copy.deckLabel(rank)}`}>
            <DeckMatchups deckHash={deck.deckHash} byId={byId} />
          </DialogContent>
        </Dialog>
      ) : null}
      <span className="sc-visually-hidden" role="status" aria-live="polite">
        {copied === "copied" ? copy.linkCopied : copied === "failed" ? copy.copyFailed : ""}
      </span>
    </span>
  );
}

function DeckMatchups({ deckHash, byId }: { deckHash: string; byId: CardIndex }) {
  const { copy, pct, count } = useMetaCopy();
  const matchups = useConvexOneShot(deckMatchupsQuery, { deckHash }, { staleTime: 15 * 60_000 });
  if (!matchups) return <BlockSkeleton count={2} height={56} />;
  const groups = [
    { key: "best", title: copy.bestMatchups, rows: matchups.best },
    { key: "worst", title: copy.worstMatchups, rows: matchups.worst },
  ];
  return (
    <div className="sc-stack">
      {groups.map((group) => (
        <section key={group.key} className="sc-stack" aria-label={group.title}>
          <p className="cr-label">{group.title}</p>
          {group.rows.length ? (
            <ul className="cr-matchups">
              {group.rows.map((row) => (
                <li key={row.oppDeckHash}>
                  <DeckStrip cards={cardsFor(row.cardIds, byId)} evolutionIds={evolutionIdsFromHash(row.oppDeckHash)} label={copy.opponentDeck} size="sm" linkCards={false} />
                  <RateBar value={row.winRate}>{pct(row.winRate)}</RateBar>
                  <span className="sc-caption sc-num">{copy.matchupGames(count(row.uses))}</span>
                </li>
              ))}
            </ul>
          ) : <p className="sc-muted">{copy.matchupsEmpty(matchups.minUses)}</p>}
        </section>
      ))}
      <p className="sc-caption">{copy.matchupsNote(matchups.windowDays, matchups.minUses)}</p>
    </div>
  );
}

const TIERS = ["S", "A", "B", "C"] as const;

/** Card tiers as site-ui TierList rows of card chips (win rate as chip meta). */
export function CardTiers({ tiers, byId, only, limitPerTier, label }: { tiers: readonly TierRow[]; byId: CardIndex; only?: ReadonlyArray<(typeof TIERS)[number]>; limitPerTier?: number; label: string }) {
  const { copy, pct, count } = useMetaCopy();
  const groups = (only ?? TIERS).map((tier) => {
    const rows = tiers.filter((row) => row.tier === tier);
    const shown = limitPerTier ? rows.slice(0, limitPerTier) : rows;
    const items: TierItem[] = shown.map((row) => {
      const card = cardFor(row.cardId, byId);
      return {
        key: String(row.cardId),
        name: card.name,
        href: cardHref(row.cardId, byId),
        icon: <CardImage card={card} className="cr-fit" />,
        meta: pct(row.winRate),
        label: `${card.name}: ${pct(row.winRate)} ${copy.winRate.toLowerCase()}, ${copy.cardTooltipGames(count(row.uses))}`,
      };
    });
    if (limitPerTier && rows.length > limitPerTier) items.push({ key: `${tier}-more`, name: `+${rows.length - limitPerTier}` });
    return { tier, items };
  });
  return <TierList groups={groups} label={label} emptyLabel={copy.tierEmpty} />;
}

/** Rising and falling cards, side by side. */
export function MoverLists({ risers, decliners, byId, limit = 6 }: { risers: readonly CardMover[]; decliners: readonly CardMover[]; byId: CardIndex; limit?: number }) {
  const { copy, pts } = useMetaCopy();
  const groups = [
    { key: "up", title: copy.rising, rows: risers },
    { key: "down", title: copy.falling, rows: decliners },
  ] as const;
  return (
    <div className="cr-movers-grid">
      {groups.map((group) => (
        <div key={group.key} className="sc-stack">
          <h3 className={`cr-label cr-delta--${group.key}`}>{group.title}</h3>
          {group.rows.length ? (
            <ul className="cr-list">
              {group.rows.slice(0, limit).map((row) => {
                const card = cardFor(row.cardId, byId);
                return (
                  <li key={row.cardId}>
                    <Entity name={card.name} href={cardHref(row.cardId, byId)} icon={<CardImage card={card} className="cr-fit" />} sub={copy.winPoints(pts(row.winRateDelta))} />
                    <span className={`cr-delta cr-delta--${row.usageDelta >= 0 ? "up" : "down"} sc-num`}>{copy.usagePoints(pts(row.usageDelta))}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="sc-muted">{copy.emptyMovers}</p>}
        </div>
      ))}
    </div>
  );
}
