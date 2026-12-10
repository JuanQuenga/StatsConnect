import { useState } from "react";
import { NO_CLAN_BADGE_IMAGE } from "@/lib/clash/assets";
import { publicAsset } from "@/lib/publicAsset";

/** 24px clan badge for an Entity cell; falls back to the no-clan badge when the image is missing. */
export function ClanBadgeIcon({ src }: { src?: string }) {
  const [source, setSource] = useState(src || NO_CLAN_BADGE_IMAGE);
  return <img src={publicAsset(source)} alt="" width={24} height={24} loading="lazy" onError={() => source !== NO_CLAN_BADGE_IMAGE && setSource(NO_CLAN_BADGE_IMAGE)} />;
}
