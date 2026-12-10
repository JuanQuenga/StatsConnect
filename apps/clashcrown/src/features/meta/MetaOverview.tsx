import type { ReactNode } from "react";
import { Button, Card, CardBody, CardHeader, DataTable, EmptyState, RateBar, SiteUiLink, SectionHeader, Sparkline, type DataTableColumn } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { DeckStrip } from "@/components/network/DeckStrip";
import { deckReportQuery, type Archetype, type CardReport } from "@/lib/analytics";
import type { DiscoveryPayload } from "@/lib/deckDiscovery";
import { buildMetaSummary, nextMetaState, selectMetaPulse, serializeMetaQuery, type MetaState } from "@/lib/metaReport";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import type { MetaChange } from "./MetaPage";
import { useMetaCopy } from "./metaCopy";
import { archetypeName, BlockSkeleton, CardTiers, cardFor, cardsFor, DataNote, DeckTable, MoverLists, type CardIndex } from "./shared";

/** One highlight in the pulse strip; the whole tile is the button. */
function PulseTile({ label, art, headline, sub, onSelect, loading, wide = false }: {
  wide?: boolean;
  label: string;
  art?: ReactNode;
  headline?: string;
  sub?: string;
  onSelect?: () => void;
  loading: boolean;
}) {
  const { copy } = useMetaCopy();
  const interactive = Boolean(onSelect && !loading && headline);
  const body = (
    <>
      <span className="cr-pulse__label">{label}</span>
      <span className="cr-pulse__art" aria-hidden="true">{loading ? null : art}</span>
      <strong className="cr-pulse__headline">{loading ? "…" : headline ?? copy.pulseNoData}</strong>
      {sub && !loading ? <span className="cr-pulse__sub">{sub}</span> : null}
    </>
  );
  return interactive ? (
    <button type="button" className={wide ? "cr-pulse cr-pulse--wide" : "cr-pulse"} onClick={onSelect} aria-label={[label, headline, sub].filter(Boolean).join(". ")}>{body}</button>
  ) : <div className={wide ? "cr-pulse cr-pulse--wide" : "cr-pulse"}>{body}</div>;
}

export function metaHref(state: MetaState, patch: Partial<MetaState>): string {
  const query = Object.entries(serializeMetaQuery(nextMetaState(state, patch))).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return query.length ? `/meta?${new URLSearchParams(query).toString()}` : "/meta";
}

