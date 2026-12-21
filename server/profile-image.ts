import { createPlayerShareImage } from "../apps/clashcrown/src/lib/sharePlayerImage.ts";
import { createBrawlProfileCard } from "../apps/brawlstats/src/lib/profile-card.ts";
import { brawlCardNumberFormat, brawlCardTranslator } from "../shared/profile-image-render.ts";
import type { LoadedProfile } from "./profile-data.ts";
import { nativeProfileImageRuntime } from "./profile-image-runtime.ts";

export async function renderProfileImage(profile: LoadedProfile): Promise<Blob> {
  if (profile.game === "cr") return createPlayerShareImage(profile.player, nativeProfileImageRuntime("cr"));
  const canvas = await createBrawlProfileCard({
    player: profile.player,
    analytics: profile.analytics,
    t: brawlCardTranslator,
    number: brawlCardNumberFormat,
  }, nativeProfileImageRuntime("bs"));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Profile image could not be encoded")), "image/png");
  });
}
