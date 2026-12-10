/*
 * Served as /service-worker.js on the retired bs.statsconnect.app host, which
 * otherwise redirects every page to statsconnect.app/brawl-stars. Browsers check
 * an installed worker's script for updates, so this replaces the old root-scope
 * worker there: it clears its caches, unregisters, and moves open windows to
 * the same page on the new address.
 */
const NEW_BASE = "https://statsconnect.app/brawl-stars";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: "window" });
      await Promise.all(
        windows.map((client) => {
          const url = new URL(client.url);
          const path = url.pathname === "/" ? "" : url.pathname;
          return client.navigate(`${NEW_BASE}${path}${url.search}${url.hash}`).catch(() => undefined);
        }),
      );
    })(),
  );
});
