import { spawn, spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  gameByDeliveryAppId,
  games,
  hubGame,
  type GameDeliveryAppId,
  type GameEntry,
} from "../packages/site-theme/src/games.ts";
import { profilePreviewConfigPath, profilePreviewConfiguration } from "../shared/profile-preview-config.ts";
import { writeSeoFiles } from "./seo-files.ts";
import { writeStaticSitePages } from "./static-site-pages.ts";

/** Delivery IDs come from the game registry (`packages/site-theme/src/games.ts`). */
export type DeliveryAppId = GameDeliveryAppId;

export type DeliveryApp = Readonly<{
  clearsUnifiedOutput: boolean;
  id: DeliveryAppId;
  outputDirectory: string;
  packageName: string;
  routePrefix: `/${string}`;
  workspaceDirectory: string;
}>;

export type DeliveryCommand = Readonly<{
  args: readonly string[];
  command: "pnpm";
}>;

export type VercelReleasePlan = Readonly<{
  command: DeliveryCommand;
  mode: "frontend-preview" | "production-release";
}>;

type ViteManifestEntry = Readonly<{
  css?: readonly string[];
  file: string;
  imports?: readonly string[];
  isEntry?: boolean;
}>;

type ViteManifest = Readonly<Record<string, ViteManifestEntry>>;

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

export const publicOrigin = hubGame.origin;

/**
 * One delivery app per registry entry, in registry order: the Hub builds first
 * and owns `dist/`, each Game Site builds into `dist/<route prefix>`.
 */
export const deliveryApps: readonly DeliveryApp[] = games.map((game) => ({
  clearsUnifiedOutput: game.id === hubGame.id,
  id: game.deliveryAppId,
  outputDirectory: game.routePrefix === "/" ? "dist" : `dist${game.routePrefix}`,
  packageName: game.packageName,
  routePrefix: game.routePrefix,
  workspaceDirectory: game.workspaceDirectory,
}));

export function deliveryApp(id: DeliveryAppId): DeliveryApp {
  const app = deliveryApps.find((candidate) => candidate.id === id);
  if (!app) throw new Error(`Unknown delivery app: ${id}`);
  return app;
}

export function publicAppOrigin(app: DeliveryApp): string {
  return gameByDeliveryAppId(app.id).origin;
}

export const unifiedPublicEnvironment = {
  VITE_STATSCONNECT_ORIGIN: publicAppOrigin(deliveryApp("statsconnect")),
  VITE_STATSCONNECT_SUPPORT_URL: "https://buy.stripe.com/bJedRaffk3lr7igdOG4AU00",
  VITE_STATSCONNECT_MONTHLY_SUPPORT_URL: "https://buy.stripe.com/28E28s8QW6xD9qobGy4AU01",
  VITE_STATSCONNECT_SUPPORT_PORTAL_URL: "https://billing.stripe.com/p/login/bJedRaffk3lr7igdOG4AU00",
  VITE_ADSENSE_CLIENT_ID: "ca-pub-4485799997262487",
  VITE_ADSENSE_BRAWL_HOME_SLOT: "1866622105",
  VITE_ADSENSE_CLASH_HOME_SLOT: "7993046756",
} as const;

export const applicationShellManifestPath = "dist/application-shell-manifest.json";
export const standaloneApplicationDocumentPaths = deliveryApps
  .map((app) => path.join(app.outputDirectory, "index.html"));

/** Shell ID, theme colour and title the Hub shell applies when it mounts a Game Site. */
function applicationShellMetadata(app: DeliveryApp): Pick<GameEntry, "shellId" | "themeColor" | "title"> {
  const game = gameByDeliveryAppId(app.id);
  if (game.id === hubGame.id) throw new Error(`${app.id} is the Hub, not a Game Site.`);
  return { shellId: game.shellId, themeColor: game.themeColor, title: game.title };
}

export function viteBasePath(id: DeliveryAppId): string {
  const prefix = deliveryApp(id).routePrefix;
  return prefix === "/" ? prefix : `${prefix}/`;
}

