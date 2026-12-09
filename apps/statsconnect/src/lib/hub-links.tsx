import { Link } from "@tanstack/react-router";
import { gameSites, type GameSiteId } from "@statsconnect/site-theme/games";
import { gameDestinationHref, gameSiteHref } from "@statsconnect/site-nav";
import type { SiteUiLinkComponent } from "@statsconnect/site-ui";
import { handleGameDestinationClick } from "./application-navigation";

const gamePrefixes: readonly string[] = gameSites.map((game) => game.routePrefix);

/** True for a same-origin Game Site path (`/bs/…`, `/cr/…`), which the Hub router does not own. */
function isGameSitePath(href: string): boolean {
  return gamePrefixes.some((prefix) => href === prefix || href.startsWith(`${prefix}/`) || href.startsWith(`${prefix}?`));
}

/** Same-origin URLs become paths so site-ui routes them internally; other origins stay absolute. */
function localHref(url: string): string {
  const parsed = new URL(url, window.location.href);
  return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
}

/**
 * A Game Destination as a site-ui href: the canonical game host in production
 * (a plain document load), a `/bs` or `/cr` path on previews and local hosts.
 */
export function gameHref(game: GameSiteId, tag?: string): string {
  return localHref(gameDestinationHref(game, tag, window.location.origin));
}

/**
 * The Hub's `SiteUiLinkProvider` component. Hub routes go through TanStack
 * Router; Game Site paths go through the application shell (in-place switch
 * when it is mounted, a document load otherwise).
 */
export const HubLink: SiteUiLinkComponent = ({ href, onClick, ...props }) => {
  if (isGameSitePath(href)) {
    return (
      <a
        href={href}
        {...props}
        onClick={(event) => {
          onClick?.(event);
          handleGameDestinationClick(event, href);
        }}
      />
    );
  }
  return <Link to={href as never} onClick={onClick} {...props} />;
};

/** A Game Site page by its in-app path (`/players`, `/meta`), as a site-ui href. */
export function gameSectionHref(game: GameSiteId, path: string): string {
  return localHref(gameSiteHref(game, path, window.location.origin));
}
