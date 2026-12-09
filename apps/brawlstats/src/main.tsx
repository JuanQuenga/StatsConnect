import "./instrumentation";
import { StatsConnectAuthProvider } from "@statsconnect/auth";
import type { MountedStatsConnectApplication } from "@statsconnect/site-nav";
import { gameRouteBase } from "@statsconnect/site-nav";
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
  BrawlStatsFatalError,
  BrawlStatsRouteError,
} from "./components/AppErrorPage";
import "@fontsource/lilita-one/latin-400.css";
import "virtual:statsconnect-skins.css";
import "./index.css";
import { initializePwa } from "./lib/pwa";
import { routeTree } from "./routeTree.gen";

const APP_NAME = "StatsConnect Brawl Stars";
const basePath = gameRouteBase("brawl-stars", import.meta.env.BASE_URL, window.location.hostname);

initializePwa();

const isBrawlSubdomain = window.location.hostname === "bs.statsconnect.app";
if (isBrawlSubdomain) {
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]') ?? document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "/manifest.webmanifest";
  if (!manifest.isConnected) document.head.append(manifest);
}

if ("serviceWorker" in navigator) {
  const workerBase = isBrawlSubdomain ? "/" : import.meta.env.BASE_URL;
  const registerWorker = () => {
    void navigator.serviceWorker.register(`${workerBase}service-worker.js`, { scope: workerBase }).catch(() => undefined);
  };
  if (document.readyState === "complete") registerWorker();
  else window.addEventListener("load", registerWorker, { once: true });
}

function createApplicationRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    basepath: basePath,
    defaultErrorComponent: BrawlStatsRouteError,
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

type BrawlStatsRouter = ReturnType<typeof createApplicationRouter>;

declare module "@tanstack/react-router" {
  interface Register {
    router: BrawlStatsRouter;
  }
}

function localHref(href: string): string {
  const url = new URL(href, window.location.href);
  const pathname = basePath !== "/" && (url.pathname === basePath || url.pathname.startsWith(`${basePath}/`))
    ? url.pathname.slice(basePath.length) || "/"
    : url.pathname;
  return `${pathname}${url.search}${url.hash}`;
}

export function mountApplication(rootElement: HTMLElement): MountedStatsConnectApplication {
  // Selects this site's Game Skin from virtual:statsconnect-skins.css. Set on <html>
  // so `:root` tokens derived from --game-* resolve against this game, both
  // standalone and when the hub's application shell mounts this app.
  document.documentElement.dataset.game = "brawl-stars";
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
      <AppErrorBoundary app={APP_NAME} fallback={BrawlStatsFatalError}>
        <StatsConnectAuthProvider
          clerkPublishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
          convexUrl={import.meta.env.VITE_CONVEX_URL}
        >
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </StatsConnectAuthProvider>
      </AppErrorBoundary>
    </StrictMode>,
  );

  return {
    navigate: (href) => void router.navigate({ to: localHref(href) as never }),
    unmount: () => {
      root.unmount();
      removeGlobalErrorHandlers();
      queryClient.clear();
    },
  };
}

window.__statsConnectMounts ??= {};
window.__statsConnectMounts["brawl-stars"] = mountApplication;

if (!window.__statsConnectApplicationShell) {
  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("StatsConnect Brawl Stars could not find its root element.");
  mountApplication(rootElement);
}