export function viteOutputDirectory(id: DeliveryAppId): string {
  const app = deliveryApp(id);
  return path.relative(
    path.join(repositoryRoot, app.workspaceDirectory),
    path.join(repositoryRoot, app.outputDirectory),
  );
}

export const vendorRolldownOutput = {
  codeSplitting: {
    groups: [
      {
        name: "vendor-react",
        test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
        priority: 30,
      },
      {
        name: "vendor-tanstack",
        test: /[\\/]node_modules[\\/]@tanstack[\\/]/,
        priority: 25,
      },
      {
        name: "vendor-convex",
        test: /[\\/]node_modules[\\/]convex[\\/]/,
        priority: 20,
      },
      {
        name: "vendor-clerk",
        test: /[\\/]node_modules[\\/]@clerk[\\/]/,
        priority: 20,
      },
      {
        name: "vendor-charts",
        test: /[\\/]node_modules[\\/](?:recharts|d3-[^\\/]+)[\\/]/,
        priority: 15,
      },
      {
        name: "vendor-three",
        test: /[\\/]node_modules[\\/]three[\\/]/,
        priority: 15,
      },
    ],
  },
};

export function hasBackendChanges(
  environment: NodeJS.ProcessEnv = process.env,
  cwd: string = repositoryRoot,
): boolean {
  if (environment.FORCE_CONVEX_DEPLOY === "1") return true;
  const previousSha = environment.VERCEL_GIT_PREVIOUS_SHA?.trim();
  const currentSha = environment.VERCEL_GIT_COMMIT_SHA?.trim();
  if (!previousSha || !currentSha || previousSha.startsWith("-") || currentSha.startsWith("-")) {
    return true;
  }
  const previousCommit = spawnSync("git", ["rev-parse", "--verify", `${previousSha}^{commit}`], {
    cwd,
    encoding: "utf8",
  });
  const currentCommit = spawnSync("git", ["rev-parse", "--verify", `${currentSha}^{commit}`], {
    cwd,
    encoding: "utf8",
  });
  if (previousCommit.status !== 0 || currentCommit.status !== 0) return true;
  const diff = spawnSync(
    "git",
    ["diff", "--name-only", previousCommit.stdout.trim(), currentCommit.stdout.trim(), "--", "packages/backend/"],
    {
      cwd,
      encoding: "utf8",
    },
  );
  if (diff.status !== 0) return true;
  return diff.stdout.trim().length > 0;
}

export function planVercelRelease(
  vercelEnvironment: string | undefined,
  backendChanged = true,
): VercelReleasePlan {
  if (vercelEnvironment === "production" && backendChanged) {
    return {
      command: {
        command: "pnpm",
        args: ["--filter", "@statsconnect/backend", "deploy:with-frontend"],
      },
      mode: "production-release",
    };
  }

  return {
    command: {
      command: "pnpm",
      args: ["build:unified"],
    },
    mode: "frontend-preview",
  };
}

function runCommand(command: DeliveryCommand, environment: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(command.command, command.args, {
    cwd: repositoryRoot,
    env: environment,
    stdio: "inherit",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    const outcome = result.signal ? `signal ${result.signal}` : `exit code ${result.status ?? "unknown"}`;
    throw new Error(`${command.command} ${command.args.join(" ")} failed with ${outcome}`);
  }
}

function runCommandAsync(command: DeliveryCommand, environment: NodeJS.ProcessEnv = process.env): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command.command, command.args, {
      cwd: repositoryRoot,
      env: environment,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (status, signal) => {
      if (status === 0) {
        resolve();
        return;
      }
      const outcome = signal ? `signal ${signal}` : `exit code ${status ?? "unknown"}`;
      reject(new Error(`${command.command} ${command.args.join(" ")} failed with ${outcome}`));
    });
  });
}

