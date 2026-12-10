import "./instrumentation";
import "@statsconnect/site-theme/fonts.css";
import "virtual:statsconnect-skins.css";
import "./index.css";
import "@statsconnect/site-ui/styles.css";
import { StatsConnectAuthProvider } from "@statsconnect/auth";
import type { MountedStatsConnectApplication } from "@statsconnect/site-nav";
import {
  AppErrorBoundary,
  installGlobalErrorHandlers,
  reportClientError,
} from "@statsconnect/site-errors";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  StatsConnectFatalError,
  StatsConnectRouteError,
} from "./components/AppErrorPage";
import { routeTree } from "./routeTree.gen";
import { setConvexAuthTokenProvider } from "./lib/data-client";

const APP_NAME = "StatsConnect";

function createApplicationRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultErrorComponent: StatsConnectRouteError,
    defaultOnCatch: (error, errorInfo) => {
      reportClientError({
        app: APP_NAME,
        error,
        source: "route",
        componentStack: errorInfo.componentStack ?? undefined,
      });
    },
  });
}

type StatsConnectRouter = ReturnType<typeof createApplicationRouter>;

// The shell hands us arbitrary same-origin hrefs (e.g. /bs/players?tag=…) that
// may target another Game Site's history entry, so the router accepts a local
// URL string. Only this shell boundary is untyped; route-level navigation
// elsewhere stays fully typed.
declare module "@tanstack/react-router" {
  interface Register {
    router: StatsConnectRouter;
  }
}

function localHref(href: string): string {
  const url = new URL(href, window.location.href);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function mountApplication(rootElement: HTMLElement): MountedStatsConnectApplication {
  // Selects this site's Game Skin from virtual:statsconnect-skins.css. Set on <html>
  // so `:root` tokens derived from --game-* resolve against this game, both
  // standalone and when the hub's application shell mounts this app.
  document.documentElement.dataset.game = "hub";
  const removeGlobalErrorHandlers = installGlobalErrorHandlers(APP_NAME);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
    },
  });
  const router = createApplicationRouter(queryClient);
  const root = createRoot(rootElement, {
    onUncaughtError: (error, errorInfo) => {
      reportClientError({
        app: APP_NAME,
        error,
        source: "uncaught",
        componentStack: errorInfo.componentStack,
      });
    },
  });

  root.render(
    <StrictMode>
      <AppErrorBoundary app={APP_NAME} fallback={StatsConnectFatalError}>
        <StatsConnectAuthProvider
          clerkPublishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
          convexUrl={import.meta.env.VITE_CONVEX_URL}
          onConvexTokenProvider={setConvexAuthTokenProvider}
        >
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </StatsConnectAuthProvider>
      </AppErrorBoundary>
    </StrictMode>,
  );

  return {
    navigate: (href) => void router.navigate({ href: localHref(href), replace: false }),
    unmount: () => {
      root.unmount();
      removeGlobalErrorHandlers();
      queryClient.clear();
    },
  };
}
