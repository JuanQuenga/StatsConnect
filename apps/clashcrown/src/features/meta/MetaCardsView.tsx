import { Suspense, lazy } from "react";
import { Button, Card, CardBody, CardHeader, DataTable, EmptyState, Entity, RateBar, rateScale } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import type { CardReport } from "@/lib/analytics";
import { topTowerTroopsQuery } from "@/lib/convex";
import type { MetaState } from "@/lib/metaReport";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { useMetaCopy } from "./metaCopy";
import { BlockSkeleton, CardTiers, cardFor, cardHref, DataNote, MoverLists, type CardIndex } from "./shared";

const MetaMap = lazy(() => import("./MetaMap").then((module) => ({ default: module.MetaMap })));

export function MetaCardsView({ state, byId, cardReport }: { state: MetaState; byId: CardIndex; cardReport: CardReport | undefined }) {
  const { copy, count, pct } = useMetaCopy();
  const towers = useConvexOneShot(topTowerTroopsQuery, { mode: state.mode, windowDays: state.windowDays, limit: 12 }, { staleTime: 15 * 60_000 });
  const towerUsageMax = rateScale(towers?.towerTroops.map((row) => row.usageRate) ?? []);

  return (
    <div className="cr-meta-stack">
      <Card aria-labelledby="meta-map-title">
        <CardHeader title={<span id="meta-map-title">{copy.mapTitle}</span>} action={<Button size="sm" variant="ghost" href="/cards">{copy.cardLibrary} ›</Button>} />
        <CardBody className="sc-stack">
          {!cardReport ? <BlockSkeleton count={1} height={360} /> : cardReport.tiers.length >= 4 ? (
            <Suspense fallback={<BlockSkeleton count={1} height={360} />}>
              <MetaMap tiers={cardReport.tiers} byId={byId} />
            </Suspense>
          ) : <EmptyState compact title={copy.emptyCards} detail={copy.emptyHint} />}
          {cardReport ? (
            <DataNote warning={cardReport.truncated ? copy.truncated : undefined}>
              <p>{copy.tierNote(count(cardReport.minTierUses))}</p>
            </DataNote>
          ) : null}
        </CardBody>
      </Card>

      <div className="cr-two-up">
        <Card aria-labelledby="meta-tier-list">
          <CardHeader title={<span id="meta-tier-list">{copy.tierListTitle}</span>} />
          <CardBody>
            {!cardReport ? <BlockSkeleton count={4} height={48} /> : cardReport.tiers.length ? (
              <CardTiers tiers={cardReport.tiers} byId={byId} label={copy.tierListTitle} />
            ) : <EmptyState compact title={copy.emptyCards} detail={copy.emptyHint} />}
          </CardBody>
        </Card>

        <div className="cr-meta-stack">
          <Card aria-labelledby="meta-card-movers">
            <CardHeader title={<span id="meta-card-movers">{copy.moversTitle}</span>} />
            <CardBody className="sc-stack">
              {!cardReport ? <BlockSkeleton count={2} height={120} /> : <MoverLists risers={cardReport.risers} decliners={cardReport.decliners} byId={byId} />}
              {cardReport ? <DataNote><p>{copy.moverNote(count(cardReport.minMoverUses), state.windowDays)}</p></DataNote> : null}
            </CardBody>
          </Card>

          <Card aria-labelledby="meta-towers">
            <CardHeader title={<span id="meta-towers">{copy.towerTitle}</span>} />
            {towers && !towers.towerTroops.length ? (
              <CardBody><p className="sc-muted">{copy.towerStarting}</p></CardBody>
            ) : (
              <CardBody>
              <DataTable
                rows={towers?.towerTroops ?? []}
                loading={!towers}
                loadingRows={3}
                stickyHeader={false}
                caption={copy.towerTitle}
                getRowKey={(row) => String(row.towerCardId)}
                columns={[
                  { key: "rank", header: "#", role: "rank", cell: (_row, index) => <span className="sc-num">{index + 1}</span> },
                  {
                    key: "card",
                    header: copy.towerTitle,
                    role: "entity",
                    cell: (row) => {
                      const card = cardFor(row.towerCardId, byId);
                      return <Entity name={card.name} href={cardHref(row.towerCardId, byId)} icon={<CardImage card={card} className="cr-fit" />} sub={copy.cardTooltipGames(count(row.uses))} />;
                    },
                  },
                  { key: "usage", header: copy.usage, role: "metric", width: "104px", cell: (row) => <RateBar kind="usage" value={row.usageRate} max={towerUsageMax}>{pct(row.usageRate)}</RateBar> },
                  { key: "win", header: copy.winRate, role: "metric", primary: true, width: "104px", cell: (row) => <RateBar value={row.winRate}>{pct(row.winRate)}</RateBar> },
                ]}
              />
              </CardBody>
            )}
            {towers && towers.towerTroops.length ? <CardBody><p className="sc-caption">{copy.towerNote(count(towers.decksObserved))}</p></CardBody> : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
