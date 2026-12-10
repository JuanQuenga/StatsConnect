import { Suspense, lazy } from "react";
import { Card as Panel, CardBody, CardHeader, EmptyState, Entity, RateBar, StatCard, StatGrid } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { cardDetailQuery, type RelatedCardStat } from "@/lib/analytics";
import { modeLabel, type MetaMode } from "@/lib/clash/battles";
import type { Card } from "@/lib/clash/domain";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { BlockSkeleton, cardFor, cardHref, DeckTable } from "@/features/meta/shared";

const TrendChart = lazy(() => import("./TrendChart").then((module) => ({ default: module.TrendChart })));

function pct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function RelatedStats({ id, title, note, countLabel, rows, byId, empty }: {
  id: string;
  title: string;
  note: string;
  countLabel: string;
  rows: RelatedCardStat[];
  byId: Map<number, Card>;
  empty: string;
}) {
  return (
    <section className="sc-stack" aria-labelledby={id}>
      <div>
        <h3 id={id} className="cr-label">{title}</h3>
        <p className="sc-caption">{note}</p>
      </div>
      {rows.length ? (
        <ul className="cr-list">
          {rows.map((row) => {
            const card = cardFor(row.cardId, byId);
            return (
              <li key={row.cardId}>
                <Entity name={card.name} href={cardHref(row.cardId, byId)} icon={<CardImage card={card} className="cr-fit" />} sub={`${row.uses.toLocaleString()} ${countLabel}`} />
                <RateBar value={row.winRate} className="cr-related-rate">{pct(row.winRate)}</RateBar>
              </li>
            );
          })}
        </ul>
      ) : <p className="sc-muted">{empty}</p>}
    </section>
  );
}

/** Daily trend, top decks, pairings/counters and Evolution split for one card (7-day window). */
export function CardAnalytics({ card, mode, byId }: { card: Card; mode: MetaMode; byId: Map<number, Card> }) {
  const report = useConvexOneShot(cardDetailQuery, typeof card.id === "number" ? { cardId: card.id, mode, windowDays: 7 } : "skip", { staleTime: 15 * 60_000 });

  if (typeof card.id !== "number") return null;
  if (report === undefined) {
    return (
      <Panel aria-labelledby="card-analytics-loading-heading">
        <CardHeader title={<span id="card-analytics-loading-heading">Deeper analytics</span>} />
        <CardBody className="sc-stack">
          <p className="sc-muted" role="status">Loading daily trends, decks, pairings, and counters…</p>
          <BlockSkeleton count={2} height={120} />
        </CardBody>
      </Panel>
    );
  }

  return (
    <>
      <Panel aria-labelledby="card-trend-heading">
        <CardHeader title={<span id="card-trend-heading">Seven-day trend</span>} action={<span className="sc-caption">{modeLabel(mode)} · last 7 days</span>} />
        <CardBody className="sc-stack">
          {report.trend.some((point) => point.uses > 0) ? (
            <Suspense fallback={<BlockSkeleton count={1} height={200} />}>
              <div className="cr-two-up">
                <section className="sc-stack" aria-labelledby="card-trend-usage"><h3 id="card-trend-usage" className="cr-label">Daily usage</h3><TrendChart points={report.trend} metric="usageRate" label={card.name} /></section>
                <section className="sc-stack" aria-labelledby="card-trend-win"><h3 id="card-trend-win" className="cr-label">Daily win rate</h3><TrendChart points={report.trend} metric="winRate" label={card.name} /></section>
              </div>
            </Suspense>
          ) : <EmptyState compact title={`${card.name} was not observed in this mode during the last seven daily aggregates.`} />}
          <p className="sc-caption">Missing days mean no observations. Usage is the share of observed decks containing this card.</p>
        </CardBody>
      </Panel>

      <Panel aria-labelledby="card-decks-heading">
        <CardHeader title={<span id="card-decks-heading">Top decks containing {card.name}</span>} action={<span className="sc-caption">{modeLabel(mode)} · ranked by observed usage</span>} />
        <CardBody className="sc-stack">
          <DeckTable
            decks={report.topDecks}
            byId={byId}
            caption={`Top decks containing ${card.name}`}
            empty={<EmptyState compact title={`No deck containing ${card.name} reached the ranked-deck sample floor in ${modeLabel(mode)}.`} />}
          />
          <p className="sc-caption">Ranked by observed usage.</p>
        </CardBody>
      </Panel>

      <Panel aria-labelledby="card-pairings-heading">
        <CardHeader title={<span id="card-pairings-heading">Pairings and counters</span>}>
          <p className="sc-caption">Partners share decks with {card.name}. Counters have the best results against those decks.</p>
        </CardHeader>
        <CardBody>
          <div className="cr-two-up">
            <RelatedStats
              id="card-partners-heading"
              title="Frequent partners"
              note={`Most common cards in ${card.name} decks.`}
              countLabel="shared games"
              rows={report.pairings}
              byId={byId}
              empty={`No partner clears the ${report.minPairUses}-game floor.`}
            />
            <RelatedStats
              id="card-counters-heading"
              title="Counters"
              note={`Highest opposing win rates against ${card.name} decks.`}
              countLabel="matchups"
              rows={report.counters}
              byId={byId}
              empty={`No opponent card clears the ${report.minCounterUses}-matchup floor in mode-aware data yet.`}
            />
          </div>
        </CardBody>
      </Panel>

      {card.evolutionImage || report.evolution ? (
        <Panel aria-labelledby="card-evolution-heading">
          <CardHeader title={<span id="card-evolution-heading">Evolution performance</span>}>
            <p className="sc-caption">Battle-log results split by whether the Evolution slot was active.</p>
          </CardHeader>
          <CardBody className="sc-stack">
            {report.evolution ? (
              <StatGrid columns={3}>
                <StatCard label="Evolved games" value={report.evolution.uses.toLocaleString()} hint="Evolution slot recorded" />
                <StatCard label="Evolved win rate" value={pct(report.evolution.winRate)} hint={`${report.evolution.wins.toLocaleString()} wins`} />
                <StatCard label="Base win rate" value={report.evolution.baseWinRate === null ? "Not available" : pct(report.evolution.baseWinRate)} hint={`${report.evolution.baseUses.toLocaleString()} non-Evolution games`} />
              </StatGrid>
            ) : <EmptyState compact title={`The catalog confirms this Evolution exists, but no battle in this sample recorded ${card.name} in an Evolution slot. No performance number is shown.`} />}
            <p className="sc-caption">Evolution status comes from the battle log&apos;s Evolution slot, not from artwork or an inferred deck name.</p>
          </CardBody>
        </Panel>
      ) : null}

      {report.truncated ? <p className="sc-caption">Pairings and counters use a capped daily sample.</p> : null}
    </>
  );
}