export function MetaOverview({ state, onChange, byId, board, cardReport, decksObserved }: {
  state: MetaState;
  onChange: MetaChange;
  byId: CardIndex;
  board: DiscoveryPayload | undefined;
  cardReport: CardReport | undefined;
  decksObserved: number | undefined;
}) {
  const { copy, locale, pct, pts, count, modeName } = useMetaCopy();
  const deckReport = useConvexOneShot(deckReportQuery, { mode: state.mode, windowDays: state.windowDays }, { staleTime: 15 * 60_000 });
  const pulse = selectMetaPulse({
    decks: board?.decks ?? [],
    tiers: cardReport?.tiers ?? [],
    risers: cardReport?.risers ?? [],
    archetypes: deckReport?.archetypes ?? [],
  });
  const nameCard = (id: number) => cardFor(id, byId).name;
  const summaryReady = board && cardReport && deckReport && decksObserved !== undefined;
  const summary = summaryReady
    ? buildMetaSummary({
        modeName: modeName(state.mode),
        windowDays: state.windowDays,
        decksObserved,
        leadArchetype: pulse.leadArchetype && { name: archetypeName(pulse.leadArchetype.coreCardIds, byId), usageRate: pulse.leadArchetype.usageRate, winRate: pulse.leadArchetype.winRate },
        mostPlayed: pulse.mostPlayed,
        bestRated: pulse.bestRated,
        strongestCard: pulse.strongestCard && { name: nameCard(pulse.strongestCard.cardId), winRate: pulse.strongestCard.winRate, uses: pulse.strongestCard.uses },
        riser: pulse.risingCard && { name: nameCard(pulse.risingCard.cardId), usageDelta: pulse.risingCard.usageDelta },
        decliner: cardReport.decliners[0] ? { name: nameCard(cardReport.decliners[0].cardId), usageDelta: cardReport.decliners[0].usageDelta } : null,
        hottestArchetype: pulse.hottestArchetype && { name: archetypeName(pulse.hottestArchetype.coreCardIds, byId), usageDelta: pulse.hottestArchetype.usageDelta },
      }, locale)
    : null;
  const truncated = cardReport?.truncated || deckReport?.truncated;

  return (
    <div className="cr-meta-stack">
      <section aria-labelledby="meta-pulse-title">
        <h2 id="meta-pulse-title" className="sc-visually-hidden">{copy.pulseTitle}</h2>
        <div className="cr-pulse-grid">
          <PulseTile
            label={copy.pulseMostPlayed}
            wide
            loading={!board}
            art={pulse.mostPlayed ? <DeckStrip cards={cardsFor(pulse.mostPlayed.cardIds, byId)} evolutionIds={pulse.mostPlayed.evolutionIds} size="sm" label={copy.pulseMostPlayed} linkCards={false} /> : undefined}
            headline={pulse.mostPlayed ? copy.ofGames(pct(pulse.mostPlayed.usageRate, 2)) : undefined}
            sub={pulse.mostPlayed ? copy.winsOver(pct(pulse.mostPlayed.winRate), count(pulse.mostPlayed.uses)) : undefined}
            onSelect={() => onChange({ view: "decks", sort: "popularity" }, { toContent: true })}
          />
          <PulseTile
            label={copy.pulseBestRated}
            wide
            loading={!board}
            art={pulse.bestRated ? <DeckStrip cards={cardsFor(pulse.bestRated.cardIds, byId)} evolutionIds={pulse.bestRated.evolutionIds} size="sm" label={copy.pulseBestRated} linkCards={false} /> : undefined}
            headline={pulse.bestRated ? copy.ratingValue(String(Math.round(pulse.bestRated.rating * 100))) : undefined}
            sub={pulse.bestRated ? copy.winsOver(pct(pulse.bestRated.winRate), count(pulse.bestRated.uses)) : undefined}
            onSelect={() => onChange({ view: "decks", sort: "rating" }, { toContent: true })}
          />
          <PulseTile
            label={copy.pulseStrongest}
            loading={!cardReport}
            art={pulse.strongestCard ? <CardImage card={cardFor(pulse.strongestCard.cardId, byId)} className="cr-pulse__card" /> : undefined}
            headline={pulse.strongestCard ? nameCard(pulse.strongestCard.cardId) : undefined}
            sub={pulse.strongestCard ? copy.tierWins(pulse.strongestCard.tier, pct(pulse.strongestCard.winRate)) : undefined}
            onSelect={() => onChange({ view: "cards" }, { toContent: true })}
          />
          <PulseTile
            label={copy.pulseRising}
            loading={!cardReport}
            art={pulse.risingCard ? <CardImage card={cardFor(pulse.risingCard.cardId, byId)} className="cr-pulse__card" /> : undefined}
            headline={pulse.risingCard ? nameCard(pulse.risingCard.cardId) : undefined}
            sub={pulse.risingCard ? copy.usagePoints(pts(pulse.risingCard.usageDelta)) : undefined}
            onSelect={() => onChange({ view: "cards" }, { toContent: true })}
          />
          <PulseTile
            label={copy.pulseHottest}
            loading={!deckReport}
            art={pulse.hottestArchetype ? <CorePair ids={pulse.hottestArchetype.coreCardIds} byId={byId} /> : undefined}
            headline={pulse.hottestArchetype ? archetypeName(pulse.hottestArchetype.coreCardIds, byId) : undefined}
            sub={pulse.hottestArchetype ? copy.vsPrevious(pts(pulse.hottestArchetype.usageDelta), state.windowDays) : undefined}
            onSelect={pulse.hottestArchetype ? () => onChange({ view: "archetypes", archetype: pulse.hottestArchetype?.id }, { toContent: true }) : undefined}
          />
        </div>
      </section>

      <Card aria-labelledby="meta-summary-title">
        <CardHeader title={<span id="meta-summary-title">{copy.summaryTitle(modeName(state.mode), state.windowDays)}</span>} />
        <CardBody className="sc-stack">
          {summary ? <div className="cr-prose">{summary.map((sentence) => <p key={sentence}>{sentence}</p>)}</div> : <BlockSkeleton count={3} height={16} />}
          <DataNote warning={truncated ? copy.truncated : undefined}>
            <p>{copy.sourceNote}</p>
            {board ? <p>{copy.deckNote(board.totalRanked)}</p> : null}
          </DataNote>
        </CardBody>
      </Card>

      <section aria-labelledby="meta-top-decks" className="sc-stack">
        <SectionHeader
          id="meta-top-decks"
          title={copy.topDecksTitle}
          action={<Button size="sm" variant="ghost" onClick={() => onChange({ view: "decks", sort: "rating" }, { toContent: true })}>{copy.seeAllDecks} ›</Button>}
        />
        <DeckTable decks={board?.decks.slice(0, 6) ?? []} byId={byId} caption={copy.topDecksTitle} loading={!board} showMatchups={false} />
        <p className="sc-caption">{copy.topDecksNote}</p>
      </section>

      <div className="cr-two-up">
        <Card aria-labelledby="meta-tier-strip">
          <CardHeader
            title={<span id="meta-tier-strip">{copy.tierStripTitle}</span>}
            action={<Button size="sm" variant="ghost" onClick={() => onChange({ view: "cards" }, { toContent: true })}>{copy.fullTierList} ›</Button>}
          />
          <CardBody className="sc-stack">
            {!cardReport ? <BlockSkeleton count={2} height={48} /> : cardReport.tiers.length ? (
              <CardTiers tiers={cardReport.tiers} byId={byId} only={["S", "A"]} limitPerTier={6} label={copy.tierStripTitle} />
            ) : <EmptyState compact title={copy.emptyCards} detail={copy.emptyHint} />}
            {cardReport ? <DataNote><p>{copy.tierNote(count(cardReport.minTierUses))}</p></DataNote> : null}
          </CardBody>
        </Card>

        <Card aria-labelledby="meta-movers">
          <CardHeader title={<span id="meta-movers">{copy.moversTitle}</span>} />
          <CardBody className="sc-stack">
            {!cardReport ? <BlockSkeleton count={2} height={96} /> : <MoverLists risers={cardReport.risers} decliners={cardReport.decliners} byId={byId} limit={3} />}
            {cardReport ? <DataNote><p>{copy.moverNote(count(cardReport.minMoverUses), state.windowDays)}</p></DataNote> : null}
          </CardBody>
        </Card>
      </div>

      <section aria-labelledby="meta-top-archetypes" className="sc-stack">
        <SectionHeader
          id="meta-top-archetypes"
          title={copy.archetypesTitle}
          action={<Button size="sm" variant="ghost" onClick={() => onChange({ view: "archetypes" }, { toContent: true })}>{copy.allArchetypes} ›</Button>}
        />
        <ArchetypeTable archetypes={deckReport?.archetypes.slice(0, 4) ?? []} loading={!deckReport} byId={byId} state={state} caption={copy.archetypesTitle} showTrend={false} />
      </section>
    </div>
  );
}

