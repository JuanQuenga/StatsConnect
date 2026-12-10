import { useState, type ReactNode } from "react";
import { Hammer, Search, ShieldCheck } from "lucide-react";
import { AdSenseUnit } from "@statsconnect/monetization";
import { Button, Card as Panel, CardBody, EmptyState, Page, RankingPage, SectionHeader, Skeleton, Tabs, TabsList, TabsPanel, TabsTab } from "@statsconnect/site-ui";
import { clashDeckContent } from "../../../../../shared/clash-deck-content";
import type { Card } from "@/lib/clash/domain";
import { errorMessage, isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { cards as localCards } from "@/lib/mock-data";
import { useRouter } from "@/lib/router";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { DeckBuilder } from "./DeckBuilder";
import { DeckDiscovery } from "./DeckDiscovery";
import { DeckHelp } from "./DeckHelp";

type DeckSurface = "discover" | "war" | "builder";

/** Deck discovery, the war-set finder and the manual builder, as three tabs of one page. */
export default function DecksPage() {
  const { locale } = useI18n();
  useDocumentHead({
    title: locale === "es" ? "Descubrimiento y creador de mazos · StatsConnect" : clashDeckContent.title,
    description: locale === "es" ? "Encuentra mazos observados, personaliza recomendaciones y crea conjuntos de guerra." : clashDeckContent.description,
    canonical: "/decks",
  });
  return isConvexConfigured ? <LiveDeckExperience /> : <OfflineDeckExperience />;
}

function useInitialSurface(): DeckSurface {
  const router = useRouter();
  return router.query.include || router.query.deck || router.query.tool === "builder" ? "builder" : "discover";
}

function LiveDeckExperience() {
  const { locale, t } = useI18n();
  const initial = useInitialSurface();
  const [surface, setSurface] = useState<DeckSurface>(initial);
  const [builderSeed, setBuilderSeed] = useState<{ cards: Card[]; key: string }>({ cards: [], key: "" });
  const library = useCardLibrary();

  if (library.isLoading) {
    return (
      <Page className="cr-state">
        <div role="status" aria-live="polite" className="cr-state__body">
          <h1 className="cr-state__title">{t("deck.loading")}</h1>
          <p className="sc-muted">{locale === "es" ? "Sincronizando el catálogo antes de buscar mazos observados." : "Syncing the card catalog before matching observed decks."}</p>
        </div>
        <div className="cr-state__skeleton" aria-hidden="true">
          <Skeleton shape="block" height={120} />
          <Skeleton shape="block" height={320} />
        </div>
      </Page>
    );
  }

  const cards = library.cards.length ? library.cards : localCards;
  const catalogMessage = library.error ? `${locale === "es" ? "Catálogo en vivo no disponible" : "Live card catalog unavailable"}: ${errorMessage(library.error)}` : undefined;
  return (
    <DeckExperienceShell
      surface={surface}
      setSurface={setSurface}
      builder={(
        <DeckBuilder
          cards={cards}
          source={library.cards.length ? (locale === "es" ? "Catálogo en vivo de Clash Royale" : "Live Clash Royale card catalog") : (locale === "es" ? "Respaldo del catálogo local" : "Local catalog fallback")}
          initialCards={builderSeed.cards}
          initialKey={builderSeed.key}
          onRefresh={() => { void library.refetch(); }}
          isRefreshing={library.isFetching}
        />
      )}
      discovery={(
        <DeckDiscovery
          cards={cards}
          view={surface === "war" ? "war" : "discover"}
          catalogMessage={catalogMessage}
          onUseDeck={(deckCards, deckHash) => {
            setBuilderSeed({ cards: deckCards, key: `${deckHash}:${Date.now()}` });
            setSurface("builder");
          }}
        />
      )}
    />
  );
}

function OfflineDeckExperience() {
  const { locale } = useI18n();
  const initial = useInitialSurface();
  const [surface, setSurface] = useState<DeckSurface>(initial);
  return (
    <DeckExperienceShell
      surface={surface}
      setSurface={setSurface}
      builder={<DeckBuilder cards={localCards} source={locale === "es" ? "Catálogo local" : "Local catalog"} />}
      discovery={(
        <Panel aria-labelledby="deck-offline-heading">
          <CardBody className="sc-stack">
            <SectionHeader id="deck-offline-heading" title={locale === "es" ? "Los datos de mazos observados no están conectados" : "Observed deck data is not connected"} />
            <EmptyState
              icon={<ShieldCheck />}
              title={locale === "es" ? "El descubrimiento y las recomendaciones requieren una implementación de Convex configurada. El creador manual sigue disponible." : "Discovery and player recommendations require a configured Convex deployment. No demo win rates or synthetic recommendations are shown. The manual builder remains available."}
              action={<Button variant="primary" onClick={() => setSurface("builder")}>{locale === "es" ? "Abrir creador manual" : "Open manual builder"}</Button>}
            />
          </CardBody>
        </Panel>
      )}
    />
  );
}

function DeckExperienceShell({ surface, setSurface, builder, discovery }: {
  surface: DeckSurface;
  setSurface: (surface: DeckSurface) => void;
  builder: ReactNode;
  discovery: ReactNode;
}) {
  const { locale, t } = useI18n();
  return (
    <Tabs value={surface} onValueChange={(value) => setSurface(value as DeckSurface)} className="cr-tabs-root">
      <RankingPage
        className="cr-decks-page"
        title={locale === "es" ? "Encuentra un mazo que encaje" : "Find a deck that fits"}
        description={locale === "es" ? "Busca mazos observados, considera tu colección, arma un conjunto de guerra válido o crea libremente." : "Search real observed decks, account for your collection, assemble a valid four-deck war set, or build freely from the card catalog."}
        updated={<a href="#deck-help-title" className="sc-link" lang="en">How to choose a Clash Royale deck</a>}
        tabs={(
          <TabsList aria-label={t("deck.title")}>
            <TabsTab value="discover"><span className="cr-inline-icon"><Search aria-hidden="true" />{locale === "es" ? "Descubrir" : "Discover"}</span></TabsTab>
            <TabsTab value="war"><span className="cr-inline-icon"><ShieldCheck aria-hidden="true" />{locale === "es" ? "Guerra" : "War set"}</span></TabsTab>
            <TabsTab value="builder"><span className="cr-inline-icon"><Hammer aria-hidden="true" />{t("deck.title")}</span></TabsTab>
          </TabsList>
        )}
      >
        <div className="cr-sections">
        {/* Both panels stay mounted: the builder keeps its deck and Discovery keeps its player and filters across tabs. */}
        <TabsPanel value="builder" keepMounted className="cr-meta-panel">{builder}</TabsPanel>
        <TabsPanel value={surface === "war" ? "war" : "discover"} keepMounted className="cr-meta-panel">{discovery}</TabsPanel>
        <DeckHelp />
        {surface !== "builder" ? (
          <AdSenseUnit
            clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
            slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
            serveAds={import.meta.env.PROD && isConvexConfigured}
            className="cr-ad"
          />
        ) : null}
        </div>
      </RankingPage>
    </Tabs>
  );
}
