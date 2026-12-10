import { useState } from "react";
import { Omnisearch, OmnisearchTrigger } from "@statsconnect/site-nav";
import { BrawlStatsLink, statsConnectOrigin, useBrawlOmnisearchProviders, useBrawlOmnisearchRecent } from "@/components/layout/SiteNav";
import { useI18n } from "@/lib/i18n";

/**
 * The Game Landing hero's search slot: the same Omnisearch the Site Navigation
 * opens with ⌘K, here opened from a full-width trigger. The navigation keeps
 * the keyboard shortcut, so this instance only opens on click.
 */
export function HeroSearch() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const providers = useBrawlOmnisearchProviders();
  const recent = useBrawlOmnisearchRecent();
  return (
    <>
      <OmnisearchTrigger onOpen={() => setOpen(true)} expanded={open} label={t("search.aria")} placeholder={t("search.placeholder")} />
      <Omnisearch
        currentSite="brawl-stars"
        open={open}
        onOpenChange={setOpen}
        linkAdapter={BrawlStatsLink}
        hubOrigin={statsConnectOrigin}
        providers={providers}
        recent={recent}
        labels={{ label: t("search.aria") }}
      />
    </>
  );
}
