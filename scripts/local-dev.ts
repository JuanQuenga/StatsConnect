/**
 * pnpm dev:local — the Hub and both Game Sites behind one plain-http origin,
 * http://localhost:5173, with /brawl-stars and /clash-royale proxied to their own Vite servers.
 * Like pnpm dev:mobile but without certificates, a QR code or changing the
 * Convex deployment's SITE_URL (so Google sign-in is not set up).
 *
 * VITE_CONVEX_URL defaults to CONVEX_URL from packages/backend/.env.local.
 * Set VITE_CONVEX_SITE_URL to point the Brawl HTTP API somewhere else (the
 * development deployment has no Brawl API token by default).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gameByShortId } from "../packages/site-theme/src/games.ts";

const root = path.resolve(import.meta.dirname, "..");
const gatewayPort = Number(process.env.STATSCONNECT_LOCAL_PORT || 5173);
const brawlPort = gatewayPort + 1;
const clashPort = gatewayPort + 2;
const origin = `http://localhost:${gatewayPort}`;

function backendConvexUrl(): string | undefined {
  const file = path.join(root, "packages/backend/.env.local");
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8").split("\n").find((entry) => entry.startsWith("CONVEX_URL="));
  return line?.slice("CONVEX_URL=".length).trim().replace(/^["']|["']$/g, "") || undefined;
}

const environment: NodeJS.ProcessEnv = {
  ...process.env,
  STATSCONNECT_MOBILE_DEV: "1",
  STATSCONNECT_BRAWL_DEV_ORIGIN: `http://127.0.0.1:${brawlPort}`,
  STATSCONNECT_CLASH_DEV_ORIGIN: `http://127.0.0.1:${clashPort}`,
  VITE_STATSCONNECT_MOBILE_DEV: "1",
  VITE_STATSCONNECT_ORIGIN: origin,
  VITE_CONVEX_URL: process.env.VITE_CONVEX_URL || backendConvexUrl(),
};
delete environment.STATSCONNECT_MOBILE_CERT;
delete environment.STATSCONNECT_MOBILE_KEY;

const processes = [
  ["--filter", "statsconnect", "dev", "--port", String(gatewayPort), "--strictPort"],
  ["--filter", "brawlstats.io", "dev", "--host", "127.0.0.1", "--port", String(brawlPort), "--strictPort", "--base", `${gameByShortId("bs").routePrefix}/`],
  ["--filter", "clash-crown", "dev", "--host", "127.0.0.1", "--port", String(clashPort), "--strictPort", "--base", `${gameByShortId("cr").routePrefix}/`],
];

const children: ChildProcess[] = processes.map((args) => spawn("pnpm", args, { cwd: root, env: environment, stdio: "inherit" }));
console.log(`\nStatsConnect local: ${origin}  (Brawl Stars ${origin}${gameByShortId("bs").routePrefix}/, Clash Royale ${origin}${gameByShortId("cr").routePrefix}/)\n`);

function stop() {
  for (const child of children) child.kill("SIGTERM");
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
for (const child of children) child.once("exit", (code) => { if (code) { stop(); process.exitCode = code; } });
