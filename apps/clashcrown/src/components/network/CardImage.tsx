import { useEffect, useState } from "react";
import { UNKNOWN_CARD_IMAGE, highestAvailableCardArt, selectCardArt, vendoredCardImage } from "@/lib/clash/assets";
import type { Card } from "@/lib/clash/domain";
import { publicAsset } from "@/lib/publicAsset";

/**
 * An image that walks a list of fallbacks on error. Supercell's CDN sometimes
 * 404s for a newly released card or badge; without a fallback the browser
 * would show the alt text in the middle of a grid.
 */
export function FallbackImage({ sources, alt, width, height, className, priority = false }: {
  sources: readonly (string | undefined)[];
  alt: string;
  width: number;
  height: number;
  className?: string;
  priority?: boolean;
}) {
  const list = sources.filter((source): source is string => Boolean(source)).filter((source, index, all) => all.indexOf(source) === index);
  const first = list[0] ?? UNKNOWN_CARD_IMAGE;
  const [source, setSource] = useState(first);
  useEffect(() => setSource(first), [first]);
  return (
    <img
      className={className}
      src={publicAsset(source)}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      onError={() => {
        const next = list[list.indexOf(source) + 1];
        if (next) setSource(next);
      }}
    />
  );
}

/** Card portrait (Evolution/Hero art when the card is played that way), with CDN → vendored → unknown fallbacks. */
export function CardImage({ card, evolve = false, portrait = "active", className, priority }: {
  card: Pick<Card, "name" | "image" | "evolutionImage" | "heroImage" | "variant">;
  evolve?: boolean;
  portrait?: "active" | "highest";
  className?: string;
  priority?: boolean;
}) {
  const art = evolve
    ? { src: card.evolutionImage ?? card.image, variant: "Evolution" as const }
    : portrait === "highest"
      ? { src: highestAvailableCardArt(card), variant: card.heroImage ? ("Hero" as const) : card.evolutionImage ? ("Evolution" as const) : undefined }
      : selectCardArt(card);
  const alt = art.variant ? `${card.name} (${art.variant})` : card.name;
  return (
    <FallbackImage
      className={className}
      sources={[art.src, vendoredCardImage(card.name, art.variant), vendoredCardImage(card.name), UNKNOWN_CARD_IMAGE]}
      alt={alt}
      width={150}
      height={180}
      priority={priority}
    />
  );
}
