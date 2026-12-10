import type {
  MountedStatsConnectApplication,
  MountStatsConnectApplication,
} from "@statsconnect/site-nav";
import { applicationForLocation } from "@statsconnect/site-nav/location";
import { gameSites, hubGame, type GameShellId, type GameSiteShellId } from "@statsconnect/site-theme/games";

/** Shell IDs from the game registry: the Hub plus every Game Site. */
type ApplicationId = GameShellId;
type GameApplicationId = GameSiteShellId;

type ApplicationAssetManifest = {
  entry: string;
  styles: readonly string[];
  themeColor: string;
  title: string;
};

type ApplicationShellManifest = {
  applications: Record<GameApplicationId, ApplicationAssetManifest>;
  version: 1;
};

declare global {
  interface Window {
    __statsConnectShellManifest?: unknown;
  }
}

const manifestUrl = "/application-shell-manifest.json";
const hubMetadata = {
  themeColor: document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content ?? hubGame.themeColor,
  title: document.title,
};

function applicationId(pathname: string): ApplicationId {
  return applicationForLocation(window.location.hostname, pathname);
}

function isApplicationAssetManifest(value: unknown): value is ApplicationAssetManifest {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.entry === "string" &&
    Array.isArray(candidate.styles) &&
    candidate.styles.every((style) => typeof style === "string") &&
    typeof candidate.themeColor === "string" &&
    typeof candidate.title === "string"
  );
}

function isApplicationShellManifest(value: unknown): value is ApplicationShellManifest {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || !candidate.applications || typeof candidate.applications !== "object") return false;
  const applications = candidate.applications as Record<string, unknown>;
  return gameSites.every((game) => isApplicationAssetManifest(applications[game.shellId]));
}

function localStylesheets(): HTMLLinkElement[] {
  return Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter((link) => {
    const url = new URL(link.href, window.location.href);
    return url.origin === window.location.origin;
  });
}

function showShellError(rootElement: HTMLElement, error: unknown): void {
  const section = document.createElement("section");
  const title = document.createElement("h1");
  const detail = document.createElement("p");
  const retry = document.createElement("button");

  section.className = "shell-error";
  title.textContent = "StatsConnect could not open that game";
  detail.textContent = error instanceof Error ? error.message : "The application bundle could not be loaded.";
  retry.type = "button";
  retry.textContent = "Try again";
  retry.addEventListener("click", () => window.location.reload());
  section.append(title, detail, retry);
  rootElement.replaceChildren(section);
  rootElement.removeAttribute("aria-busy");
}

