import type { GameId } from "@statsconnect/site-theme";
import type { ReactNode } from "react";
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
  /** Section links: Players · Meta · Decks. */
  links?: readonly { label: ReactNode; href: string }[];
  icon?: EntityIcon;
};

export type HubHomeProps = {
  /** h1, e.g. "One hub for your game stats". */
  title: ReactNode;
  tagline?: ReactNode;
  /** Search slot (Omnisearch). */
  search?: ReactNode;
  /** Hub hero art from `seasonArt.hub` (decorative). */
  heroArt: { wide?: string; mobile?: string };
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
          {heroArt.mobile ? <source media="(max-width: 639px)" srcSet={heroArt.mobile} /> : null}
          {heroArt.wide ? <img src={heroArt.wide} alt="" fetchPriority="high" decoding="async" /> : null}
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
          <ul className="sc-hub__tiles">
            {games.map((tile) => (
              <li key={tile.game} data-game={tile.game} className="sc-tile">
                <div className="sc-tile__art" aria-hidden="true" />
                <div className="sc-tile__body">
                  <h3 className="sc-tile__title">
                    <SiteUiLink href={tile.href} className="sc-tile__link">
                      {tile.icon ? (
                        <span className="sc-tile__icon" aria-hidden="true">
                          {typeof tile.icon === "string" ? <img src={tile.icon} alt="" width={28} height={28} /> : tile.icon}
                        </span>
                      ) : null}
                      {tile.label}
                    </SiteUiLink>
                  </h3>
                  {tile.seasonLabel ? <p className="sc-tile__season">{tile.seasonLabel}</p> : <p className="sc-tile__season sc-tile__season--css" />}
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
            {placeholderTile ? <li className="sc-tile sc-tile--placeholder">{placeholderTile}</li> : null}
          </ul>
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
