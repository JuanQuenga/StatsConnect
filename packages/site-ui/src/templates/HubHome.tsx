import type { GameId } from "@statsconnect/site-theme";
import type { ElementType, ReactNode } from "react";
import { cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";
import { EntityChip, type EntityIcon } from "../primitives/Entity.tsx";
import { Page, SectionHeader } from "./SiteFrame.tsx";

export type HubTrackedProfile = {
  label: ReactNode;
  href: string;
  /** Sets the chip's `data-game`, so its icon border picks up that game's accent. */
  game: GameId;
  icon?: EntityIcon;
  /** Short game label shown after the name, e.g. "CR". */
  gameLabel?: ReactNode;
};

export type HubGameTile = {
  game: GameId;
  label: ReactNode;
  href: string;
  /** Default: `--game-season-label`. */
  seasonLabel?: ReactNode;
  /** One line under the season label: what the game's site covers. */
  description?: ReactNode;
  /** Section links: Players · Meta · Decks. */
  links?: readonly { label: ReactNode; href: string }[];
  icon?: EntityIcon;
  /** Optional scene image URL rendered lazily instead of an eager CSS background. */
  sceneArt?: string;
};

export type HubHomeProps = {
  /** h1, e.g. "One hub for your game stats". */
  title: ReactNode;
  tagline?: ReactNode;
  /** Search slot (Omnisearch). */
  search?: ReactNode;
  /** Hub hero art from `seasonArt.hub` (decorative). */
  heroArt: {
    wide?: string;
    wideSrcSet?: string;
    wideAvifSrcSet?: string;
    mobile?: string;
    mobileSrcSet?: string;
    mobileAvifSrcSet?: string;
  };
  trackedLabel?: ReactNode;
  tracked?: readonly HubTrackedProfile[];
  connect?: { label: ReactNode; href: string };
  gamesHeading?: ReactNode;
  games: readonly HubGameTile[];
  /** Dashed "next game" slot. */
  placeholderTile?: ReactNode;
  yourProfilesHeading?: ReactNode;
  /** Compact PlayerHeaders, or a sign-in prompt. */
  yourProfiles?: ReactNode;
  liveHeading?: ReactNode;
  /** Top deck today, best map now, news. */
  live?: ReactNode;
  className?: string;
};

/**
 * Hub homepage: hero with hero-wide/hero-mobile art (`<picture>`, `alt=""`),
 * search and tracked-profile chips; a uniform grid of game tiles, each tinted
 * by its own `data-game` and showing `--game-art-scene`; then "your profiles"
 * and "live across the network" columns.
 */
export function HubHome({
  title,
  tagline,
  search,
  heroArt,
  trackedLabel = "Tracked",
  tracked = [],
  connect,
  gamesHeading = "Games",
  games,
  placeholderTile,
  yourProfilesHeading = "Your profiles",
  yourProfiles,
  liveHeading = "Live across the network",
  live,
  className,
}: HubHomeProps) {
  return (
    <Page className={cx("sc-hub", className)}>
      <section className="sc-hero sc-hero--hub" aria-labelledby="sc-hub-title">
        <picture className="sc-hero__picture" aria-hidden="true">
          {heroArt.mobileAvifSrcSet ? (
            <source media="(max-width: 639px)" type="image/avif" srcSet={heroArt.mobileAvifSrcSet} sizes="100vw" />
          ) : null}
          {heroArt.mobile || heroArt.mobileSrcSet ? (
            <source
              media="(max-width: 639px)"
              srcSet={heroArt.mobileSrcSet ?? heroArt.mobile}
              sizes={heroArt.mobileSrcSet ? "100vw" : undefined}
            />
          ) : null}
          {heroArt.wideAvifSrcSet ? (
            <source type="image/avif" srcSet={heroArt.wideAvifSrcSet} sizes="(min-width: 1280px) 1280px, 100vw" />
          ) : null}
          {heroArt.wide ? (
            <img
              src={heroArt.wide}
              srcSet={heroArt.wideSrcSet}
              sizes={heroArt.wideSrcSet ? "(min-width: 1280px) 1280px, 100vw" : undefined}
              alt=""
              fetchPriority="high"
              decoding="async"
            />
          ) : null}
        </picture>
        <div className="sc-hero__scrim" aria-hidden="true" />
        <div className="sc-hero__content">
          <h1 className="sc-hero__title" id="sc-hub-title">
            {title}
          </h1>
          {tagline ? <p className="sc-hero__tagline">{tagline}</p> : null}
          {search ? <div className="sc-hero__search">{search}</div> : null}
          {tracked.length || connect ? (
            <div className="sc-hero__recent sc-hero__recent--keep">
              <span className="sc-hero__recent-label">{trackedLabel}</span>
              {tracked.map((profile) => (
                <span key={profile.href} data-game={profile.game} className="sc-hub__tracked">
                  <EntityChip name={profile.label} href={profile.href} icon={profile.icon} meta={profile.gameLabel} />
                </span>
              ))}
              {connect ? (
                <SiteUiLink href={connect.href} className="sc-chip sc-chip--link sc-chip--add">
                  <span aria-hidden="true">+</span> {connect.label}
                </SiteUiLink>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

        <section aria-labelledby="sc-hub-games">
          <SectionHeader title={gamesHeading} id="sc-hub-games" />
          <GameTileGrid tiles={games} placeholder={placeholderTile} />
        </section>

        {yourProfiles || live ? (
          <div className="sc-hub__columns">
            {yourProfiles ? (
              <section aria-labelledby="sc-hub-profiles" className="sc-hub__column">
                <SectionHeader title={yourProfilesHeading} id="sc-hub-profiles" />
                <div className="sc-stack">{yourProfiles}</div>
              </section>
            ) : null}
            {live ? (
              <section aria-labelledby="sc-hub-live" className="sc-hub__column">
                <SectionHeader title={liveHeading} id="sc-hub-live" />
                <div className="sc-stack">{live}</div>
              </section>
            ) : null}
          </div>
        ) : null}
    </Page>
  );
}

export type GameTileGridProps = {
  tiles: readonly HubGameTile[];
  /** Dashed "next game" slot after the tiles. */
  placeholder?: ReactNode;
  /** Heading level of each tile title. Default 3 (under a section h2). */
  headingLevel?: 2 | 3;
  className?: string;
};

/**
 * The uniform game tile grid HubHome renders: one identical card per game,
 * each under its own `data-game` (accent line, ambient tint, `--game-art-scene`,
 * season label). Exported for other Hub pages, such as a game picker.
 */
export function GameTileGrid({ tiles, placeholder, headingLevel = 3, className }: GameTileGridProps) {
  const Heading = `h${headingLevel}` as ElementType;
  return (
    <ul className={cx("sc-hub__tiles", className)}>
      {tiles.map((tile) => (
        <li key={tile.game} data-game={tile.game} className="sc-tile">
          {tile.sceneArt ? (
            <div className="sc-tile__art sc-tile__art--img" aria-hidden="true">
              <img src={tile.sceneArt} alt="" loading="lazy" decoding="async" />
            </div>
          ) : (
            <div className="sc-tile__art" aria-hidden="true" />
          )}
          <div className="sc-tile__body">
            <Heading className="sc-tile__title">
              <SiteUiLink href={tile.href} className="sc-tile__link">
                {tile.icon ? (
                  <span className="sc-tile__icon" aria-hidden="true">
                    {typeof tile.icon === "string" ? <img src={tile.icon} alt="" width={28} height={28} loading="lazy" decoding="async" /> : tile.icon}
                  </span>
                ) : null}
                {tile.label}
              </SiteUiLink>
            </Heading>
            {tile.seasonLabel ? <p className="sc-tile__season">{tile.seasonLabel}</p> : <p className="sc-tile__season sc-tile__season--css" />}
            {tile.description ? <p className="sc-tile__description">{tile.description}</p> : null}
            {tile.links?.length ? (
              <ul className="sc-tile__links">
                {tile.links.map((link) => (
                  <li key={link.href}>
                    <SiteUiLink href={link.href} className="sc-tile__sublink">
                      {link.label}
                    </SiteUiLink>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      ))}
      {placeholder ? <li className="sc-tile sc-tile--placeholder">{placeholder}</li> : null}
    </ul>
  );
}
