import { Link } from "@tanstack/react-router";
import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { Card, Skeleton } from "@statsconnect/site-ui";
import { EmptyState } from "@/components/ui-helpers";
import { eventModeId, gameModeImageUrl, mapImageUrl } from "@/lib/artwork";
import { apiDate, formatPercent, readableMode } from "@/lib/format";
import { useI18n, type Translator } from "@/lib/i18n";
import { topPicksForMap } from "@/lib/meta-board";
import type { BrawlerMapStat, EventItem } from "@/lib/types";
import { BrawlerPortrait, brawlerName, type MetaLookups } from "./shared";

export function LiveRotation({ events, stats, minPicks, lookups }: { events: EventItem[]; stats: BrawlerMapStat[]; minPicks: number; lookups: MetaLookups }) {
  const { t } = useI18n();
  const now = useNow(30_000);
  const seen = new Set<number>();
  const live = events.filter((item) => {
    const id = item.event?.id;
    const end = apiDate(item.endTime);
    if (!id || seen.has(id) || (end && end.getTime() <= now)) return false;
    seen.add(id);
    return true;
  });
  if (!live.length) return <EmptyState title={t("meta.liveTitle")} detail={t("meta.liveEmpty")} />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {live.map((item) => {
        const mapId = item.event!.id!;
        const map = lookups.maps.get(mapId);
        const modeId = map?.gameMode?.id;
        const mode = modeId ? lookups.modes.get(modeId) : undefined;
        const picks = topPicksForMap(stats, mapId, minPicks);
        const mapPicks = stats.reduce((sum, stat) => sum + (stat.mapId === mapId ? stat.picks : 0), 0);
        const end = apiDate(item.endTime);
        return (
          <li key={mapId}>
            <Link
              to="/maps/$mapId"
              params={{ mapId: String(mapId) }}
              className="flex h-full gap-3 overflow-hidden rounded-card border border-border bg-card p-3 outline-none transition-colors hover:border-input hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ImageWithFallback
                src={map?.imageUrl || mapImageUrl(mapId)}
                fallbackSrc={mapImageUrl(mapId)}
                alt=""
                loading="lazy"
                className="h-24 w-16 shrink-0 rounded-md bg-secondary object-cover"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5 text-label uppercase text-muted-foreground">
                  <img src={mode?.imageUrl || gameModeImageUrl(modeId || eventModeId(item.event?.mode))} alt="" className="size-4 object-contain" />
                  <span className="truncate">{mode?.name || readableMode(item.event?.mode)}</span>
                </span>
                <span className="mt-0.5 truncate text-title font-semibold">{map?.name || item.event?.map || t("common.unknownMap")}</span>
                {end ? (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" aria-hidden />{t("meta.endsIn", { time: remaining(end.getTime() - now, t) })}</span>
                ) : null}
                <div className="mt-auto pt-2">
                  {picks.length ? (
                    <ul className="flex gap-2">
                      {picks.map((pick) => {
                        // Showdown placements have no wins or losses; show the use rate instead of 0%.
                        const decided = pick.wins + pick.losses > 0;
                        const useRate = mapPicks ? (pick.picks / mapPicks) * 100 : 0;
                        return (
                          <li key={pick.brawlerId} className="flex min-w-0 flex-col items-center gap-0.5" title={`${brawlerName(lookups, pick.brawlerId)} · ${decided ? formatPercent(pick.winRate) : t("meta.statUse", { rate: formatPercent(useRate) })}`}>
                            <BrawlerPortrait id={pick.brawlerId} name={brawlerName(lookups, pick.brawlerId)} className="size-8" />
                            <span className={`text-caption tabular-nums ${decided ? "text-positive" : "text-muted-foreground"}`}>{decided ? formatPercent(pick.winRate, 0) : formatPercent(useRate, useRate < 10 ? 1 : 0)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("meta.liveNoPicks")}</p>
                  )}
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Re-renders on an interval so countdowns and expiry stay current while the page sits open. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function remaining(ms: number, t: Translator) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return t("meta.daysHours", { days: Math.floor(hours / 24), hours: hours % 24 });
  if (hours) return t("meta.hoursMinutes", { hours, minutes: minutes % 60 });
  return t("meta.minutes", { minutes });
}

export function LiveRotationSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <Card key={index} className="p-3">
          <div className="flex gap-3">
            <Skeleton shape="block" width={64} height={96} />
            <div className="flex flex-1 flex-col gap-2"><Skeleton width={80} /><Skeleton width={128} /></div>
          </div>
        </Card>
      ))}
    </div>
  );
}
