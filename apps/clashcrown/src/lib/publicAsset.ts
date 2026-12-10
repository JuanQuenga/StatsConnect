/** URL of a file under `public/`, respecting the Game Site base path (`/clash-royale/` in the unified build). */
export function publicAsset(path: string): string {
  return path.startsWith("/") ? `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}` : path;
}
