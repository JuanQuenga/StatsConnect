import { useStatsConnectAuth } from "@statsconnect/auth";
import { hubGame } from "@statsconnect/site-theme/games";
import { defaultOmnisearchLabels, Omnisearch, OmnisearchTrigger, type OmnisearchItem } from "@statsconnect/site-nav";
import { useMemo, useState } from "react";
import { StatsConnectLink } from "@/components/layout/SiteNav";

const labels = defaultOmnisearchLabels(hubGame.shellId);

/**
 * The hero search slot: the Site Navigation's Omnisearch, with the same
 * tracked profiles. The keyboard shortcut stays with the nav's instance.
 */
export function HubSearch() {
  const auth = useStatsConnectAuth();
  const [open, setOpen] = useState(false);
  const tracked = useMemo<OmnisearchItem[]>(
    () => auth.profiles.map((profile) => ({ game: profile.game, entity: "player", tag: profile.tag, name: profile.name })),
    [auth.profiles],
  );
  return (
    <>
      <OmnisearchTrigger onOpen={() => setOpen(true)} expanded={open} label={labels.label} placeholder={labels.placeholder} hideShortcut />
      <Omnisearch
        currentSite={hubGame.shellId}
        open={open}
        onOpenChange={setOpen}
        linkAdapter={StatsConnectLink}
        hubOrigin={window.location.origin}
        tracked={tracked}
        labels={labels}
      />
    </>
  );
}
