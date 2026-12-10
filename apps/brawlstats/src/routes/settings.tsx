import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, BellOff, Download, Languages, MonitorDown, Save, Share2, Trash2, Upload } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { EmptyState } from "@/components/ui-helpers";
import { Button, Card, CardBody, Notice, Page, PageHeader, Select } from "@statsconnect/site-ui";
import { localeLabels, useI18n } from "@/lib/i18n";
import {
  exportPreferences,
  importPreferences,
  removeSavedProfile,
  saveProfile,
  setAlertsEnabled,
  setLocale,
  supportedLocales,
  usePreferences,
  type Locale,
} from "@/lib/preferences";
import { useInstallPrompt } from "@/lib/pwa";
import { downloadText, shareContent } from "@/lib/share";
import { CommunityPanel } from "@statsconnect/monetization";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
  head: () => ({ meta: [{ title: "Companion Settings · StatsConnect Brawl Stars" }] }),
});

function SettingsPage() {
  const preferences = usePreferences();
  const { locale, t } = useI18n();
  const installPrompt = useInstallPrompt();
  const importRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");

  async function toggleAlerts() {
    if (!preferences.alertsEnabled) {
      if (!("Notification" in window)) {
        setStatus(t("settings.notificationsUnsupported"));
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(t("settings.notificationsDenied"));
        return;
      }
    }
    setAlertsEnabled(!preferences.alertsEnabled);
    setStatus(preferences.alertsEnabled ? t("settings.alertsDisabled") : t("settings.alertsEnabled"));
  }

  async function importFile(file?: File) {
    if (!file) return;
    const ok = importPreferences(await file.text());
    setStatus(ok ? t("settings.imported") : t("settings.invalidFile"));
  }

  return (
    <Page className="flex flex-col gap-5">
      <PageHeader title={t("nav.settings")} description={t("settings.deviceDetail")} />

      {status ? <Notice tone="info">{status}</Notice> : null}

      <section className="grid gap-3 lg:grid-cols-3">
        <SettingCard icon={<Languages className="size-5 text-muted-foreground" />} title={t("common.language")} detail={t("settings.languageDetail")}>
          <Select
            label={t("common.language")}
            showLabel={false}
            value={locale}
            onValueChange={(value) => value && setLocale(value as Locale)}
            options={supportedLocales.map((item) => ({ value: item, label: localeLabels[item] }))}
            className="w-full"
          />
        </SettingCard>

        <SettingCard icon={preferences.alertsEnabled ? <Bell className="size-5 text-positive" /> : <BellOff className="size-5 text-muted-foreground" />} title={t("common.alerts")} detail={t("settings.alertDetail")}>
          <Button onClick={toggleAlerts} variant={preferences.alertsEnabled ? "secondary" : "primary"}>
            {preferences.alertsEnabled ? t("settings.disableAlerts") : t("settings.enableAlerts")}
          </Button>
        </SettingCard>

        <SettingCard icon={<MonitorDown className="size-5 text-muted-foreground" />} title={t("common.install")} detail={t("settings.installDetail")}>
          <Button variant="primary" onClick={() => installPrompt.install()} disabled={!installPrompt.available}>
            {installPrompt.available ? t("settings.installApp") : t("settings.installed")}
          </Button>
        </SettingCard>
      </section>

      <section aria-labelledby="settings-saved">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="settings-saved" className="text-title-lg font-semibold">{t("nav.savedProfiles")}</h2>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" icon={<Download />} onClick={() => downloadText("statsconnect-brawl-stars-preferences.json", exportPreferences(), "application/json")}>
              {t("settings.export")}
            </Button>
            <input ref={importRef} type="file" accept="application/json" className="hidden" onChange={(event) => importFile(event.target.files?.[0])} />
            <Button variant="secondary" size="sm" icon={<Upload />} onClick={() => importRef.current?.click()}>{t("settings.import")}</Button>
          </div>
        </div>

        {preferences.savedProfiles.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {preferences.savedProfiles.map((profile) => (
              <li key={profile.tag} className="flex items-center gap-3 rounded-card border border-border bg-card px-3 py-2">
                <div className="min-w-0 flex-1">
                  <Link to="/players" search={{ tag: `#${profile.tag}` }} className="block truncate font-medium hover:text-primary">
                    {profile.name || `#${profile.tag}`}
                  </Link>
                  <p className="text-caption text-muted-foreground tabular-nums">#{profile.tag}{profile.trophies ? ` · ${new Intl.NumberFormat(locale).format(profile.trophies)} ${t("common.trophies").toLocaleLowerCase()}` : ""}</p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={t("settings.removeProfile", { name: profile.name || profile.tag })} onClick={() => removeSavedProfile(profile.tag)} icon={<Trash2 />} />
              </li>
            ))}
          </ul>
        ) : <EmptyState title={t("nav.noSavedProfiles")} />}

        {preferences.recentProfiles.length ? (
          <div className="mt-4">
            <h3 className="mb-2 text-label uppercase text-muted-foreground">{t("settings.recent")}</h3>
            <div className="flex flex-wrap gap-2">
              {preferences.recentProfiles.map((profile) => (
                <Button key={profile.tag} size="sm" variant="secondary" icon={<Save />} onClick={() => saveProfile(profile)}>
                  {profile.name || `#${profile.tag}`}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <Card>
        <CardBody>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-title font-semibold">{t("settings.shareTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("settings.shareDetail")}</p>
            </div>
            <Button variant="secondary" icon={<Share2 />} onClick={() => shareContent({ title: "StatsConnect · Brawl Stars statistics", text: t("settings.shareText"), url: window.location.origin })}>
              {t("common.share")}
            </Button>
          </div>
        </CardBody>
      </Card>
      <CommunityPanel
        supportUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_URL}
        monthlySupportUrl={import.meta.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL}
        supportPortalUrl={import.meta.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL}
        locale={locale}
      />
    </Page>
  );
}

function SettingCard({ icon, title, detail, children }: { icon: ReactNode; title: string; detail: string; children: ReactNode }) {
  return (
    <Card>
      <CardBody>
        <div className="flex h-full flex-col gap-2">
          {icon}
          <h2 className="text-title font-semibold">{title}</h2>
          <p className="flex-1 text-sm text-muted-foreground">{detail}</p>
          <div className="mt-1">{children}</div>
        </div>
      </CardBody>
    </Card>
  );
}
