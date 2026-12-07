import { gameRoutePath } from "@statsconnect/site-nav/location";

/** Public assets retain their build namespace on every hostname. */
export function appPath(path: string): string {
  if (!path.startsWith("/")) return path;
  const baseUrl = import.meta.env?.BASE_URL ?? "/";
  return `${baseUrl}${path.replace(/^\/+/, "")}`;
}

const BRAWL_3D_PREFIX = "/assets/brawlers/3d/";

/** Resolves 3D assets to an optional dedicated asset origin to avoid edge redirect hops. */
export function app3dAssetPath(path: string): string {
  const configuredOrigin = (import.meta.env?.VITE_BRAWL_3D_ASSET_ORIGIN as string | undefined)?.trim().replace(/\/$/, "");
  const baseUrl = import.meta.env?.BASE_URL ?? "/";
  const normalized = baseUrl !== "/" && path.startsWith(baseUrl) ? `/${path.slice(baseUrl.length)}` : path;
  if (configuredOrigin && configuredOrigin.startsWith("https://") && normalized.startsWith(BRAWL_3D_PREFIX)) {
    return `${configuredOrigin}/${normalized.slice(BRAWL_3D_PREFIX.length)}`;
  }
  return baseUrl !== "/" && path.startsWith(baseUrl) ? path : appPath(path);
}

export function routePath(path: string): string {
  return gameRoutePath("brawl-stars", import.meta.env?.BASE_URL ?? "/", typeof window === "undefined" ? "" : window.location.hostname, path);
}
