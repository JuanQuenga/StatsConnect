import { skins, type GameId } from "@statsconnect/site-theme";
import type { ElementType, ReactNode } from "react";
import { bem, cx } from "../lib/cx.ts";
import { SiteUiLink } from "../lib/link.tsx";
import { Avatar, type EntityIcon } from "../primitives/Entity.tsx";
import { StatCard, StatGrid, type StatCardProps } from "../primitives/StatCard.tsx";
import { TabNav, type TabNavItem } from "../primitives/Tabs.tsx";

export type EntityNames = Readonly<{ player: string; group: string }>;

/** The skin's entity names for a game ("Clan" vs "Club"), or null for the Hub. */
export function entityNamesFor(game: GameId): EntityNames | null {
  return skins[game].entityNames;
}

export type PlayerHeaderGroup = {
  name: ReactNode;
  href?: string;
  icon?: EntityIcon;
};

export type PlayerHeaderProps = {
  name: ReactNode;
  /** Player tag including `#`. */
  tag?: ReactNode;
  /** Image URL or a node (e.g. an `<Avatar>`). Decorative. */
  avatar?: string | ReactNode;
  /** Used to label the group link from the skin's `entityNames`. */
  game?: GameId;
  /** Overrides the skin's entity names. */
  entityNames?: EntityNames;
  /** Clan or club. */
  group?: PlayerHeaderGroup;
  /** Extra identity facts after the tag and group: "Arena 23", "updated 2m ago". */
  meta?: readonly ReactNode[];
  /** Up to six stats; extra entries are ignored. The first may use `size: "xl"`. */
  stats?: readonly StatCardProps[];
  /** Route tabs under the stats (Overview, Battles, Decks…). */
  tabs?: readonly TabNavItem[];
  tabsLabel?: string;
  /** Profile Tracking button. Always first, in the same place on every game. */
  trackAction?: ReactNode;
  refreshAction?: ReactNode;
  shareAction?: ReactNode;
  /** Badges next to the name (e.g. "Verified", "Stale"). */
  badges?: ReactNode;
  /** Compact row for lists (Hub "your profiles"): 40px avatar, title-size name, up to three stats, no tabs. */
  compact?: boolean;
  /** Link for the whole compact row's name. */
  href?: string;
  /**
   * Heading level of the name. Default 1 (2 when compact). `"none"` renders
   * the name as a paragraph, for a profile sub-page whose own title is the h1.
   */
  headingLevel?: 1 | 2 | 3 | "none";
  className?: string;
};

/**
 * Profile header: 2px accent top line and 10% ambient tint (the only game
 * colour on a profile page), avatar, name in display-lg, tag/group/meta line,
 * Track/Refresh/Share actions, up to six StatCards, then route tabs.
 */
export function PlayerHeader({
  name,
  tag,
  avatar,
  game,
  entityNames,
  group,
  meta = [],
  stats = [],
  tabs,
  tabsLabel = "Profile sections",
  trackAction,
  refreshAction,
  shareAction,
  badges,
  compact = false,
  href,
  headingLevel,
  className,
}: PlayerHeaderProps) {
  const names = entityNames ?? (game ? entityNamesFor(game) : null);
  const Heading = (headingLevel === "none" ? "p" : `h${headingLevel ?? (compact ? 2 : 1)}`) as ElementType;
  const shownStats = stats.slice(0, compact ? 3 : 6);
  const avatarNode = typeof avatar === "string" ? <Avatar src={avatar} /> : avatar;
  const actions = [trackAction, refreshAction, shareAction].filter(Boolean);
  const facts: ReactNode[] = [];
  if (tag) facts.push(<span key="tag" className="sc-player__tag sc-num">{tag}</span>);
  if (group) {
    const label = names?.group;
    const groupBody = (
      <>
        {group.icon ? (
          <span className="sc-player__group-icon" aria-hidden="true">
            {typeof group.icon === "string" ? <img src={group.icon} alt="" width={16} height={16} /> : group.icon}
          </span>
        ) : null}
        {label ? <span className="sc-visually-hidden">{label}: </span> : null}
        {group.name}
      </>
    );
    facts.push(
      group.href ? (
        <SiteUiLink key="group" href={group.href} className="sc-player__group sc-link" title={label}>
          {groupBody}
        </SiteUiLink>
      ) : (
        <span key="group" className="sc-player__group">{groupBody}</span>
      ),
    );
  }
  meta.forEach((item, index) => facts.push(<span key={`meta-${index}`}>{item}</span>));

  return (
    <header className={cx(bem("sc-player", { compact }), className)}>
      <div className="sc-player__identity">
        {avatarNode ? <div className="sc-player__avatar">{avatarNode}</div> : null}
        <div className="sc-player__names">
          <div className="sc-player__title-row">
            <Heading className="sc-player__name">
              {href ? (
                <SiteUiLink href={href} className="sc-link-quiet">
                  {name}
                </SiteUiLink>
              ) : (
                name
              )}
            </Heading>
            {badges ? <span className="sc-player__badges">{badges}</span> : null}
          </div>
          {facts.length ? (
            <p className="sc-player__facts">
              {facts.map((fact, index) => (
                <span key={index} className="sc-player__fact">
                  {fact}
                </span>
              ))}
            </p>
          ) : null}
        </div>
        {actions.length ? <div className="sc-player__actions">{actions.map((action, index) => <span key={index}>{action}</span>)}</div> : null}
      </div>
      {shownStats.length ? (
        <StatGrid className="sc-player__stats" columns={compact ? shownStats.length : Math.max(shownStats.length, 4)} density={compact ? "compact" : "md"}>
          {shownStats.map((stat, index) => (
            <StatCard key={index} {...stat} />
          ))}
        </StatGrid>
      ) : null}
      {tabs && tabs.length && !compact ? <TabNav className="sc-player__tabs" items={tabs} label={tabsLabel} /> : null}
    </header>
  );
}
