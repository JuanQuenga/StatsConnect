import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Page, PageHeader } from "@statsconnect/site-ui";
import { EmptyState, PageStatus } from "@/components/ui-helpers";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { mapImageUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/gamemodes/$modeId")({
  component: GameModePage,
});

function GameModePage() {
  const { t } = useI18n();
  const { modeId } = Route.useParams();
  const mapsQuery = useQuery(brawlData.maps());

  const maps = useMemo(
    () => (mapsQuery.data || []).filter((item) => String(item.gameMode?.id) === modeId),
    [mapsQuery.data, modeId],
  );
  const modeName = maps[0]?.gameMode?.name || t("maps.gameMode");

  return (
    <Page className="flex flex-col gap-4">
      <PageHeader title={modeName} description={`${maps.length} maps in catalog`} />
      {mapsQuery.isLoading ? <PageStatus tone="loading">{t("mode.loading")}</PageStatus> : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {maps.map((map) => (
          <li key={map.id}>
            <Link
              to="/maps/$mapId"
              params={{ mapId: String(map.id) }}
              className="block overflow-hidden rounded-card border border-border bg-card transition-colors hover:border-input hover:bg-secondary"
            >
              <ImageWithFallback
                src={map.imageUrl || mapImageUrl(map.id)}
                fallbackSrc={mapImageUrl(map.id)}
                alt={map.name}
                className="aspect-video w-full bg-sc-bg-0 object-cover"
              />
              <div className="border-t border-border p-2.5">
                <p className="truncate font-semibold">{map.name}</p>
                {map.disabled ? <p className="text-caption text-muted-foreground">{t("common.disabled")}</p> : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {!maps.length && !mapsQuery.isLoading ? <EmptyState title={t("mode.noMaps")} /> : null}
    </Page>
  );
}
