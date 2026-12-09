import { createRootRoute, HeadContent, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { gameRouteBase } from "@statsconnect/site-nav";
import { AppShell } from "@/components/layout/AppShell";
import { Button, Page, SiteUiLinkProvider } from "@statsconnect/site-ui";
import { RouterLink } from "@/components/shell/RouterLink";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

function RootLayout() {
  return (
    <SiteUiLinkProvider component={RouterLink}>
      <HeadContent />
      <CanonicalUrl />
      <AppShell>
        <Outlet />
      </AppShell>
    </SiteUiLinkProvider>
  );
}

function CanonicalUrl() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    const configuredBase = gameRouteBase("brawl-stars", import.meta.env.BASE_URL, window.location.hostname);
    const localPath = configuredBase && configuredBase !== "/"
      ? pathname === configuredBase
        ? "/"
        : pathname.startsWith(`${configuredBase}/`)
          ? pathname.slice(configuredBase.length) || "/"
          : pathname
      : pathname || "/";
    const base = configuredBase && configuredBase !== "/" ? `${configuredBase}/` : "/";
    const canonical = new URL(`${base}${localPath.replace(/^\/+/, "")}`, window.location.origin).toString();
    const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const element = existing ?? document.createElement("link");
    const previous = existing?.getAttribute("href") ?? null;

    element.rel = "canonical";
    element.href = canonical;
    if (!existing) document.head.append(element);

    return () => {
      if (!existing) element.remove();
      else if (previous === null) element.removeAttribute("href");
      else element.setAttribute("href", previous);
    };
  }, [pathname]);

  return null;
}

function NotFoundPage() {
  useEffect(() => {
    const previousTitle = document.title;
    const existingRobots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const robots = existingRobots ?? document.createElement("meta");
    const previousRobots = existingRobots?.content;

    document.title = "Page not found · StatsConnect · Brawl Stars statistics";
    if (!existingRobots) {
      robots.name = "robots";
      document.head.append(robots);
    }
    robots.content = "noindex, nofollow";

    return () => {
      document.title = previousTitle;
      if (!existingRobots) robots.remove();
      else robots.content = previousRobots ?? "";
    };
  }, []);

  return (
    <Page>
      <section className="flex min-h-[58vh] flex-col items-center justify-center py-16 text-center" aria-labelledby="not-found-title">
        <p className="font-display text-[7rem] leading-[0.8] font-bold text-sc-fg-3 sm:text-[10rem]" aria-hidden>
          404
        </p>
        <h1 id="not-found-title" className="mt-4 font-display text-display-lg uppercase">
          This page does not exist
        </h1>
        <p className="mt-3 max-w-md text-muted-foreground">
          The link may be outdated, or the page may have moved.
        </p>
        <Button href="/" variant="primary" className="mt-8">
          Back to StatsConnect Brawl Stars
        </Button>
      </section>
    </Page>
  );
}
