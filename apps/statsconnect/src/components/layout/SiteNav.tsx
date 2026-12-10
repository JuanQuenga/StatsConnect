import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  SiteNavigation,
  type SiteNavigationLinkAdapterProps,
} from "@statsconnect/site-nav";
import { useStatsConnectAuth } from "@statsconnect/auth";

const links = [
  { href: "/", label: "Lobby" },
  { href: "/connect", label: "Connect" },
  { href: "/settings/connections", label: "Settings" },
] as const;

export function StatsConnectLink({ children, className, href, onNavigate }: SiteNavigationLinkAdapterProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const active = href === "/" ? pathname === href : pathname.startsWith(href);

  return (
    <Link
      to={href}
      className={className}
      aria-current={active ? "page" : undefined}
      onClick={(event) => {
        if (event.defaultPrevented) return;
        event.preventDefault();
        void navigate({ href });
        onNavigate();
      }}
    >
      {children}
    </Link>
  );
}

export function SiteNav() {
  const auth = useStatsConnectAuth();
  return (
    <SiteNavigation
      currentSite="statsconnect"
      account={auth.account ? {
        avatarUrl: auth.account.image ?? undefined,
        displayName: auth.account.name,
        email: auth.account.email,
        onManage: auth.manageAccount,
        onSignOut: () => void auth.signOut(),
      } : undefined}
      authAction={auth.isConfigured && !auth.account && !auth.isLoading ? {
        label: "Sign in",
        onClick: () => void auth.signIn(),
      } : undefined}
      hubOrigin={window.location.origin}
      profiles={auth.profiles}
      linkAdapter={StatsConnectLink}
      links={links}
    />
  );
}
