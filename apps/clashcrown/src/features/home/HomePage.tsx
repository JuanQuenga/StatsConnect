import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AdSenseUnit } from "@statsconnect/monetization";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  EntityChip,
  GameLanding,
  HeroNews,
  Notice,
  SectionHeader,
  Select,
  Skeleton,
  StatCard,
  StatGrid,
  SiteUiLink,
  type ExploreLink,
  type NewsArticle,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { ClashSearch } from "@/components/network/ClashSearch";
import { DeckStrip } from "@/components/network/DeckStrip";
import { PlayerTagGuide } from "@/components/network/PlayerTagGuide";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { averageElixir, copyDeckLink, UNKNOWN_CARD_IMAGE } from "@/lib/clash/assets";
import { modeLabel, type MetaMode } from "@/lib/clash/battles";
import { cardSlug } from "@/lib/clash/cards";
import type { Card as ClashCard } from "@/lib/clash/domain";
import { datedOfficialNews } from "@/lib/clash/news";
import type { ApiTournament } from "@/lib/clash/types";
import { errorMessage, globalTournamentsAction, isConvexConfigured, topCardsQuery, topDecksQuery } from "@/lib/convex";
import { useI18n } from "@/lib/i18n";
import { officialNewsAction } from "@/lib/news";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { SavedProfiles } from "./SavedProfiles";

/** Modes deep enough in the crawl to headline the home page. */
const HOME_MODES: MetaMode[] = ["pathOfLegends", "ladder", "clanWar"];
const HOME_WINDOW_DAYS = 7;

const EXPLORE: ExploreLink[] = [
  { href: "/cards", label: "Card library", description: "Every card with stats, levels, and win rates." },
  { href: "/decks", label: "Deck builder", description: "Build a deck or start from a proven one." },
  { href: "/leaderboards", label: "Leaderboards", description: "Top players and clans by region." },
  { href: "/meta", label: "Meta report", description: "The decks and cards winning right now." },
];

function unknownCard(id: number): ClashCard {
  return { id, name: "Unknown Card", elixir: 0, rarity: "Common", image: UNKNOWN_CARD_IMAGE };
}

export default function HomePage() {
  const personalization = usePersonalization();
  const hasSavedProfiles = personalization.profiles.length > 0;
  const recent = personalization.recents.slice(0, 4).map((item) => ({
    label: item.name,
    href: `/${item.kind}/${item.tag}`,
  }));

  return (
    <GameLanding
      hero={{
        title: "Clash Royale",
        tagline: "Live meta decks, card rankings, and every player's battle history — look up any tag.",
        search: <div className="cr-hero-search"><ClashSearch /><PlayerTagGuide /></div>,
        searchContexts: [
          { label: "Players", href: "/players" },
          { label: "Clans", href: "/clans/search" },
        ],
        recent,
        featured: isConvexConfigured ? <FeaturedMeta /> : null,
        news: <LatestNews />,
      }}
      explore={EXPLORE}
    >
      {hasSavedProfiles ? <SavedProfiles /> : null}
      {isConvexConfigured ? <MetaTopDeck /> : <UnavailableSection title="Top observed deck" />}
      <div className="cr-two-up">
        {isConvexConfigured ? <MetaPopularCards /> : <UnavailableSection title="Most played card" href="/cards" />}
        {isConvexConfigured ? <LiveTournaments /> : <UnavailableSection title="Live tournaments" href="/tournaments" />}
      </div>
      <AdSenseUnit
        clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
        slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
        serveAds={import.meta.env.PROD}
        className="cr-ad"
      />
      {hasSavedProfiles ? null : <SavedProfiles />}
    </GameLanding>
  );
}

/** Featured meta beside the news: the same Path of Legends aggregates the sections below read. */
function FeaturedMeta() {
  const library = useCardLibrary();
  const decks = useConvexOneShot(topDecksQuery, { mode: "pathOfLegends", windowDays: HOME_WINDOW_DAYS, limit: 10 }, { staleTime: 15 * 60_000 });
  const cards = useConvexOneShot(topCardsQuery, { mode: "pathOfLegends", windowDays: HOME_WINDOW_DAYS, limit: 5 }, { staleTime: 15 * 60_000 });
  const deck = decks?.decks[0];
  const topCard = cards?.cards[0];
  const card = topCard ? library.byId.get(topCard.cardId) : undefined;
  const loading = decks === undefined || cards === undefined;
  return (
    <section className="sc-stack" aria-label="Featured meta">
      <p className="cr-label">Path of Legends · last {HOME_WINDOW_DAYS} days</p>
      {loading ? (
        <StatGrid columns={3}>
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={72} />
        </StatGrid>
      ) : (
        <StatGrid columns={3}>
          <StatCard label="Top deck win rate" value={deck ? `${(deck.winRate * 100).toFixed(1)}%` : "—"} hint={deck ? `${deck.uses.toLocaleString()} games` : undefined} />
          <StatCard label="Top deck usage" value={deck ? `${(deck.usageRate * 100).toFixed(1)}%` : "—"} hint="of observed decks" />
          <StatCard label="Most played card" value={card?.name ?? "—"} hint={topCard ? `${(topCard.usageRate * 100).toFixed(1)}% of decks` : undefined} />
        </StatGrid>
      )}
      {deck ? (
        <DeckStrip
          cards={deck.cardIds.map((id) => library.byId.get(id) ?? unknownCard(id))}
          evolutionIds={deck.evolutionIds}
          label="Top observed deck"
        />
      ) : null}
    </section>
  );
}

