import { useEffect, useMemo, useState } from "react";
import { Button, Card, CardBody, CardHeader, EmptyState, FilterBar, PageHeader, ProfilePage, RateBar, Select, StatCard, StatGrid, SiteUiLink } from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { cardSlug } from "@/lib/clash/cards";
import type { Player } from "@/lib/clash/domain";
import { usePlayerAcquisition } from "@/lib/clash/profileAcquisition";
import { buildUpgradePlans, MAX_CARD_LEVEL, type CardUpgradePlan, type UpgradeRarity } from "@/lib/clash/upgradeCosts";
import { isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { player as mockPlayer } from "@/lib/mock-data";
import { useRouter } from "@/lib/router";
import { usePlayerHeader } from "./profileHeader";

const RARITIES: readonly UpgradeRarity[] = ["Common", "Rare", "Epic", "Legendary", "Champion"];
const SORTS = [
  { key: "Closest", label: "Closest to upgrade" },
  { key: "Level", label: "Level" },
  { key: "Rarity", label: "Rarity" },
  { key: "Name", label: "Name A–Z" },
] as const;
type Sort = (typeof SORTS)[number]["key"];
type RarityFilter = "All" | UpgradeRarity;
const READY_PREVIEW = 16;

export default function UpgradesPage() {
  const router = useRouter();
  const tag = typeof router.query.tag === "string" ? router.query.tag : "";
  if (tag.toUpperCase() === "CCDEMO") return <UpgradePlanner player={mockPlayer} />;
  if (!isConvexConfigured) return <PageSetup feature="player upgrades" />;
  return <LiveUpgrades tag={tag} />;
}

function LiveUpgrades({ tag }: { tag: string }) {
  const query = usePlayerAcquisition(tag);
  if (query.isLoading) return <PageLoading label="player upgrades" />;
  if (query.errorMessage) return <PageError message={query.errorMessage} />;
  if (!query.data) return <PageError message="No player data was returned." />;
  return <UpgradePlanner player={query.data} />;
}

/** How much of the next level's copies the player already holds, 0–1. */
function copiesShare(plan: CardUpgradePlan) {
  if (!plan.next || plan.next.cards <= 0) return 0;
  return Math.min(1, plan.count / plan.next.cards);
}

function UpgradePlanner({ player }: { player: Player }) {
  const personalization = usePersonalization();
  const header = usePlayerHeader(player, "upgrades");
  const [rarity, setRarity] = useState<RarityFilter>("All");
  const [sort, setSort] = useState<Sort>("Closest");
  const [hideMaxed, setHideMaxed] = useState(true);
  const [showAllReady, setShowAllReady] = useState(false);
  const plans = useMemo(() => buildUpgradePlans(player.cards), [player.cards]);

  useDocumentHead({
    title: `${player.name} upgrades | StatsConnect · Clash Royale statistics`,
    description: `Plan ${player.name}'s Clash Royale card upgrades and track the path to a maxed collection.`,
  });

  useEffect(() => {
    if (player.tag) void personalization.remember({ kind: "players", tag: player.tag, name: player.name, clan: player.clan }).catch(() => undefined);
  }, [player.tag, player.name, player.clan]);

  const known = plans.filter((plan) => plan.level !== undefined);
  const maxed = known.filter((plan) => plan.level === MAX_CARD_LEVEL);
  const ready = useMemo(() => plans.filter((plan) => plan.ready).sort((a, b) => (a.next?.gold ?? 0) - (b.next?.gold ?? 0) || a.card.name.localeCompare(b.card.name)), [plans]);
  const nextUp = useMemo(
    () => plans
      .filter((plan) => !plan.ready && plan.next && plan.level !== undefined && plan.level < MAX_CARD_LEVEL)
      .sort((a, b) => copiesShare(b) - copiesShare(a) || a.card.name.localeCompare(b.card.name))
      .slice(0, 8),
    [plans],
  );
  const totals = useMemo(() => plans.reduce((total, plan) => ({ cards: total.cards + plan.cardsStillNeeded, gold: total.gold + plan.goldStillNeeded }), { cards: 0, gold: 0 }), [plans]);
  const readyGold = ready.reduce((total, plan) => total + (plan.next?.gold ?? 0), 0);
  const collection = useMemo(() => {
    const filtered = plans.filter((plan) => (rarity === "All" || plan.rarity === rarity) && (!hideMaxed || plan.level !== MAX_CARD_LEVEL));
    return [...filtered].sort((a, b) => {
      if (sort === "Closest") return Number(b.ready) - Number(a.ready) || copiesShare(b) - copiesShare(a) || a.card.name.localeCompare(b.card.name);
      if (sort === "Level") return (b.level ?? -1) - (a.level ?? -1) || a.card.name.localeCompare(b.card.name);
      if (sort === "Rarity") return RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity) || a.card.name.localeCompare(b.card.name);
      return a.card.name.localeCompare(b.card.name);
    });
  }, [plans, rarity, sort, hideMaxed]);
  const profileTag = player.tag.replace(/^#/, "");

  return (
    <ProfilePage header={{ ...header, headingLevel: "none" }}>
      <PageHeader
        title="Upgrade planner"
        description={<>What <SiteUiLink href={`/players/${profileTag}`} className="sc-link">{player.name}</SiteUiLink> can upgrade today, what&rsquo;s close, and the road to a maxed collection.</>}
      />
      {!plans.length ? (
        <EmptyState title="No card collection available" detail="The API did not return card levels for this player, so there is nothing to plan yet." />
      ) : (
        <>
          <section className="sc-stack" aria-label="Road to max">
            <StatGrid columns={4}>
              <StatCard label={`At level ${MAX_CARD_LEVEL}`} value={`${maxed.length} / ${known.length}`} />
              <StatCard label="Gold to max everything" value={totals.gold.toLocaleString()} />
              <StatCard label="Card copies still needed" value={totals.cards.toLocaleString()} />
              <StatCard label="Ready to upgrade now" value={String(ready.length)} hint={ready.length ? `${readyGold.toLocaleString()} gold for all` : "keep collecting"} />
            </StatGrid>
            <ul className="cr-rarity-bars">
              {RARITIES.map((item) => {
                const group = known.filter((plan) => plan.rarity === item);
                if (!group.length) return null;
                const done = group.filter((plan) => plan.level === MAX_CARD_LEVEL).length;
                return (
                  <li key={item}>
                    <span className="cr-label">{item}</span>
                    <RateBar kind="usage" value={done / group.length}>{done}/{group.length}</RateBar>
                  </li>
                );
              })}
            </ul>
          </section>

          {ready.length ? (
            <Card aria-labelledby="upgrades-ready">
              <CardHeader title={<span id="upgrades-ready">Ready to upgrade</span>} action={<span className="sc-caption sc-num">Cheapest first · {readyGold.toLocaleString()} gold total</span>} />
              <CardBody className="sc-stack">
                <ul className="cr-upgrades">{(showAllReady ? ready : ready.slice(0, READY_PREVIEW)).map((plan) => <UpgradeTile key={plan.card.id ?? plan.card.name} plan={plan} />)}</ul>
                {ready.length > READY_PREVIEW ? (
                  <Button size="sm" variant="ghost" className="cr-center" onClick={() => setShowAllReady((value) => !value)}>{showAllReady ? "Show fewer" : `Show all ${ready.length}`}</Button>
                ) : null}
              </CardBody>
            </Card>
          ) : null}

          {nextUp.length ? (
            <Card aria-labelledby="upgrades-next">
              <CardHeader title={<span id="upgrades-next">Almost there</span>} action={<span className="sc-caption">Closest to their next level</span>} />
              <CardBody><ul className="cr-upgrades">{nextUp.map((plan) => <UpgradeTile key={plan.card.id ?? plan.card.name} plan={plan} />)}</ul></CardBody>
            </Card>
          ) : null}

          {!ready.length && !nextUp.length && known.length === maxed.length ? (
            <EmptyState title="Every card is maxed" detail={`${player.name} has every card at level ${MAX_CARD_LEVEL}. Nothing left to upgrade.`} />
          ) : null}

          <Card aria-labelledby="upgrades-collection">
            <CardHeader title={<span id="upgrades-collection">Collection</span>} action={<span className="sc-caption sc-num">{collection.length} of {plans.length} cards</span>} />
            <CardBody className="sc-stack">
              <FilterBar
                label="Collection filters"
                filters={(
                  <>
                    <Select<RarityFilter> size="sm" label="Rarity" value={rarity} onValueChange={setRarity} options={[{ value: "All", label: "All" }, ...RARITIES.map((item) => ({ value: item, label: item }))]} />
                    <Select<Sort> size="sm" label="Sort" value={sort} onValueChange={setSort} options={SORTS.map((item) => ({ value: item.key, label: item.label }))} />
                    <label className="cr-check">
                      <input type="checkbox" checked={hideMaxed} onChange={(event) => setHideMaxed(event.currentTarget.checked)} />
                      Hide maxed ({maxed.length})
                    </label>
                  </>
                )}
              />
              {collection.length ? (
                <ul className="cr-upgrades cr-upgrades--compact">{collection.map((plan) => <UpgradeTile key={plan.card.id ?? plan.card.name} plan={plan} compact />)}</ul>
              ) : (
                <p className="sc-muted">{hideMaxed && maxed.length ? "Every card here is maxed. Turn off “Hide maxed” to see them." : "No cards match this rarity."}</p>
              )}
              {known.length !== plans.length ? (
                <p className="sc-caption">{plans.length - known.length} card{plans.length - known.length === 1 ? " has" : "s have"} no level data and {plans.length - known.length === 1 ? "is" : "are"} left out of the totals.</p>
              ) : null}
            </CardBody>
          </Card>
        </>
      )}
    </ProfilePage>
  );
}

function UpgradeTile({ plan, compact = false }: { plan: CardUpgradePlan; compact?: boolean }) {
  const { card, next } = plan;
  const isMaxed = plan.level === MAX_CARD_LEVEL;
  const share = copiesShare(plan);
  const state = plan.ready ? "ready" : isMaxed ? "maxed" : "progress";
  return (
    <li>
      <SiteUiLink href={`/cards/${cardSlug(card.name)}`} className={`cr-upgrade cr-upgrade--${state}`}>
        <CardImage card={card} />
        {compact ? null : <strong className="cr-upgrade__name">{card.name}</strong>}
        {plan.level === undefined ? (
          <span className="sc-caption">No level data</span>
        ) : isMaxed ? (
          <span className="sc-caption">Max</span>
        ) : next ? (
          <>
            <span aria-label={`${plan.count} of ${next.cards} copies`}><RateBar kind={plan.ready ? "win" : "usage"} value={plan.ready ? 1 : share}>{plan.count.toLocaleString()}/{next.cards.toLocaleString()}</RateBar></span>
            {compact ? null : <span className="sc-caption sc-num">{plan.ready && next.gold > 0 ? `${next.gold.toLocaleString()} gold` : `Level ${plan.level} → ${next.toLevel}`}</span>}
          </>
        ) : null}
      </SiteUiLink>
    </li>
  );
}
