import { Bookmark, BookmarkCheck, LoaderCircle, Share2 } from "lucide-react";
import { useState } from "react";
import { useStatsConnectAuth, useStatsConnectProfileTracking } from "@statsconnect/auth";
import { Button } from "@statsconnect/site-ui";
import { shareContent } from "@/lib/share";
import { useI18n } from "@/lib/i18n";

type TrackedProfile = {
  tag: string;
  name: string;
  iconId?: number;
  trophies?: number;
};

/**
 * Track Profile: the shared account-backed Profile Tracking contract. It sits
 * in PlayerHeader's `trackAction` slot, the same place on every game. Without
 * a configured account provider there is nothing to offer, so it renders nothing.
 */
export function TrackProfileButton({ profile }: { profile: TrackedProfile }) {
  const auth = useStatsConnectAuth();
  const tracking = useStatsConnectProfileTracking();
  const { t } = useI18n();
  const [trackPending, setTrackPending] = useState(false);
  const [trackError, setTrackError] = useState(false);
  const cleanTag = profile.tag.replace(/^#/, "").toUpperCase();
  const tracked = tracking.isTracked("brawl-stars", cleanTag);

  async function toggleTracking() {
    if (trackPending || tracking.status === "loading") return;
    setTrackPending(true);
    setTrackError(false);
    try {
      if (!tracking.authenticated) {
        await auth.signIn();
      } else if (tracked) {
        await tracking.untrackProfile("brawl-stars", cleanTag);
      } else {
        await tracking.trackProfile({ game: "brawl-stars", tag: cleanTag, name: profile.name });
      }
    } catch {
      setTrackError(true);
    } finally {
      setTrackPending(false);
    }
  }

  if (!auth.isConfigured) return null;

  const trackLabel = trackPending
    ? t("profile.tracking")
    : tracking.status === "loading"
      ? t("common.loading")
      : !tracking.authenticated
        ? t("profile.signInToTrack")
        : tracked
          ? t("profile.tracked")
          : t("profile.track");

  return (
    <span className="relative inline-flex">
      <Button
        variant={tracked ? "secondary" : "primary"}
        onClick={toggleTracking}
        disabled={trackPending || tracking.status === "loading"}
        aria-pressed={tracked}
        aria-busy={trackPending}
        aria-describedby={trackError ? "profile-tracking-error" : undefined}
        icon={trackPending ? <LoaderCircle className="motion-safe:animate-spin" /> : tracked ? <BookmarkCheck /> : <Bookmark />}
      >
        {trackLabel}
      </Button>
      {trackError ? (
        <span id="profile-tracking-error" role="alert" className="absolute top-full right-0 mt-1 w-max max-w-64 text-sm text-negative">
          {t("profile.trackError")}
        </span>
      ) : null}
    </span>
  );
}

/** Share or copy the current profile link. */
export function ShareProfileButton({ profile }: { profile: TrackedProfile }) {
  const { t, number } = useI18n();
  const [shareLabel, setShareLabel] = useState<string | null>(null);
  const cleanTag = profile.tag.replace(/^#/, "").toUpperCase();

  async function share() {
    try {
      const result = await shareContent({
        title: `${profile.name} · StatsConnect Brawl Stars statistics`,
        text: typeof profile.trophies === "number"
          ? t("profile.shareText", { name: profile.name, tag: cleanTag, trophies: number(profile.trophies) })
          : `${profile.name} (#${cleanTag})`,
        url: window.location.href,
      });
      setShareLabel(result === "copied" ? t("profile.linkCopied") : t("profile.shared"));
      window.setTimeout(() => setShareLabel(null), 1800);
    } catch {
      setShareLabel(t("profile.notShared"));
    }
  }

  return (
    <Button variant="secondary" onClick={share} icon={<Share2 />}>
      {shareLabel || t("common.share")}
    </Button>
  );
}
