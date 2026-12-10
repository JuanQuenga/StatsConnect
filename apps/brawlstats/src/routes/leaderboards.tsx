import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  FilterBar,
  LeaderboardTable,
  RankingPage,
  Select,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
  type LeaderboardMetric,
} from "@statsconnect/site-ui";
import { PageStatus } from "@/components/ui-helpers";
import { profileHref } from "@/components/shell/RouterLink";
import { brawlerBorderUrl, clubBadgeUrl, profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { trophies } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { AdSenseUnit } from "@statsconnect/monetization";

const regions = [
  ["Global", "global"],
  ["US", "us"],
  ["GB", "gb"],
  ["DE", "de"],
  ["FR", "fr"],
  ["BR", "br"],
  ["JP", "jp"],
  ["KR", "kr"],
] as const;

export const Route = createFileRoute("/leaderboards")({
  component: LeaderboardsPage,
});

type RankRow = { key: string; rank: number; icon: string; name: string; sub: string; href: string; trophies: number; members?: number };

function LeaderboardsPage() {
  const { t, locale } = useI18n();
  const [region, setRegion] = useState("global");
  const [tab, setTab] = useState("players");
  const [selectedBrawlerId, setSelectedBrawlerId] = useState<number | null>(null);

  const catalogQuery = useQuery(brawlData.brawlers());

  const brawlerId = selectedBrawlerId ?? catalogQuery.data?.[0]?.id ?? null;

  const playersQuery = useQuery(brawlData.rankingPlayers(region, 50));
  const clubsQuery = useQuery({
    ...brawlData.rankingClubs(region, 50),
    enabled: tab === "clubs",
  });
  const brawlerRankingsQuery = useQuery({
    ...brawlData.rankingBrawlers(region, brawlerId, 50),
    enabled: tab === "brawlers" && Boolean(brawlerId),
  });

  const selectedBrawler = useMemo(
    () => catalogQuery.data?.find((item) => item.id === brawlerId),
    [catalogQuery.data, brawlerId],
  );

  const error = playersQuery.error || clubsQuery.error || catalogQuery.error;
  const regionLabel = regions.find(([, code]) => code === region)?.[0] ?? region;

  const playerRows = useMemo<RankRow[]>(() => (playersQuery.data || []).map((player, index) => ({
    key: player.tag,
    rank: index + 1,
    icon: profileIconUrl(player.icon?.id),
    name: player.name,
    sub: player.club?.name || t("common.noClub"),
    href: profileHref("/players", player.tag),
    trophies: player.trophies,
  })), [playersQuery.data, t]);
  const clubRows = useMemo<RankRow[]>(() => (clubsQuery.data || []).map((club, index) => ({
    key: club.tag,
    rank: index + 1,
    icon: clubBadgeUrl(club.badgeId),
    name: club.name,
    sub: club.tag,
    href: profileHref("/clubs", club.tag),
    trophies: club.trophies,
    members: club.memberCount || 0,
  })), [clubsQuery.data]);
  const brawlerRows = useMemo<RankRow[]>(() => (brawlerRankingsQuery.data || []).map((player, index) => ({
    key: `${player.tag}-${index}`,
    rank: index + 1,
    icon: profileIconUrl(player.icon?.id),
    name: player.name,
    sub: player.tag,
    href: profileHref("/players", player.tag),
    trophies: player.trophies,
  })), [brawlerRankingsQuery.data]);

  const trophyMetric: LeaderboardMetric<RankRow> = { key: "trophies", header: t("common.trophies"), value: (row) => row.trophies, format: (value) => trophies(value), primary: true };
  const memberMetric: LeaderboardMetric<RankRow> = { key: "members", header: t("common.members"), value: (row) => row.members, format: (value) => `${value}/30` };

  const table = (rows: RankRow[], loading: boolean, entityHeader: string, caption: string, metrics: LeaderboardMetric<RankRow>[]) => (
    <LeaderboardTable
      caption={caption}
      rows={rows}
      loading={loading}
      getRowKey={(row) => row.key}
      getRank={(row) => row.rank}
      entityHeader={entityHeader}
      entity={(row) => ({ name: row.name, sub: row.sub, href: row.href, icon: row.icon })}
      metrics={metrics}
      empty={t("leaderboard.empty")}
      locale={locale}
      defaultSort={{ key: "rank", direction: "ascending" }}
      expandLabel={(row) => t("common.showDetails", { name: row.name })}
      detailsLabel={t("common.details")}
    />
  );

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
      <RankingPage
        title={t("leaderboard.title")}
        description={t("leaderboard.description")}
        tabs={
          <TabsList aria-label={t("leaderboard.title")}>
            <TabsTab value="players">{t("common.players")} <span className="sc-tab__count sc-num">{playersQuery.data?.length || 0}</span></TabsTab>
            <TabsTab value="clubs">{t("common.clubs")} <span className="sc-tab__count sc-num">{clubsQuery.data?.length || 0}</span></TabsTab>
            <TabsTab value="brawlers">{t("common.brawlers")}</TabsTab>
          </TabsList>
        }
        filters={
          <FilterBar
            label={t("leaderboard.filters")}
            filters={
              <>
                <Select
                  size="sm"
                  label={t("leaderboard.region")}
                  value={region}
                  onValueChange={setRegion}
                  options={regions.map(([label, code]) => ({ value: code, label }))}
                />
                {tab === "brawlers" && catalogQuery.data?.length ? (
                  <Select
                    size="sm"
                    label={t("player.brawler")}
                    value={brawlerId ? String(brawlerId) : null}
                    placeholder={t("leaderboard.selectBrawler")}
                    onValueChange={(value) => setSelectedBrawlerId(Number(value))}
                    options={catalogQuery.data.map((brawler) => ({
                      value: String(brawler.id),
                      label: (
                        <span className="inline-flex items-center gap-2">
                          <img src={brawlerBorderUrl(brawler.id)} alt="" className="size-5 rounded-sm" />
                          {brawler.name}
                        </span>
                      ),
                    }))}
                  />
                ) : null}
              </>
            }
          />
        }
      >
        <div className="flex flex-col gap-3">
          {error ? (
            <PageStatus tone="error">{error instanceof Error ? error.message : t("leaderboard.loadFailed")}</PageStatus>
          ) : null}

          <TabsPanel value="players">
            {table(playerRows, playersQuery.isLoading, t("common.player"), `${t("common.players")} · ${regionLabel}`, [trophyMetric])}
          </TabsPanel>
          <TabsPanel value="clubs">
            {table(clubRows, clubsQuery.isLoading, t("common.clubs"), `${t("common.clubs")} · ${regionLabel}`, [trophyMetric, memberMetric])}
          </TabsPanel>
          <TabsPanel value="brawlers">
            <p className="mb-3 text-sm text-muted-foreground">
              {selectedBrawler ? `${selectedBrawler.name} · ${selectedBrawler.rarity}` : t("leaderboard.selectBrawler")}
            </p>
            {table(brawlerRows, brawlerRankingsQuery.isLoading, t("common.player"), `${selectedBrawler?.name ?? t("common.brawlers")} · ${regionLabel}`, [trophyMetric])}
          </TabsPanel>

          <AdSenseUnit
            clientId={import.meta.env.VITE_ADSENSE_CLIENT_ID}
            slotId={import.meta.env.VITE_ADSENSE_BRAWL_HOME_SLOT}
            serveAds={import.meta.env.PROD}
            className="mx-auto max-w-4xl px-4 text-muted-foreground sm:px-6"
          />
        </div>
      </RankingPage>
    </Tabs>
  );
}
