import { useState } from "react";
import { Bookmark, BookmarkCheck, Download, LoaderCircle, RefreshCcw, Share2 } from "lucide-react";
import { useStatsConnectAuth, useStatsConnectProfileTracking } from "@statsconnect/auth";
import { recordCommunitySuccess } from "@statsconnect/monetization";
import { Button } from "@statsconnect/site-ui";
import type { Player } from "@/lib/clash/domain";
import { useI18n } from "@/lib/i18n";
import { createPlayerShareImage, playerShareFileName } from "@/lib/sharePlayerImage";

/**
 * Track Profile: the shared account-backed Profile Tracking contract, in
 * PlayerHeader's `trackAction` slot (the same place on every game). Renders
 * nothing when no account provider is configured.
 */
export function TrackProfileButton({ profile }: { profile: { tag: string; name: string } }) {
  const auth = useStatsConnectAuth();
  const tracking = useStatsConnectProfileTracking();
  const { t } = useI18n();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tag = profile.tag.replace(/^#/, "").toUpperCase();
  const tracked = tracking.isTracked("clash-royale", tag);
  const loading = tracking.status === "loading";
  const authenticated = tracking.authenticated && Boolean(auth.account);

  async function toggle() {
    if (pending || loading) return;
    setError(null);
    setPending(true);
    try {
      if (!authenticated) await auth.signIn();
      else if (tracked) await tracking.untrackProfile("clash-royale", tag);
      else await tracking.trackProfile({ game: "clash-royale", tag, name: profile.name });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("profile.trackError"));
    } finally {
      setPending(false);
    }
  }

  if (!auth.isConfigured) return null;
  const label = pending
    ? t("profile.tracking")
    : loading
      ? t("common.loading")
      : !authenticated
        ? t("profile.signInToTrack")
        : tracked
          ? t("profile.tracked")
          : t("profile.track");

  return (
    <span className="cr-action">
      <Button
        variant={tracked ? "secondary" : "primary"}
        onClick={() => void toggle()}
        disabled={pending || loading}
        aria-pressed={tracked}
        aria-busy={pending || loading}
        aria-describedby={error ? "cr-tracking-error" : undefined}
        icon={pending ? <LoaderCircle className="cr-spin" /> : tracked ? <BookmarkCheck /> : <Bookmark />}
      >
        {label}
      </Button>
      {error ? <span id="cr-tracking-error" role="alert" className="cr-action__message cr-action__message--error">{error}</span> : null}
    </span>
  );
}

export function RefreshProfileButton({ onRefresh, refreshing }: { onRefresh: () => void; refreshing: boolean }) {
  const { t } = useI18n();
  return (
    <Button onClick={onRefresh} disabled={refreshing} aria-busy={refreshing} icon={<RefreshCcw className={refreshing ? "cr-spin" : undefined} />}>
      {refreshing ? t("common.refreshing") : t("common.refresh")}
    </Button>
  );
}

function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  const file = new File([new Blob(["test"], { type: "image/png" })], "snapshot.png", { type: "image/png" });
  return navigator.canShare({ files: [file] });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Share (or download) the profile snapshot image rendered by `sharePlayerImage`. */
export function ShareProfileButton({ player }: { player: Player }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const nativeShare = canShareFiles();

  async function run() {
    setBusy(true);
    setMessage("");
    try {
      const blob = await createPlayerShareImage(player);
      const filename = playerShareFileName(player);
      if (nativeShare) {
        await navigator.share({
          title: `${player.name} · StatsConnect Clash Royale statistics`,
          text: `${player.name}'s Clash Royale profile and current deck`,
          files: [new File([blob], filename, { type: "image/png" })],
        });
        setMessage(t("profile.shareOpened"));
      } else {
        downloadBlob(blob, filename);
        setMessage(t("profile.imageDownloaded"));
      }
      recordCommunitySuccess();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage(error instanceof Error ? error.message : t("profile.imageFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="cr-action">
      <Button onClick={() => void run()} disabled={busy} aria-busy={busy} icon={busy ? <LoaderCircle className="cr-spin" /> : nativeShare ? <Share2 /> : <Download />}>
        {busy ? t("profile.creatingImage") : nativeShare ? t("profile.shareImage") : t("profile.downloadImage")}
      </Button>
      {message ? <span className="cr-action__message" role="status" aria-live="polite">{message}</span> : null}
    </span>
  );
}
