import { Link } from "@tanstack/react-router";
import { isUnreportedCard } from "@/lib/clash/assets";
import { cardSlug } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import { CardImage } from "./CardImage";

export type DeckStripProps = {
  cards: readonly Card[];
  /** Accessible name of the group, e.g. "Current deck". */
  label: string;
  /** Card IDs played as Evolutions (meta decks carry these separately). */
  evolutionIds?: readonly number[];
  /** Tower Troop, shown after the eight cards. */
  tower?: Card;
  /** `sm` 28px-wide cards for table rows, `md` for cards and panels. */
  size?: "sm" | "md";
  /** Link each card to its card report. Default true. */
  linkCards?: boolean;
  priority?: boolean;
  className?: string;
};

/**
 * Eight cards in one compact row: the deck cell used by meta tables, battle
 * rows and profile panels. Never wraps; the cards scale with the row.
 */
export function DeckStrip({ cards, label, evolutionIds = [], tower, size = "md", linkCards = true, priority = false, className }: DeckStripProps) {
  const evolved = new Set(evolutionIds);
  const slots = tower ? [...cards, tower] : cards;
  return (
    <ul className={["cr-deck", `cr-deck--${size}`, tower ? "cr-deck--tower" : "", className].filter(Boolean).join(" ")} aria-label={label}>
      {slots.map((card, index) => {
        const isTower = tower !== undefined && index === cards.length;
        if (isUnreportedCard(card)) {
          return (
            <li key={`unreported-${index}`} className="cr-deck__slot cr-deck__slot--unknown" title="Supercell's profile data left this card out.">
              <span aria-hidden="true">?</span>
              <span className="sc-visually-hidden">Card not reported</span>
            </li>
          );
        }
        const evolve = typeof card.id === "number" && evolved.has(card.id);
        const name = isTower ? `Tower Troop: ${card.name}` : evolve ? `${card.name} (Evolution)` : card.variant ? `${card.name} (${card.variant})` : card.name;
        const art = <CardImage card={card} evolve={evolve} priority={priority} />;
        return (
          <li key={`${card.id ?? card.name}-${index}`} className={isTower ? "cr-deck__slot cr-deck__slot--tower" : "cr-deck__slot"} title={name}>
            {linkCards ? (
              <Link to="/cards/$slug" params={{ slug: cardSlug(card.name) }} aria-label={name} className="cr-deck__link">{art}</Link>
            ) : art}
          </li>
        );
      })}
    </ul>
  );
}

/** Average elixir of the reported cards, or undefined when none are known. */
export function deckElixir(cards: readonly Card[]): number | undefined {
  const known = cards.filter((card) => !isUnreportedCard(card) && card.elixir > 0);
  return known.length ? known.reduce((total, card) => total + card.elixir, 0) / known.length : undefined;
}