export function CorePair({ ids, byId }: { ids: readonly number[]; byId: CardIndex }) {
  return (
    <span className="cr-core-pair" aria-hidden="true">
      {ids.map((id) => <CardImage key={id} card={cardFor(id, byId)} />)}
    </span>
  );
}

/** Archetypes as a ranking table: core pair, usage and win rate with rate bars, change, optional trend sparkline. */
export function ArchetypeTable({ archetypes, loading, byId, state, caption, showTrend = true }: {
  archetypes: readonly Archetype[];
  loading: boolean;
  byId: CardIndex;
  state: MetaState;
  caption: string;
  showTrend?: boolean;
}) {
  const { copy, pct, pts } = useMetaCopy();
  const usageMax = Math.max(0.0001, ...archetypes.map((item) => item.usageRate));
  const columns: DataTableColumn<Archetype>[] = [
    { key: "rank", header: "#", role: "rank", cell: (_item, index) => <span className="sc-num">{index + 1}</span> },
    {
      key: "name",
      header: copy.views.archetypes,
      role: "entity",
      cell: (item) => (
        <span className="cr-entity-pair">
          <CorePair ids={item.coreCardIds} byId={byId} />
          <SiteUiLink href={metaHref(state, { view: "archetypes", archetype: item.id })} className="sc-link-quiet">{archetypeName(item.coreCardIds, byId)}</SiteUiLink>
        </span>
      ),
    },
    { key: "usage", header: copy.usage, role: "metric", width: "112px", cell: (item) => <RateBar kind="usage" value={item.usageRate} max={usageMax}>{pct(item.usageRate)}</RateBar> },
    { key: "win", header: copy.winRate, role: "metric", primary: true, width: "112px", cell: (item) => <RateBar value={item.winRate}>{pct(item.winRate)}</RateBar> },
    {
      key: "change",
      header: copy.changeShort,
      detailLabel: copy.changeLabel(state.windowDays),
      role: "metric",
      width: "120px",
      cell: (item) => <span className={`cr-delta cr-delta--${item.usageDelta >= 0 ? "up" : "down"}`}>{copy.pointsValue(pts(item.usageDelta))}</span>,
    },
  ];
  if (showTrend) {
    columns.push({
      key: "trend",
      header: copy.trendUsage,
      role: "text",
      width: "96px",
      align: "end",
      cell: (item) => <Sparkline values={item.points.map((point) => point.usageRate ?? 0)} label={`${archetypeName(item.coreCardIds, byId)}: ${copy.trendUsage}`} width={72} height={20} />,
    });
  }
  if (!loading && !archetypes.length) return <EmptyState title={copy.archetypesEmpty} detail={copy.emptyHint} />;
  return (
    <DataTable
      columns={columns}
      rows={archetypes}
      getRowKey={(item) => item.id}
      caption={caption}
      loading={loading}
      loadingRows={4}
      stickyHeader={false}
      empty={<EmptyState compact title={copy.archetypesEmpty} detail={copy.emptyHint} />}
    />
  );
}
