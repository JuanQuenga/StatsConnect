import { createContext, useContext, type AnchorHTMLAttributes, type ComponentType, type ReactNode } from "react";

/**
 * Props every site-ui link passes to the app's link component. Mirrors
 * `SiteNavigationLinkAdapterProps` in `@statsconnect/site-nav`, plus the
 * anchor attributes site-ui needs (aria-current, aria-label, target…).
 */
export type SiteUiLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "children"> & {
  href: string;
  children?: ReactNode;
};

export type SiteUiLinkComponent = ComponentType<SiteUiLinkProps>;

/** The default: a plain anchor. */
export function DefaultLink({ children, ...props }: SiteUiLinkProps) {
  return <a {...props}>{children}</a>;
}

const LinkContext = createContext<SiteUiLinkComponent>(DefaultLink);

/**
 * Routes every internal site-ui link through the app's router. Mount once
 * near the root:
 *
 * ```tsx
 * const RouterLink: SiteUiLinkComponent = ({ href, ...props }) => <Link to={href as never} {...props} />;
 * <SiteUiLinkProvider component={RouterLink}>…</SiteUiLinkProvider>
 * ```
 *
 * Without a provider, links are plain `<a href>` (full document loads).
 */
export function SiteUiLinkProvider({ component, children }: { component: SiteUiLinkComponent; children: ReactNode }) {
  return <LinkContext.Provider value={component}>{children}</LinkContext.Provider>;
}

/** True for hrefs the router must not handle: other origins, mailto:, tel:, protocol-relative. */
export function isExternalHref(href: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href);
}

/**
 * The one link site-ui renders. Internal hrefs go through the provided
 * component; external ones are plain anchors (with `rel="noreferrer noopener"`
 * when opened in a new tab).
 */
export function SiteUiLink({ href, ...props }: SiteUiLinkProps) {
  const Component = useContext(LinkContext);
  if (isExternalHref(href)) {
    const rel = props.target === "_blank" ? (props.rel ?? "noreferrer noopener") : props.rel;
    return <DefaultLink href={href} {...props} rel={rel} />;
  }
  return <Component href={href} {...props} />;
}
