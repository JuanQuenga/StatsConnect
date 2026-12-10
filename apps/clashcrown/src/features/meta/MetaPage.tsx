import { useCallback, useEffect, useMemo, useState } from "react";
import { AdSenseUnit } from "@statsconnect/monetization";
import { FilterBar, RankingPage, Select, Tabs, TabsList, TabsPanel, TabsTab } from "@statsconnect/site-ui";
import { PageSetup } from "@/components/network/PageStates";
import { cardReportQuery } from "@/lib/analytics";
import { META_MODES, type MetaMode } from "@/lib/clash/battles";
import { isConvexConfigured } from "@/lib/convex";
import { discoverDecksQuery } from "@/lib/deckDiscovery";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { META_VIEWS, META_WINDOWS, nextMetaState, parseMetaQuery, relativeAge, serializeMetaQuery, type MetaState, type MetaView, type MetaWindow } from "@/lib/metaReport";
import { useRouter } from "@/lib/router";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import { MetaArchetypesView } from "./MetaArchetypesView";
import { MetaCardsView } from "./MetaCardsView";
import { MetaDecksView } from "./MetaDecksView";
import { MetaOverview } from "./MetaOverview";
import { useMetaCopy } from "./metaCopy";

export type MetaChange = (patch: Partial<MetaState>, options?: { toContent?: boolean }) => void;

export const META_CONTENT_ID = "meta-report-content";

/**
 * The public face of the battle-log pipeline. Deck statistics are not
 * published by the official API — they exist here because the crawler reads
 * battle logs one player at a time and folds them into daily aggregates, and
 * every view shows the sample it came from.
 */
export default function MetaPage() {
  const { locale, t } = useI18n();
  useDocumentHead({
    title: `${t("meta.title")} | StatsConnect · Clash Royale statistics`,
    description: locale === "es" ? "Estadísticas en vivo de mazos y cartas de Clash Royale, agregadas desde registros de batalla observados." : "Live Clash Royale deck and card statistics, aggregated from real battle logs.",
    canonical: "/meta",
  });
  return isConvexConfigured ? <MetaReport /> : <PageSetup feature="the meta report" />;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** One URL-driven report with four views; the deck board and card report are shared by several views. */
function MetaReport() {
  const { t } = useI18n();
  const { copy, locale, count, modeName } = useMetaCopy();
  const router = useRouter();
  const state = useMemo(() => parseMetaQuery(router.query), [router.query]);
  const library = useCardLibrary();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const cardReport = useConvexOneShot(cardReportQuery, { mode: state.mode, windowDays: state.windowDays }, { staleTime: 15 * 60_000 });
  const board = useConvexOneShot(discoverDecksQuery, { mode: state.mode, windowDays: state.windowDays, sort: "rating", limit: 100 }, { staleTime: 15 * 60_000 });

  const change = useCallback<MetaChange>((patch, options) => {
    const next = nextMetaState(state, patch);
    void router.replace({ pathname: "/meta", query: serializeMetaQuery(next) }, undefined, { scroll: false });
    if (!options?.toContent) return;
    const content = document.getElementById(META_CONTENT_ID);
    if (content && content.getBoundingClientRect().top < 0) {
      content.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
  }, [router, state]);

  const decksObserved = cardReport?.recentDecks;
  const age = board?.computedAt ? relativeAge(board.computedAt, now) : null;
  const ageText = age ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(age.value, age.unit) : null;
  const byId = library.byId;
  const sample = [
    decksObserved === undefined ? copy.heroSampleLoading : copy.decksObserved(count(decksObserved)),
    modeName(state.mode),
    copy.windowLabel(state.windowDays),
  ].join(" · ");

  return (
    <Tabs value={state.view} onValueChange={(view) => change({ view: view as MetaView }, { toContent: true })} className="cr-tabs-root">
      <RankingPage
        title={t("meta.title")}
        description={copy.heroDek}
        updated={<span aria-live="polite">{sample}{ageText ? ` · ${copy.updated(ageText)}` : ""}</span>}
        tabs={(
          <TabsList aria-label={copy.viewGroup}>
            {META_VIEWS.map((view) => <TabsTab key={view} value={view}>{copy.views[view]}</TabsTab>)}
          </TabsList>
        )}
        filters={(
          <FilterBar
            label={copy.controlsLabel}
            filters={(
              <>
                <Select<MetaMode>
                  size="sm"
                  label={copy.modeGroup}
                  value={state.mode}
                  onValueChange={(mode) => change({ mode })}
                  options={META_MODES.map((mode) => ({ value: mode, label: copy.modes[mode] }))}
                />
                <Select
                  size="sm"
                  label={copy.windowGroup}
                  value={String(state.windowDays)}
                  onValueChange={(value) => change({ windowDays: Number(value) as MetaWindow })}
                  options={META_WINDOWS.map((days) => ({ value: String(days), label: copy.windowShort(days) }))}
                />
              </>
            )}
          />
        )}
      >
        <TabsPanel value={state.view} id={META_CONTENT_ID} tabIndex={-1} className="cr-meta-panel">
          {state.view === "overview" ? (
            <MetaOverview state={state} onChange={change} byId={byId} board={library.isLoading ? undefined : board} cardReport={cardReport} decksObserved={decksObserved} />
          ) : null}
          {state.view === "decks" ? <MetaDecksView state={state} onChange={change} byId={byId} cards={library.cards} cardReport={cardReport} /> : null}
          {state.view === "cards" ? <MetaCardsView state={state} byId={byId} cardReport={cardReport} /> : null}
          {state.view === "archetypes" ? <MetaArchetypesView state={state} onChange={change} byId={byId} /> : null}
        </TabsPanel>
        <AdSenseUnit
          clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
          slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
          serveAds={import.meta.env.PROD}
          className="cr-ad"
        />
      </RankingPage>
    </Tabs>
  );
}
