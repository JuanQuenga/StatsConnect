import { useEffect } from "react";
import { AdSenseUnit } from "@statsconnect/monetization";
import { Button, ProfilePage } from "@statsconnect/site-ui";
import { PageError, PageLoading, PageSetup } from "@/components/network/PageStates";
import { RefreshProfileButton, ShareProfileButton, TrackProfileButton } from "@/components/network/ProfileActions";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import type { Card, Player } from "@/lib/clash/domain";
import { usePlayerAcquisition } from "@/lib/clash/profileAcquisition";
import { isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import { player as mockPlayer } from "@/lib/mock-data";
import { useRouter } from "@/lib/router";
import { useCardLibrary } from "@/lib/useCardCatalog";
import { ActivityCalendar } from "./ActivityCalendar";
import { BattleTable } from "./BattleTable";
import { CardCollection } from "./CardCollection";
import { usePlayerHeader } from "./profileHeader";
import { AccountDetails, Achievements, BadgeCabinet, ChestsCard, CurrentDeckCard, DeckRotation, PerformanceSection, SeasonComparison, SectionCard, StatisticsSection } from "./ProfileSections";
import { TrophyActivity } from "./TrophyActivity";

export default function PlayerPage() {
  const router = useRouter();
  const tag = typeof router.query.tag === "string" ? router.query.tag : "";
  if (tag.toUpperCase() === "CCDEMO") return <PlayerDashboard player={mockPlayer} isDemo />;
  if (!isConvexConfigured) return <PageSetup feature="player profiles" />;
  return <LivePlayer tag={tag} />;
}

function LivePlayer({ tag }: { tag: string }) {
  const { locale } = useI18n();
  const cardLibrary = useCardLibrary();
  const player = usePlayerAcquisition(tag);
  if (player.isLoading) return <PageLoading label="player" />;
  if (player.errorMessage) return <PageError message={player.errorMessage} />;
  if (!player.data) return <PageError message={locale === "es" ? "No se recibieron datos del jugador." : "No player data was returned."} />;
  return (
    <PlayerDashboard
      player={player.data}
      isRefreshing={player.isRefreshing}
      onRefresh={player.refresh}
      catalogCards={cardLibrary.cards}
      catalogLoading={cardLibrary.isLoading}
      catalogError={Boolean(cardLibrary.error)}
    />
  );
}

function PlayerDashboard({ player, isRefreshing = false, onRefresh, catalogCards, catalogLoading = false, catalogError = false, isDemo = false }: {
  player: Player;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  catalogCards?: Card[];
  catalogLoading?: boolean;
  catalogError?: boolean;
  isDemo?: boolean;
}) {
  const { t } = useI18n();
  const personalization = usePersonalization();
  const header = usePlayerHeader(player, "overview");
  const tag = player.tag.replace(/^#/, "");

  useDocumentHead({ title: `${player.name} | StatsConnect · Clash Royale statistics` });

  // Visiting a profile is what teaches this browser the player's name, so the
  // next lookup can be by name instead of by tag.
  useEffect(() => {
    if (isDemo || !player.tag) return;
    void personalization.remember({ kind: "players", tag: player.tag, name: player.name, clan: player.clan }).catch(() => undefined);
    void personalization.observe({
      kind: "players",
      tag: player.tag,
      name: player.name,
      trophies: player.trophies,
      chestName: player.chests[0]?.name,
      chestIndex: player.chests[0]?.index,
    }).catch(() => undefined);
  }, [isDemo, player.tag, player.name, player.clan, player.trophies, player.chests]);

  return (
    <ProfilePage
      header={{
        ...header,
        trackAction: isDemo ? undefined : <TrackProfileButton profile={{ tag: player.tag, name: player.name }} />,
        refreshAction: onRefresh ? <RefreshProfileButton onRefresh={onRefresh} refreshing={isRefreshing} /> : undefined,
        shareAction: <ShareProfileButton player={player} />,
      }}
      aside={(
        <>
          <CurrentDeckCard cards={player.deck} supportCards={player.supportCards} />
          <ChestsCard chests={player.chests} />
          <SeasonComparison player={player} />
        </>
      )}
    >
      <BattleTable battles={player.battles} playerName={player.name} />
      <StatisticsSection player={player} catalogCards={catalogCards} />
      <PerformanceSection battles={player.battles} />
      <ActivityCalendar player={player} isDemo={isDemo} />
      {!isDemo ? (
        <AdSenseUnit
          clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
          slotId={import.meta.env.VITE_ADSENSE_CLASH_HOME_SLOT}
          serveAds={import.meta.env.PROD}
          className="cr-ad"
        />
      ) : null}
      <AccountDetails player={player} />
      <TrophyActivity player={player} />
      <SectionCard id="profile-history-callout" title="Profile history" action={<Button size="sm" href={`/players/${tag}/history`}>Open history</Button>}>
        <p className="sc-muted">See when trophies, deck, clan, and collection totals changed across observed profile checks.</p>
      </SectionCard>
      <DeckRotation battles={player.battles} />
      <SectionCard id="profile-upgrades-callout" title={t("player.upgradePlanner")} action={<Button size="sm" href={`/players/${tag}/upgrades`}>Open planner</Button>}>
        <p className="sc-muted">What {player.name} can upgrade today, what&rsquo;s close, and the gold left to max the collection.</p>
      </SectionCard>
      <CardCollection player={player} catalogCards={catalogCards} catalogLoading={catalogLoading} catalogError={catalogError} />
      <BadgeCabinet badges={player.badges} />
      <Achievements achievements={player.achievements} />
    </ProfilePage>
  );
}
