/**
 * Function modules for convex-test. Listed explicitly instead of through
 * import.meta.glob so the Convex typecheck needs no Vite client types. The
 * multi-dot file name keeps the Convex bundler from deploying it.
 */
export const modules = {
  "./_generated/api.js": () => import("./_generated/api.js"),
  "./_generated/server.js": () => import("./_generated/server.js"),
  "./brawl/pipeline.ts": () => import("./brawl/pipeline"),
  "./brawl/ingest.ts": () => import("./brawl/ingest"),
  "./brawl/players.ts": () => import("./brawl/players"),
  "./brawl/publicCache.ts": () => import("./brawl/publicCache"),
  "./brawl/rollup.ts": () => import("./brawl/rollup"),
  "./brawl/rollupNode.ts": () => import("./brawl/rollupNode"),
  "./brawl/stats.ts": () => import("./brawl/stats"),
  "./clash/analytics.ts": () => import("./clash/analytics"),
  "./clash/cache.ts": () => import("./clash/cache"),
  "./clash/fold.ts": () => import("./clash/fold"),
  "./clash/foldNode.ts": () => import("./clash/foldNode"),
  "./clash/meta.ts": () => import("./clash/meta"),
  "./clash/players.ts": () => import("./clash/players"),
  "./clash/summaries.ts": () => import("./clash/summaries"),
  "./hub/internal/maintenance.ts": () => import("./hub/internal/maintenance"),
};
