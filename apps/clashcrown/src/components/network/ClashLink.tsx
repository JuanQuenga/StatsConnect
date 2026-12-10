import { Link } from "@tanstack/react-router";
import type { SiteUiLinkComponent } from "@statsconnect/site-ui";

/**
 * site-ui's link adapter for the Clash Royale router. site-ui passes plain
 * hrefs ("/players/ABC", "/leaderboards?view=clans"); TanStack's `Link` takes
 * the path and search separately and adds the Game Site base path itself.
 */
export const ClashLink: SiteUiLinkComponent = ({ href, ...props }) => {
  const url = new URL(href, "https://clash.invalid");
  const search = url.search ? Object.fromEntries(url.searchParams) : undefined;
  const hash = url.hash ? url.hash.slice(1) : undefined;
  // site-ui owns `aria-current`; TanStack's own active state is exact-match
  // only, so a parent path (Overview) never reads as current on a child route.
  return <Link to={url.pathname as never} search={search as never} hash={hash} activeOptions={{ exact: true, includeSearch: true }} {...props} />;
};
