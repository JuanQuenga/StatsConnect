import { Outlet, createRootRoute, useLocation, useMatches } from "@tanstack/react-router";
import { SiteUiLinkProvider } from "@statsconnect/site-ui";
import { gameRouteBase } from "@statsconnect/site-nav";
import { ArenaRouteHero } from "@/components/portfolio/ArenaRouteHero";
import Head from "@/components/Head";
import Link from "@/components/Link";
import { Layout } from "@/components/portfolio/Layout";
import { ClashLink } from "@/components/network/ClashLink";
import { NetworkFrame } from "@/components/network/NetworkFrame";
import { useDocumentHead } from "@/lib/documentHead";
import { usesNetworkShell } from "@/lib/networkShell";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

function RootLayout() {
  const { pathname } = useLocation();
  const base = gameRouteBase("clash-royale", import.meta.env.BASE_URL, window.location.hostname);
  const canonicalPath = base && base !== "/" && (pathname === base || pathname.startsWith(`${base}/`))
    ? pathname.slice(base.length) || "/"
    : pathname || "/";

  // One switch per route (src/lib/networkShell.ts): migrated routes render in
  // the Network Shell frame; every other page renders its own legacy <Layout>.
  const routeId = useMatches({ select: (matches) => matches.at(-1)?.routeId });
  const shell = usesNetworkShell(routeId);

  return (
    <SiteUiLinkProvider component={ClashLink}>
      <Canonical path={canonicalPath} />
      {shell ? <NetworkFrame><Outlet /></NetworkFrame> : <Outlet />}
    </SiteUiLinkProvider>
  );
}

function Canonical({ path }: { path: string }) {
  useDocumentHead({ canonical: path });
  return null;
}

function NotFoundPage() {
  return (
    <Layout>
      <Head>
        <title>Page not found | StatsConnect · Clash Royale statistics</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <ArenaRouteHero
        eyebrow="404"
        title="This page does not exist"
        summary="The link may be outdated, or the page may have moved."
        actions={
          <div className="app-error-actions">
            <Link href="/" className="primary-button">Back to StatsConnect Clash Royale</Link>
            <Link href="/players" className="app-error-home">Find a player</Link>
          </div>
        }
      />
    </Layout>
  );
}
