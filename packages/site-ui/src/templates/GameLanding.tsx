import type { ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { GameHero, type GameHeroProps } from "../patterns/GameHero.tsx";
import { LinkCard } from "../primitives/Card.tsx";
import { Page, SectionHeader } from "./SiteFrame.tsx";

export type ExploreLink = { label: ReactNode; href: string; description?: ReactNode; icon?: ReactNode };

export type GameLandingProps = {
  hero: GameHeroProps;
  exploreHeading?: ReactNode;
  /** 4–6 uniform link cards: Cards, Decks, Leaderboards, Meta. */
  explore?: readonly ExploreLink[];
  /** Further sections below Explore. */
  children?: ReactNode;
  className?: string;
};

/** Game Landing: GameHero (with featured meta + news), Explore grid, then free sections. */
export function GameLanding({ hero, exploreHeading = "Explore", explore = [], children, className }: GameLandingProps) {
  return (
    <Page className={cx("sc-landing", className)}>
      <GameHero {...hero} />
      {explore.length ? (
        <section aria-labelledby="sc-landing-explore">
          <SectionHeader title={exploreHeading} id="sc-landing-explore" />
          <ul className="sc-explore">
            {explore.map((link) => (
              <li key={link.href}>
                <LinkCard href={link.href} title={link.label} description={link.description} icon={link.icon} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {children}
    </Page>
  );
}
