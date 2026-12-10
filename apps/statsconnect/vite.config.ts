import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { statsConnectTheme } from "@statsconnect/site-theme/vite-plugin";
import { gameByShortId } from "../../packages/site-theme/src/games.ts";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import { defineConfig } from "vite";
import { adsensePlugin } from "../../scripts/adsense-vite.ts";
import { sentryViteIntegration } from "../../scripts/sentry-vite.ts";
import {
  deliveryApp,
  vendorRolldownOutput,
  viteBasePath,
  viteOutputDirectory,
} from "../../scripts/production-delivery";

const unifiedBuild = process.env.STATSCONNECT_UNIFIED_BUILD === "1";
const mobileDev = process.env.STATSCONNECT_MOBILE_DEV === "1";
const delivery = deliveryApp("statsconnect");
const sentry = sentryViteIntegration(
  path.resolve(
    import.meta.dirname,
    unifiedBuild ? viteOutputDirectory(delivery.id) : "dist",
  ),
);

function requiredMobileDevValue(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required when STATSCONNECT_MOBILE_DEV=1.`);
  return value;
}

export default defineConfig({
  base: unifiedBuild ? viteBasePath(delivery.id) : "/",
  plugins: [
    statsConnectTheme({ app: "hub" }),
    TanStackRouterVite({
      target: "react",
      autoCodeSplitting: true,
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
    }),
    react(),
    tailwindcss(),
    adsensePlugin(),
    ...(sentry.plugin ? [sentry.plugin] : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  publicDir: "public",
  server: mobileDev
    ? {
        // HTTPS for the phone gateway (pnpm dev:mobile); plain http for the
        // local gateway (pnpm dev:local), which sets no certificate.
        ...(process.env.STATSCONNECT_MOBILE_CERT
          ? {
              https: {
                cert: readFileSync(requiredMobileDevValue("STATSCONNECT_MOBILE_CERT")),
                key: readFileSync(requiredMobileDevValue("STATSCONNECT_MOBILE_KEY")),
              },
            }
          : {}),
        proxy: {
          [gameByShortId("bs").routePrefix]: {
            changeOrigin: true,
            target: requiredMobileDevValue("STATSCONNECT_BRAWL_DEV_ORIGIN"),
            ws: true,
          },
          [gameByShortId("cr").routePrefix]: {
            changeOrigin: true,
            target: requiredMobileDevValue("STATSCONNECT_CLASH_DEV_ORIGIN"),
            ws: true,
          },
        },
      }
    : undefined,
  build: {
    ...(unifiedBuild
      ? {
        outDir: viteOutputDirectory(delivery.id),
        emptyOutDir: delivery.clearsUnifiedOutput,
        manifest: true,
      }
      : {}),
    rolldownOptions: { output: vendorRolldownOutput },
    ...sentry.build,
  },
});
