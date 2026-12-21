import { readFile } from "node:fs/promises";
import path from "node:path";
import { escapeHtml, injectDocumentHead } from "../shared/site-page-html.ts";
import { profileImageUrl, profileUrl, type LoadedProfile, type ProfileIdentity } from "./profile-data.ts";

export { escapeHtml, injectDocumentHead };

const shellCache = new Map<string, Promise<string>>();

export function profileMetadata(shell: string, identity: ProfileIdentity, profile?: LoadedProfile): string {
  const game = identity.game === "cr" ? "Clash Royale" : "Brawl Stars";
  const title = profile ? `${profile.player.name} · ${game} · StatsConnect` : `${game} player #${identity.tag} · StatsConnect`;
  const trophies = profile?.player.trophies;
  const description = profile
    ? `${profile.player.name}${trophies === undefined ? "" : ` · ${trophies.toLocaleString("en-US")} trophies`} · ${identity.game === "cr" ? "Current deck and player stats" : "Top brawlers and player stats"} on StatsConnect.`
    : `Explore this ${game} player profile on StatsConnect.`;
  const image = profile ? profileImageUrl(identity) : "https://statsconnect.app/og.png";
  const url = profileUrl(identity);
  // Per-player pages are programmatic data views with unbounded opponent/clan
  // graphs; keep them out of search indexes and block link spidering.
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    '<meta name="robots" content="noindex, nofollow" />',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="StatsConnect" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    ...(profile ? ['<meta property="og:image:width" content="1600" />', '<meta property="og:image:height" content="1000" />'] : []),
    `<meta property="og:image:alt" content="${escapeHtml(title)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(title)}" />`,
  ];
  return injectDocumentHead(shell, tags);
}

export async function applicationShell(): Promise<string> {
  const cwd = process.cwd();
  let pending = shellCache.get(cwd);
  if (!pending) {
    pending = (async () => {
      try {
        return await readFile(path.join(cwd, "dist/pages/hub/index.html"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw error;
        return await readFile(path.join(cwd, "dist/index.html"), "utf8");
      }
    })();
    pending.catch(() => {
      if (shellCache.get(cwd) === pending) shellCache.delete(cwd);
    });
    shellCache.set(cwd, pending);
  }
  return pending;
}

// Workers bundle the same pre-rendered document instead of reading a local dist directory.
export function seedApplicationShell(html: string): void {
  shellCache.set(process.cwd(), Promise.resolve(html));
}