export async function startApplicationShell(rootElement: HTMLElement): Promise<void> {
  window.__statsConnectApplicationShell = true;

  const initialStyles = new Set(localStylesheets());
  const styleLinks = new Map<ApplicationId, HTMLLinkElement[]>();
  if (initialStyles.size > 0) styleLinks.set(hubGame.shellId, [...initialStyles]);
  const modulePromises = new Map<ApplicationId, Promise<MountStatsConnectApplication>>();
  let manifestPromise: Promise<ApplicationShellManifest> | null = null;
  let current: { id: ApplicationId; application: MountedStatsConnectApplication } | null = null;
  let transition = 0;

  function loadManifest(): Promise<ApplicationShellManifest> {
    if (!manifestPromise) {
      const embedded = window.__statsConnectShellManifest;
      if (isApplicationShellManifest(embedded)) {
        manifestPromise = Promise.resolve(embedded);
      } else {
        manifestPromise = fetch(manifestUrl, { credentials: "same-origin" }).then(async (response) => {
          if (!response.ok) throw new Error(`Application manifest returned ${response.status}.`);
          const value: unknown = await response.json();
          if (!isApplicationShellManifest(value)) throw new Error("Application manifest is invalid.");
          return value;
        });
      }
    }
    return manifestPromise;
  }

  async function ensureStyles(id: GameApplicationId, urls: readonly string[]): Promise<void> {
    if (styleLinks.has(id)) return;
    const links = await Promise.all(urls.map((href) => new Promise<HTMLLinkElement>((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.crossOrigin = "anonymous";
      link.media = "not all";
      link.href = href;
      link.dataset.statsConnectApplication = id;
      link.addEventListener("load", () => resolve(link), { once: true });
      link.addEventListener("error", () => reject(new Error(`Could not load ${href}.`)), { once: true });
      document.head.append(link);
    })));
    styleLinks.set(id, links);
  }

  function activateStyles(id: ApplicationId): void {
    for (const [styleId, links] of styleLinks) {
      for (const link of links) link.media = styleId === id ? "" : "not all";
    }
  }

  function applyMetadata(id: ApplicationId, assets?: ApplicationAssetManifest): void {
    document.title = assets?.title ?? hubMetadata.title;
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (theme) theme.content = assets?.themeColor ?? hubMetadata.themeColor;
    document.documentElement.dataset.statsConnectApplication = id;
  }

  async function loadHubModule(): Promise<MountStatsConnectApplication> {
    const existing = modulePromises.get(hubGame.shellId);
    if (existing) return existing;

    const loading = (async () => {
      const before = new Set(localStylesheets());
      const { mountApplication } = await import("./application");
      const added = localStylesheets().filter(
        (link) => !before.has(link) && !link.dataset.statsConnectApplication,
      );
      if (added.length > 0) {
        const prev = styleLinks.get(hubGame.shellId) ?? [];
        styleLinks.set(hubGame.shellId, [...prev, ...added]);
      }
      return mountApplication;
    })();
    modulePromises.set(hubGame.shellId, loading);
    return loading;
  }

  async function loadApplicationModule(
    id: GameApplicationId,
    assets: ApplicationAssetManifest,
  ): Promise<MountStatsConnectApplication> {
    const existing = modulePromises.get(id);
    if (existing) return existing;

    const loading = (async () => {
      await import(/* @vite-ignore */ assets.entry);
      const mount = window.__statsConnectMounts?.[id];
      if (!mount) throw new Error(`${id} did not register a mountable application.`);
      return mount;
    })();
    modulePromises.set(id, loading);
    return loading;
  }

  /**
   * Resolves once a freshly mounted app has drawn its page (a <main> with
   * content), or after a short cap so a slow route never blocks the switch.
   */
  function whenRendered(container: HTMLElement): Promise<void> {
    const drawn = () => Boolean(container.querySelector("main")?.childElementCount);
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timeout);
        // Two frames so React commits and the browser lays the page out.
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      };
      const observer = new MutationObserver(() => { if (drawn()) finish(); });
      const timeout = window.setTimeout(finish, 1500);
      observer.observe(container, { childList: true, subtree: true });
      if (drawn()) finish();
    });
  }

  /** Swap in one painted step, cross-faded where the browser supports View Transitions. */
  function commitSwap(swap: () => void): Promise<void> {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = (document as Document & { startViewTransition?: (callback: () => void) => { finished: Promise<void> } }).startViewTransition;
    if (!start || reduceMotion) {
      swap();
      return Promise.resolve();
    }
    return start.call(document, swap).finished.catch(() => undefined);
  }

  async function switchApplication(id: ApplicationId, destinationHref?: string): Promise<void> {
    const request = ++transition;
    if (current?.id === id) {
      current.application.navigate(window.location.href);
      return;
    }

    rootElement.setAttribute("aria-busy", "true");
    const previous = current;

    try {
      let mount: MountStatsConnectApplication;
      let assets: ApplicationAssetManifest | undefined;

      if (id === hubGame.shellId) {
        mount = await loadHubModule();
      } else {
        const manifest = await loadManifest();
        assets = manifest.applications[id];
        const [, loadedMount] = await Promise.all([
          ensureStyles(id, assets.styles),
          loadApplicationModule(id, assets),
        ]);
        mount = loadedMount;
      }

      if (request !== transition) return;
      // The new router reads the URL when it is created, so move history first.
      if (destinationHref) window.history.pushState(null, "", destinationHref);

      // Build the next app off-screen while the current one stays visible. Each
      // app sets <html data-game> as it mounts; keep the current skin until the swap.
      const container = document.createElement("div");
      container.dataset.statsConnectApp = id;
      container.style.display = previous ? "none" : "contents";
      rootElement.append(container);
      const visibleGame = document.documentElement.dataset.game;
      const application = mount(container);
      const nextGame = document.documentElement.dataset.game;
      if (previous && visibleGame) document.documentElement.dataset.game = visibleGame;
      if (previous) await whenRendered(container);

      if (request !== transition) {
        application.unmount();
        container.remove();
        return;
      }

      await commitSwap(() => {
        if (nextGame) document.documentElement.dataset.game = nextGame;
        activateStyles(id);
        applyMetadata(id, assets);
        container.style.display = "contents";
        for (const child of Array.from(rootElement.children)) {
          if (child !== container) (child as HTMLElement).style.display = "none";
        }
        window.scrollTo({ top: 0 });
      });
      previous?.application.unmount();
      for (const child of Array.from(rootElement.children)) if (child !== container) child.remove();
      current = { id, application };
      rootElement.removeAttribute("aria-busy");
    } catch (error) {
      if (request !== transition) return;
      previous?.application.unmount();
      current = null;
      void import("@statsconnect/site-errors")
        .then(({ reportClientError }) => reportClientError({ app: "StatsConnect Shell", error, source: "uncaught" }))
        .catch(() => {});
      showShellError(rootElement, error);
    }
  }

  window.__statsConnectNavigate = (href) => {
    const destination = new URL(href, window.location.href);
    if (destination.origin !== window.location.origin) {
      window.location.assign(destination.href);
      return;
    }
    const id = applicationId(destination.pathname);

    if (current?.id === id) {
      current.application.navigate(destination.href);
      return;
    }

    void switchApplication(id, destination.href);
  };

  window.addEventListener("popstate", () => {
    const id = applicationId(window.location.pathname);
    if (current?.id !== id) void switchApplication(id);
  });

  await switchApplication(applicationId(window.location.pathname));
}
