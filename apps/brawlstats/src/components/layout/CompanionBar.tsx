import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, Settings, Star } from "lucide-react";
import { useEffect } from "react";
import { brawlData } from "@/lib/game-data";
import { useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { safeGet, safeSet } from "@statsconnect/site-format";

const ROTATION_KEY = "brawlstats.rotation.v1";

function useRotationAlerts() {
  const { alertsEnabled } = usePreferences();
  const { t } = useI18n();
  const eventsQuery = useQuery({
    ...brawlData.events(),
    enabled: alertsEnabled,
    refetchInterval: alertsEnabled ? 15 * 60_000 : false,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!alertsEnabled || !eventsQuery.data?.length || typeof window === "undefined") return;
    const signature = eventsQuery.data
      .map((item) => `${item.event?.id || ""}:${item.event?.mode || ""}:${item.event?.map || ""}`)
      .sort()
      .join("|");
    const previous = safeGet(ROTATION_KEY);
    safeSet(ROTATION_KEY, signature);
    if (!previous || previous === signature || !("Notification" in window) || Notification.permission !== "granted") return;
    const first = eventsQuery.data[0];
    const title = t("alerts.changed");
    const body = first?.event?.map
      ? `${first.event.map} · ${first.event.mode || t("alerts.newEvent")}`
      : t("alerts.newActive");
    navigator.serviceWorker?.ready
      .then((registration) => registration.showNotification(title, { body, icon: `${import.meta.env.BASE_URL}assets/img/bs-stats.png` }))
      .catch(() => {
        if ("Notification" in window) new Notification(title, { body });
      });
  }, [alertsEnabled, eventsQuery.data, t]);
}

export function CompanionBar() {
  const preferences = usePreferences();
  const { locale, t } = useI18n();
  useRotationAlerts();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Only worth a row of chrome once there is something personal to show.
  if (!preferences.savedProfiles.length) return null;

  return (
    <div className="border-b-2 border-[var(--ink)] bg-muted max-[860px]:hidden">
      <div className="mx-auto flex min-h-11 max-w-7xl items-center gap-2 overflow-x-auto px-4 py-2 md:px-6">
        <div className="flex items-center gap-1.5" aria-label={t("nav.savedProfiles")}>
          <Star className="size-4 shrink-0 fill-primary text-primary" aria-hidden />
          {preferences.savedProfiles.slice(0, 5).map((profile) => (
            <Link
              key={profile.tag}
              to="/players"
              search={{ tag: `#${profile.tag}` }}
              className="max-w-36 shrink-0 truncate rounded-lg border-2 border-[var(--ink)] bg-secondary px-2.5 py-0.5 font-display text-sm hover:bg-[#2650a6]"
            >
              {profile.name || `#${profile.tag}`}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {preferences.alertsEnabled ? <Bell className="size-4 text-accent" aria-label={t("common.alerts")} /> : null}
          <Link to="/settings" className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground" aria-label={t("nav.settings")}>
            <Settings className="size-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
