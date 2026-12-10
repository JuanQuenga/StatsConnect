import { useMemo, useState } from "react";
import { ArrowLeft, BarChart3, Hammer, TrendingUp, Trophy } from "lucide-react";
import {
  Badge,
  Button,
  Card as Panel,
  CardBody,
  CardHeader,
  EmptyState,
  Entity,
  Page,
  PageHeader,
  Select,
  SiteUiLink,
  StatCard,
  StatGrid,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { rankLabel, selectCardMetaScope } from "@/lib/cardMetaSelectors";
import { highestAvailableCardArt } from "@/lib/clash/assets";
import { META_MODES, modeLabel, type MetaMode } from "@/lib/clash/battles";
import { cardSlug, findCardBySlug, relatedCards } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { useRouter } from "@/lib/router";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { DEFAULT_META_MODE, useCardMeta } from "@/lib/useCardMeta";
import { CardAnalytics } from "./CardAnalytics";
import { ElixirLabel, RarityLabel } from "./cardBits";

type CardVariantOption = { label: "Base" | "Evolution" | "Hero"; card: Card };

const backToCards = <Button size="sm" href="/cards" icon={<ArrowLeft />}>All cards</Button>;

/** A card report: header, battle usage, deeper analytics and similar cards. */
export default function CardPage() {
  const router = useRouter();
  const slug = typeof router.query.slug === "string" ? router.query.slug : "";
  if (!router.isReady) return <PageLoading label="card" />;
  if (!isConvexConfigured) return <PageSetup feature="card pages" />;
  return <CardDetail slug={slug} />;
}

function CardDetail({ slug }: { slug: string }) {
  const library = useCardLibrary();
  const all = useMemo(() => [...library.cards, ...library.towerTroops], [library.cards, library.towerTroops]);
  const card = useMemo(() => findCardBySlug(all, slug), [all, slug]);
  const related = useMemo(() => (card ? relatedCards(library.cards, card) : []), [library.cards, card]);
  const [mode, setMode] = useState<MetaMode>(DEFAULT_META_MODE);
  const meta = useCardMeta(mode);
  const { locale } = useI18n();

  if (library.isLoading) return <PageLoading label="card" />;
  if (library.error) return <PageError message={errorMessage(library.error)} action={backToCards} />;
  if (!card) return <PageError message={`No card called “${slug}” exists in the live catalog.`} action={backToCards} />;

  const isTowerTroop = library.towerTroops.some((item) => item.id === card.id);
  return (
    <Page className="cr-card-page">
      <CardHead card={card} />
      <CardHero card={card} />
      <CardStats card={card} mode={mode} onModeChange={setMode} meta={meta} isTowerTroop={isTowerTroop} />
      {!isTowerTroop ? <CardAnalytics card={card} mode={mode} byId={library.byId} /> : null}
      <Panel aria-labelledby="similar-cards-heading">
        <CardHeader title={<span id="similar-cards-heading">Similar cards</span>} action={<span className="sc-caption">Same rarity, within one elixir.</span>} />
        <CardBody>
          {related.length ? (
            <ul className="cr-related-grid">
              {related.map((item) => (
                <li key={item.id ?? item.name}>
                  <Entity
                    name={item.name}
                    href={`/cards/${cardSlug(item.name)}`}
                    icon={<CardImage card={item} portrait="highest" className="cr-fit" />}
                    sub={`${item.rarity} · ${item.elixir || "?"} elixir`}
                  />
                </li>
              ))}
            </ul>
          ) : <p className="sc-muted">{locale === "es" ? `Ninguna otra carta ${card.rarity} está a un elixir de ${card.name}.` : `No other ${card.rarity} card sits within one elixir of ${card.name}.`}</p>}
        </CardBody>
      </Panel>
    </Page>
  );
}

function CardHead({ card }: { card: Card }) {
  useDocumentHead({
    title: `${card.name} | StatsConnect · Clash Royale statistics`,
    description: `${card.name} — ${card.rarity} card costing ${card.elixir} elixir.`,
  });
  return null;
}

/** Art, name, rarity / elixir / variant badges and the deck-builder action. */
function CardHero({ card }: { card: Card }) {
  return (
    <header className="cr-card-hero">
      <SiteUiLink href="/cards" className="sc-link cr-back cr-card-hero__back"><ArrowLeft aria-hidden="true" />All cards</SiteUiLink>
      <div className="cr-card-hero__body">
        <div className="cr-card-hero__art">
          <CardImage card={card} portrait="highest" priority className="cr-fit" />
        </div>
        <div className="cr-card-hero__text">
          <PageHeader
            eyebrow={<RarityLabel rarity={card.rarity} suffix="card" />}
            title={card.name}
            description={(
              <span className="cr-chips">
                <Badge><ElixirLabel elixir={card.elixir} /></Badge>
                {card.evolutionImage ? <Badge tone="accent">Evolution available</Badge> : null}
                {card.heroImage ? <Badge tone="accent">Hero available</Badge> : null}
              </span>
            )}
            meta={<Button variant="primary" href={`/decks?include=${cardSlug(card.name)}`} icon={<Hammer />}>Build a deck with {card.name}</Button>}
          />
          <CardVariants card={card} />
        </div>
      </div>
    </header>
  );
}

/**
 * Portraits below the featured highest-tier art make the base and lower-tier
 * appearances available without duplicating the featured portrait.
 */
function CardVariants({ card }: { card: Card }) {
  const { locale } = useI18n();
  const featured = highestAvailableCardArt(card);
  const variants: CardVariantOption[] = [{ label: "Base", card: { ...card, variant: undefined } }];
  if (card.evolutionImage) variants.push({ label: "Evolution", card: { ...card, variant: "Evolution" } });
  if (card.heroImage) variants.push({ label: "Hero", card: { ...card, variant: "Hero" } });
  const visibleVariants = variants.filter(
    (variant) => (variant.label === "Base" ? card.image : variant.label === "Evolution" ? card.evolutionImage : card.heroImage) !== featured,
  );
  if (!visibleVariants.length) return null;
  return (
    <ul className="cr-card-variants" aria-label={locale === "es" ? "Otras apariencias" : "Other appearances"}>
      {visibleVariants.map((variant) => (
        <li key={variant.label}>
          <figure>
            <CardImage card={variant.card} className="cr-fit" />
            <figcaption className="sc-caption">{variant.label}</figcaption>
          </figure>
        </li>
      ))}
    </ul>
  );
}

/**
 * Usage and win rate for one card, from the battle-log aggregates.
 *
 * A card missing from the rankings is reported as "not seen", never as 0% —
 * the crawler covering a slice of the ladder is a sampling limit, not evidence
 * that nobody plays the card.
 */
function CardStats({ card, mode, onModeChange, meta, isTowerTroop }: {
  card: Card;
  mode: MetaMode;
  onModeChange: (mode: MetaMode) => void;
  meta: ReturnType<typeof useCardMeta>;
  isTowerTroop: boolean;
}) {
  const scope = selectCardMetaScope({
    cardId: typeof card.id === "number" ? card.id : undefined,
    isTowerTroop,
    regular: { byId: meta.byId, decksObserved: meta.decksObserved, ranked: meta.ranked, loading: meta.loading },
    tower: { byId: meta.towerById, decksObserved: meta.towerDecksObserved, loading: meta.towerLoading },
  });
  const stat = scope.record;

  return (
    <Panel aria-labelledby="card-battle-stats-heading">
      <CardHeader
        title={<span id="card-battle-stats-heading">{isTowerTroop ? "Tower Troop usage in real battles" : "Usage in real battles"}</span>}
        action={<Select<MetaMode> size="sm" label="Battle mode" value={mode} onValueChange={onModeChange} options={META_MODES.map((item) => ({ value: item, label: modeLabel(item) }))} />}
      />
      <CardBody className="sc-stack">
        {stat ? (
          <StatGrid columns={3}>
            <StatCard icon={<BarChart3 />} label="Usage" value={`${(stat.usageRate * 100).toFixed(1)}%`} hint="of decks observed" />
            <StatCard icon={<TrendingUp />} label="Win rate" value={`${(stat.winRate * 100).toFixed(1)}%`} hint={`${stat.uses.toLocaleString()} ${scope.countLabel}`} />
            <StatCard icon={<Trophy />} label="Rank" value={rankLabel(stat.rank)} hint={stat.rank === null ? "Rank unavailable" : `of ${scope.ranked} ${isTowerTroop ? "Tower Troops" : "cards"} seen`} />
          </StatGrid>
        ) : (
          <EmptyState
            compact
            title={scope.loading ? "Loading statistics…" : `${card.name} has not appeared in the ${modeLabel(mode)} battles crawled over the last ${meta.windowDays} days.`}
          />
        )}
        <p className="sc-caption">
          <strong>{Math.round(scope.decksObserved).toLocaleString()} observed decks</strong> · {modeLabel(mode)} · {meta.windowDays}
          {" "}days. Battle-log sample; the official API does not publish card stats. <SiteUiLink href="/meta" className="sc-link">Full meta report</SiteUiLink>.
        </p>
      </CardBody>
    </Panel>
  );
}
