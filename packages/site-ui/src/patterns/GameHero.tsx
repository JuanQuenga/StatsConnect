import type { ElementType, ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";
import { EntityChip, type EntityIcon } from "../primitives/Entity.tsx";

export type SearchContext = {
  label: ReactNode;
  /** Link to the context (e.g. Players / Clans search), or omit and handle `onSelect`. */
  href?: string;
  active?: boolean;
  onSelect?: () => void;
};

export type HeroRecent = { label: ReactNode; href: string; icon?: EntityIcon };

export type GameHeroArtSource = Readonly<{
  src: string;
  srcSet?: string;
  avifSrcSet?: string;
}>;

export type GameHeroProps = {
  /** The page's h1 text, e.g. "Clash Royale stats". Display-xl, uppercase. */
  title: ReactNode;
  tagline?: ReactNode;
  /** Season label. Default: `--game-season-label` from the skins stylesheet. */
  seasonLabel?: ReactNode;
  /** Wordmark (the only place a game font is used in page content). Optional image or text. */
  wordmark?: ReactNode;
  /**
   * Optional responsive hero art rendered via `<picture>` with `fetchPriority="high"`
   * so the LCP image is discoverable. Omit to fall back to the CSS `--game-art-hero` tokens.
   */
  heroArt?: Readonly<{
    base?: GameHeroArtSource;
    subject?: GameHeroArtSource;
  }>;
  /** Search box slot (Omnisearch from `@statsconnect/site-nav`). */
  search?: ReactNode;
  /** Search scope chips under the box: Players, Clans… */
  searchContexts?: readonly SearchContext[];
  /** Recent profiles from the Personalization Store. */
  recent?: readonly HeroRecent[];
  recentLabel?: ReactNode;
  /** Left column under the hero: featured meta StatCards. */
  featured?: ReactNode;
  /** Right column under the hero: `<HeroNews>`. */
  news?: ReactNode;
  headingLevel?: 1 | 2;
  className?: string;
};

/**
 * The Game Landing hero, identical for every game. Fixed 360px (280px on
 * mobile); art from `--game-art-hero` at `--game-art-hero-focus`, a bg-0 scrim
 * over the left 45%, ambient accent tint. Art is a CSS background, so it is
 * decorative by construction.
 */
export function GameHero({
  title,
  tagline,
  seasonLabel,
  wordmark,
  heroArt,
  search,
  searchContexts,
  recent,
  recentLabel = "Recent",
  featured,
  news,
  headingLevel = 1,
  className,
}: GameHeroProps) {
  const Heading = `h${headingLevel}` as ElementType;
  const hasExplicitArt = Boolean(heroArt?.base || heroArt?.subject);
  return (
    <div className={cx("sc-game-hero", className)}>
      <div className="sc-hero">
        {hasExplicitArt ? (
          <div className="sc-hero__art sc-hero__art--img" aria-hidden="true">
            {heroArt?.base ? (
              <picture className="sc-hero__layer">
                {heroArt.base.avifSrcSet ? (
                  <source type="image/avif" srcSet={heroArt.base.avifSrcSet} sizes="(min-width: 1280px) 900px, 70vw" />
                ) : null}
                <img
                  src={heroArt.base.src}
                  srcSet={heroArt.base.srcSet}
                  sizes="(min-width: 1280px) 900px, 70vw"
                  alt=""
                  fetchPriority="high"
                  decoding="async"
                />
              </picture>
            ) : null}
            {heroArt?.subject ? (
              <picture className="sc-hero__layer">
                {heroArt.subject.avifSrcSet ? (
                  <source type="image/avif" srcSet={heroArt.subject.avifSrcSet} sizes="(min-width: 1280px) 640px, 70vw" />
                ) : null}
                <img
                  src={heroArt.subject.src}
                  srcSet={heroArt.subject.srcSet}
                  sizes="(min-width: 1280px) 640px, 70vw"
                  alt=""
                  fetchPriority="high"
                  decoding="async"
                />
              </picture>
            ) : null}
          </div>
        ) : (
          <div className="sc-hero__art" aria-hidden="true" />
        )}
        <div className="sc-hero__scrim" aria-hidden="true" />
        <div className="sc-hero__content">
          <p className="sc-hero__eyebrow">
            {wordmark ? <span className="sc-hero__wordmark">{wordmark}</span> : null}
            {seasonLabel ? <span className="sc-hero__season">{seasonLabel}</span> : <span className="sc-hero__season sc-hero__season--css" />}
          </p>
          <Heading className="sc-hero__title">{title}</Heading>
          {tagline ? <p className="sc-hero__tagline">{tagline}</p> : null}
          {search ? <div className="sc-hero__search">{search}</div> : null}
          {searchContexts?.length || recent?.length ? (
            <div className="sc-hero__context">
              {searchContexts?.length ? (
                <ul className="sc-hero__scopes">
                  {searchContexts.map((context, index) => (
                    <li key={index}>
                      {context.href ? (
                        <SiteUiLink href={context.href} className="sc-scope" aria-current={context.active ? "true" : undefined}>
                          {context.label}
                        </SiteUiLink>
                      ) : (
                        <button type="button" className="sc-scope" aria-pressed={context.active ?? false} onClick={context.onSelect}>
                          {context.label}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
              {recent?.length ? (
                <div className="sc-hero__recent">
                  <span className="sc-hero__recent-label">{recentLabel}</span>
                  {recent.map((item) => (
                    <EntityChip key={item.href} name={item.label} href={item.href} icon={item.icon} />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {featured || news ? (
        <div className={cx("sc-game-hero__below", !(featured && news) && "sc-game-hero__below--single")}>
          {featured ? <div className="sc-game-hero__featured">{featured}</div> : null}
          {news ? <div className="sc-game-hero__news">{news}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
