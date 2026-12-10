// Scoped to the Game Site's own path (statsconnect.app/brawl-stars/); assets
// sit beside the shell, so every URL resolves against the scope.
const CACHE_NAME = "brawlstats-shell-v4";
const ASSET_BASE = "./";
const SHELL_URL = new URL("./", self.registration.scope).href;
const IMMUTABLE_ASSET_RE = /^\/(?:brawl-stars\/)?assets\/.+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?)$/;
const APP_SHELL = [
  SHELL_URL,
  new URL("./manifest.webmanifest", self.registration.scope).href,
  ...[
    "favicon.ico",
    "favicon-32x32.png",
    "apple-touch-icon.png",
    "android-chrome-192x192.png",
    "android-chrome-512x512.png",
    "assets/img/bs-stats.png",
  ].map((path) => new URL(`${ASSET_BASE}${path}`, self.registration.scope).href),
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("brawlstats-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.includes("/api/") ||
    url.pathname.startsWith("/seo/") ||
    url.pathname === "/application-shell-manifest.json"
  ) {
    return;
  }

  if (IMMUTABLE_ASSET_RE.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok && response.type === "basic") {
          void cache.put(event.request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(SHELL_URL)),
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL("./maps", self.registration.scope).href));
});
