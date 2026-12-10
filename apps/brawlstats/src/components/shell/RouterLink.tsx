import { Link } from "@tanstack/react-router";
import type { SiteUiLinkProps } from "@statsconnect/site-ui";

/**
 * Splits an internal href into the router's `to` and typed `search`. Profile
 * links such as `/players?tag=…` and `/clubs?tag=…` carry their state in the
 * query string; the router takes it as search params.
 */
function routerTarget(href: string) {
  const queryStart = href.indexOf("?");
  const to = queryStart === -1 ? href : href.slice(0, queryStart);
  const search = queryStart === -1 ? undefined : Object.fromEntries(new URLSearchParams(href.slice(queryStart + 1)));
  return { to, search };
}

/** site-ui's link component (`SiteUiLinkProvider`). In-page anchors stay plain anchors. */
export function RouterLink({ href, children, ...props }: SiteUiLinkProps) {
  if (href.startsWith("#")) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  }
  const { to, search } = routerTarget(href);
  return (
    <Link to={to as never} search={search as never} activeOptions={{ exact: true, includeSearch: true }} {...(props as object)}>
      {children}
    </Link>
  );
}

/** Builds `/players?tag=%23TAG` style hrefs for site-ui components. */
export function profileHref(path: "/players" | "/clubs", tag: string): string {
  return `${path}?${new URLSearchParams({ tag }).toString()}`;
}