export async function runUnifiedBuild(): Promise<void> {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    ...unifiedPublicEnvironment,
    VITE_STATSCONNECT_SUPPORT_URL: process.env.VITE_STATSCONNECT_SUPPORT_URL ?? unifiedPublicEnvironment.VITE_STATSCONNECT_SUPPORT_URL,
    VITE_STATSCONNECT_MONTHLY_SUPPORT_URL: process.env.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL ?? unifiedPublicEnvironment.VITE_STATSCONNECT_MONTHLY_SUPPORT_URL,
    VITE_STATSCONNECT_SUPPORT_PORTAL_URL: process.env.VITE_STATSCONNECT_SUPPORT_PORTAL_URL ?? unifiedPublicEnvironment.VITE_STATSCONNECT_SUPPORT_PORTAL_URL,
    VITE_MONITORING_ENVIRONMENT: process.env.VITE_MONITORING_ENVIRONMENT ?? process.env.VERCEL_ENV ?? "production",
    VITE_SENTRY_RELEASE: process.env.VITE_SENTRY_RELEASE ?? process.env.VERCEL_GIT_COMMIT_SHA,
    STATSCONNECT_UNIFIED_BUILD: "1",
  };

  const [rootApp, ...gameApps] = deliveryApps;
  runCommand({ command: "pnpm", args: ["--filter", rootApp.packageName, "build"] }, environment);
  await Promise.all(
    gameApps.map((app) =>
      runCommandAsync({ command: "pnpm", args: ["--filter", app.packageName, "build"] }, environment),
    ),
  );

  writeApplicationShellManifest();
  writeProfilePreviewConfiguration(environment);
  writeSeoFiles();
  writeStaticSitePages();
  removeStandaloneApplicationDocuments();
}

export function writeProfilePreviewConfiguration(environment: NodeJS.ProcessEnv, rootDirectory = repositoryRoot): void {
  writeFileSync(path.join(rootDirectory, profilePreviewConfigPath), `${JSON.stringify(profilePreviewConfiguration(environment))}\n`, "utf8");
}

export function removeStandaloneApplicationDocuments(rootDirectory = repositoryRoot): void {
  for (const documentPath of standaloneApplicationDocumentPaths) {
    rmSync(path.join(rootDirectory, documentPath), { force: true });
  }
}

function publicAssetPath(app: DeliveryApp, file: string): string {
  return `${app.routePrefix}/${file.replace(/^\/+/, "")}`;
}

function entryStyles(viteManifest: ViteManifest, key: string): string[] {
  const styles = new Set<string>();
  const visited = new Set<string>();

  function visit(entryKey: string): void {
    if (visited.has(entryKey)) return;
    visited.add(entryKey);
    const entry = viteManifest[entryKey];
    if (!entry) return;
    for (const style of entry.css ?? []) styles.add(style);
    for (const imported of entry.imports ?? []) visit(imported);
  }

  visit(key);
  return [...styles];
}

export function writeApplicationShellManifest(rootDirectory = repositoryRoot): void {
  const applications = Object.fromEntries(
    deliveryApps.slice(1).map((app) => {
      const metadata = applicationShellMetadata(app);
      const manifestPath = path.join(rootDirectory, app.outputDirectory, ".vite/manifest.json");
      const viteManifest = JSON.parse(readFileSync(manifestPath, "utf8")) as ViteManifest;
      const entry = viteManifest["index.html"];
      if (!entry?.isEntry) throw new Error(`Missing Vite entry manifest for ${app.id}.`);

      return [
        metadata.shellId,
        {
          entry: publicAssetPath(app, entry.file),
          styles: entryStyles(viteManifest, "index.html").map((file) => publicAssetPath(app, file)),
          themeColor: metadata.themeColor,
          title: metadata.title,
        },
      ];
    }),
  );

  writeFileSync(
    path.join(rootDirectory, applicationShellManifestPath),
    `${JSON.stringify({ version: 1, applications }, null, 2)}\n`,
    "utf8",
  );
}

function usage(): never {
  throw new Error("Usage: node scripts/production-delivery.ts <build|deploy|vercel>");
}

async function main(argument: string | undefined): Promise<void> {
  if (argument === "build") {
    await runUnifiedBuild();
    return;
  }

  if (argument === "deploy") {
    runCommand(planVercelRelease("production", hasBackendChanges()).command);
    return;
  }

  if (argument === "vercel") {
    runCommand(planVercelRelease(process.env.VERCEL_ENV, hasBackendChanges()).command);
    return;
  }

  usage();
}

const invokedPath = process.argv[1];
if (invokedPath && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  void main(process.argv[2]).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
