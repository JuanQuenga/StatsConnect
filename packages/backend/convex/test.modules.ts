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
  "./brawl/rollup.ts": () => import("./brawl/rollup"),
  "./brawl/rollupNode.ts": () => import("./brawl/rollupNode"),
  "./clash/meta.ts": () => import("./clash/meta"),
  "./clash/summaries.ts": () => import("./clash/summaries"),
};