function LatestNews() {
  const { locale } = useI18n();
  if (!isConvexConfigured) return <NewsPanel articles={datedOfficialNews} loading={false} locale={locale} />;
  return <LiveNews />;
}

function LiveNews() {
  const { locale } = useI18n();
  const getOfficialNews = useAction(officialNewsAction);
  const query = useQuery({
    queryKey: ["official-news", locale, 0],
    queryFn: () => getOfficialNews({ locale }),
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
  // A news outage should never leave a broken panel in the hero.
  const articles = query.data?.articles ?? (query.error ? datedOfficialNews : []);
  return <NewsPanel articles={articles} loading={query.isLoading} locale={locale} />;
}

function NewsPanel({ articles, loading, locale }: { articles: readonly NewsArticle[]; loading: boolean; locale: string }) {
  return (
    <HeroNews
      articles={articles}
      loading={loading}
      label="Latest Clash Royale news"
      moreHref="/news"
      locale={locale}
    />
  );
}

function MetaTopDeck() {
  const [mode, setMode] = useState<MetaMode>("pathOfLegends");
  const [index, setIndex] = useState(0);
  const library = useCardLibrary();
  const payload = useConvexOneShot(topDecksQuery, { mode, windowDays: HOME_WINDOW_DAYS, limit: 10 }, { staleTime: 15 * 60_000 });
  const decks = payload?.decks ?? [];
  const deck = decks[Math.min(index, Math.max(decks.length - 1, 0))];
  const cards = useMemo(() => (deck?.cardIds ?? []).map((id) => library.byId.get(id) ?? unknownCard(id)), [deck?.cardIds, library.byId]);
  const elixir = averageElixir(cards.map((card) => ({ elixirCost: card.elixir })));
  const link = deck ? copyDeckLink(deck.cardIds) : undefined;

  function step(offset: number) {
    if (!decks.length) return;
    setIndex((current) => (current + offset + decks.length) % decks.length);
  }

  return (
    <section className="sc-stack" aria-labelledby="home-top-deck">
      <SectionHeader id="home-top-deck" title="Top observed deck" action={<Button size="sm" variant="ghost" href="/meta">Full meta ›</Button>} />
      <Card>
        <CardBody className="cr-top-deck">
          <div className="cr-top-deck__controls">
            <Select<MetaMode>
              size="sm"
              label="Battle mode"
              value={mode}
              onValueChange={(next) => { setMode(next); setIndex(0); }}
              options={HOME_MODES.map((item) => ({ value: item, label: modeLabel(item) }))}
            />
            {deck ? (
              <span className="cr-row-actions">
                <span className="sc-caption sc-num">#{deck.rank} in {modeLabel(mode)} · last {HOME_WINDOW_DAYS} days</span>
                <Button size="icon-sm" variant="ghost" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft aria-hidden="true" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label="Next" onClick={() => step(1)}><ChevronRight aria-hidden="true" /></Button>
              </span>
            ) : null}
          </div>
          {payload === undefined || library.isLoading ? (
            <div role="status" className="sc-stack">
              <span className="sc-visually-hidden">Loading the latest deck statistics and card catalog…</span>
              <Skeleton shape="block" height={64} />
            </div>
          ) : library.error ? (
            <Notice tone="negative">{errorMessage(library.error)}</Notice>
          ) : !deck ? (
            <p className="sc-muted">No {modeLabel(mode)} decks have been observed often enough in the last {HOME_WINDOW_DAYS} days to rank.</p>
          ) : (
            <div className="cr-top-deck__body">
              <DeckStrip cards={cards} evolutionIds={deck.evolutionIds} label="Top observed deck" />
              <StatGrid columns={4}>
                <StatCard label="Deck win rate" value={`${(deck.winRate * 100).toFixed(1)}%`} />
                <StatCard label="Usage rate" value={`${(deck.usageRate * 100).toFixed(1)}%`} />
                <StatCard label="Games observed" value={deck.uses.toLocaleString()} />
                <StatCard label="Avg. elixir" value={elixir ? elixir.toFixed(1) : "—"} />
              </StatGrid>
              {link ? <Button size="sm" variant="primary" href={link} target="_blank" rel="noopener noreferrer">Copy Deck</Button> : null}
            </div>
          )}
        </CardBody>
      </Card>
    </section>
  );
}

function MetaPopularCards() {
  const library = useCardLibrary();
  const payload = useConvexOneShot(topCardsQuery, { mode: "pathOfLegends", windowDays: HOME_WINDOW_DAYS, limit: 5 }, { staleTime: 15 * 60_000 });
  const top = payload?.cards[0];
  const card = top ? library.byId.get(top.cardId) : undefined;
  const runners = (payload?.cards.slice(1) ?? []).map((entry) => library.byId.get(entry.cardId)).filter((entry): entry is ClashCard => entry !== undefined);

  return (
    <Card aria-labelledby="home-popular-card">
      <CardHeader title={<span id="home-popular-card">Most played card</span>} action={<Button size="sm" variant="ghost" href="/cards">All cards ›</Button>} />
      <CardBody className="sc-stack">
        {payload === undefined || library.isLoading ? (
          <div role="status"><span className="sc-visually-hidden">Loading Path of Legends card statistics…</span><Skeleton shape="block" height={96} /></div>
        ) : library.error ? (
          <Notice tone="negative">{errorMessage(library.error)}</Notice>
        ) : !top ? (
          <p className="sc-muted">No Path of Legends card observations are available for the last {HOME_WINDOW_DAYS} days.</p>
        ) : !card ? (
          <p className="sc-muted">The leading card is not yet available in the live card catalog.</p>
        ) : (
          <>
            <div className="cr-top-card">
              <SiteUiLink href={`/cards/${cardSlug(card.name)}`} className="cr-top-card__art" aria-label={card.name}>
                <CardImage card={card} portrait="highest" />
              </SiteUiLink>
              <div className="sc-stack">
                <SiteUiLink href={`/cards/${cardSlug(card.name)}`} className="sc-link-quiet cr-top-card__name">{card.name}</SiteUiLink>
                <StatGrid columns={2}>
                  <StatCard label="Usage" value={`${(top.usageRate * 100).toFixed(1)}%`} hint="of decks" />
                  <StatCard label="Win rate" value={`${(top.winRate * 100).toFixed(1)}%`} hint={`${top.uses.toLocaleString()} games`} />
                </StatGrid>
              </div>
            </div>
            {runners.length ? (
              <div className="cr-chips" aria-label="Next most played cards">
                {runners.map((runner) => (
                  <EntityChip key={runner.id} name={runner.name} href={`/cards/${cardSlug(runner.name)}`} icon={<CardImage card={runner} portrait="highest" className="cr-fit" />} />
                ))}
              </div>
            ) : null}
            <p className="sc-caption">Path of Legends, last {HOME_WINDOW_DAYS} days · {Math.round(payload.decksObserved).toLocaleString()} decks observed.</p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function LiveTournaments() {
  const getGlobalTournaments = useAction(globalTournamentsAction);
  const query = useQuery<ApiTournament[]>({
    queryKey: ["global-tournaments"],
    queryFn: async () => (await getGlobalTournaments({})).tournaments.data.items ?? [],
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const tournaments = query.data?.slice(0, 3) ?? [];

  return (
    <Card aria-labelledby="home-tournaments">
      <CardHeader title={<span id="home-tournaments">Live tournaments</span>} action={<Button size="sm" variant="ghost" href="/tournaments">Tournaments ›</Button>} />
      <CardBody className="sc-stack">
        {query.isLoading ? (
          <div role="status"><span className="sc-visually-hidden">Loading current Global Tournaments…</span><Skeleton shape="block" height={96} /></div>
        ) : query.error ? (
          <Notice tone="negative">{errorMessage(query.error)}</Notice>
        ) : !tournaments.length ? (
          <EmptyState
            compact
            title="No Global Tournament right now"
            detail="Global Tournaments run during special events. Player-made tournaments are open all the time."
            action={<Button size="sm" href="/tournaments">Find a tournament</Button>}
          />
        ) : (
          <>
            <ul className="cr-list">
              {tournaments.map((tournament) => (
                <li key={tournament.tag}>
                  <span className="sc-stack cr-tight">
                    <strong>{tournament.name ?? tournament.tag}</strong>
                    <span className="sc-caption">
                      {humanize(tournament.status)} · {typeof tournament.capacity === "number" && typeof tournament.maxCapacity === "number"
                        ? `${tournament.capacity.toLocaleString()} of ${tournament.maxCapacity.toLocaleString()} players`
                        : "Player count unavailable"}
                    </span>
                  </span>
                  <span className="sc-caption sc-num">
                    Level cap {tournament.levelCap ?? "—"} · {tournament.firstPlaceCardPrize ? `${tournament.firstPlaceCardPrize.toLocaleString()} cards` : "—"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="sc-caption">Current Global Tournaments published by Clash Royale.</p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function humanize(value?: string) {
  if (!value) return "Status unavailable";
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
}

function UnavailableSection({ title, href = "/meta" }: { title: string; href?: string }) {
  return (
    <Card>
      <CardHeader title={title} action={<Button size="sm" variant="ghost" href={href}>Open details ›</Button>} />
      <CardBody><p className="sc-muted">StatsConnect cannot load this live section until its Clash Royale data service is configured.</p></CardBody>
    </Card>
  );
}
