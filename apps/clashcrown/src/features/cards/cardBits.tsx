import { rarityImage } from "@/lib/clash/assets";
import { publicAsset } from "@/lib/publicAsset";

/**
 * Rarity as the in-game rarity icon plus its name. The icon carries the
 * game-content colour, so the shell never needs a rarity colour literal.
 */
export function RarityLabel({ rarity, suffix }: { rarity: string; suffix?: string }) {
  const icon = rarityImage(rarity);
  return (
    <span className="cr-inline-icon">
      {icon ? <img src={publicAsset(icon)} alt="" width={14} height={14} decoding="async" /> : null}
      {rarity}{suffix ? ` ${suffix}` : null}
    </span>
  );
}

/** Elixir cost with the elixir drop icon. */
export function ElixirLabel({ elixir, suffix = "Elixir" }: { elixir: number; suffix?: string }) {
  return (
    <span className="cr-inline-icon">
      <img src={publicAsset("/images/ui-icons/elixir.png")} alt="" width={12} height={14} decoding="async" />
      <span className="sc-num">{elixir || "?"}</span>{suffix ? ` ${suffix}` : null}
    </span>
  );
}
