import { Check, Star, UserRoundPlus } from "lucide-react";
import { usePersonalization, type ProfileInput } from "./PersonalizationProvider";
import styles from "./Personalization.module.css";

/**
 * Legacy-frame "Save to dashboard" controls (clan profile). The Network Shell
 * routes use `SavedProfiles` (src/features/home) and `TrackProfileButton`.
 */
export function DashboardSaveControls({ profile }: { profile: ProfileInput }) {
  const personalization = usePersonalization();
  const tracked = personalization.profiles.find((candidate) => key(candidate) === key(profile));
  return (
    <div className={styles.trackingControls} aria-label="Dashboard save controls">
      <button type="button" aria-pressed={Boolean(tracked)} onClick={() => void (tracked ? personalization.untrack(profile.kind, profile.tag) : personalization.track(profile))}>
        {tracked ? <Check size={16} /> : <UserRoundPlus size={16} />}{tracked ? "Saved to dashboard" : "Save to dashboard"}
      </button>
      {profile.kind === "players" && tracked ? (
        <button type="button" aria-pressed={tracked.isDefault} onClick={() => void personalization.setDefault(tracked.isDefault ? null : tracked.tag)}>
          <Star size={16} fill={tracked.isDefault ? "currentColor" : "none"} />{tracked.isDefault ? "Default player" : "Make default"}
        </button>
      ) : null}
      <span>{personalization.status === "synced" ? "Dashboard synced" : "On this device"}</span>
    </div>
  );
}

function key(profile: Pick<ProfileInput, "kind" | "tag">) {
  return `${profile.kind}:${profile.tag.replace(/^#/, "").toUpperCase()}`;
}
