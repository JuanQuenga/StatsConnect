import { useMemo, useState } from "react";
import { useStatsConnectAuth } from "@statsconnect/auth";
import { Omnisearch, OmnisearchTrigger, type OmnisearchItem } from "@statsconnect/site-nav";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import { ClashRoyaleLink, useClashOmnisearchProviders } from "@/components/portfolio/Layout";
import { useI18n } from "@/lib/i18n";

const statsConnectOrigin = (
  import.meta.env.VITE_STATSCONNECT_ORIGIN?.trim() ||
  import.meta.env.NEXT_PUBLIC_STATSCONNECT_ORIGIN?.trim()
);

/**
 * The Omnisearch in a hero's search slot: the same providers, tracked
 * profiles and recent visits as the one in the Site Navigation.
 */
export function ClashSearch({ placeholder }: { placeholder?: string }) {
  const auth = useStatsConnectAuth();
  const { formatNumber, locale } = useI18n();
  const personalization = usePersonalization();
  const providers = useClashOmnisearchProviders(formatNumber);
  const [open, setOpen] = useState(false);
  const recent = useMemo<OmnisearchItem[]>(() => personalization.recents.map((item) => ({
    game: "clash-royale",
    entity: item.kind === "clans" ? "group" : "player",
    tag: item.tag,
    name: item.name,
  })), [personalization.recents]);
  const tracked = useMemo<OmnisearchItem[]>(
    () => auth.profiles.map((profile) => ({ game: profile.game, entity: "player", tag: profile.tag, name: profile.name })),
    [auth.profiles],
  );
  const text = placeholder ?? (locale === "es" ? "Jugador, clan o #etiqueta" : "Player, clan or #tag");
  return (
    <>
      <OmnisearchTrigger onOpen={() => setOpen(true)} expanded={open} label={text} placeholder={text} hideShortcut />
      <Omnisearch
        currentSite="clash-royale"
        open={open}
        onOpenChange={setOpen}
        linkAdapter={ClashRoyaleLink}
        hubOrigin={statsConnectOrigin}
        providers={providers}
        tracked={tracked}
        recent={recent}
        labels={{ placeholder: text }}
      />
    </>
  );
}
