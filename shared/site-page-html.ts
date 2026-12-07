import { brawlPageContent, type BrawlPageContent } from "./brawl-page-content.ts";
import { clashDeckContent } from "./clash-deck-content.ts";
import { siteOrigin, siteShellRoutes, type SiteId, type StaticRoute } from "./site-routes.ts";

export type SitePageParts = Readonly<{
  body: string | undefined;
  tags: readonly string[];
}>;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] ?? character));
}

/** Replace the shell's title, description, canonical, and social tags with route-specific ones. */
export function injectDocumentHead(shell: string, tags: readonly string[]): string {
  return shell
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, "")
    .replace(/<meta\b[^>]*(?:property\s*=\s*["']og:|name\s*=\s*["'](?:twitter:|description["']))[^>]*>/gi, "")
    .replace(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/gi, "")
    .replace(/<\/head>/i, () => `${tags.join("\n    ")}\n  </head>`);
}

function normalizeRoutePath(route: string): string {
  if (!route.startsWith("/")) return `/${route}`;
  if (route.length > 1 && route.endsWith("/")) return route.replace(/\/+$/, "");
  return route;
}

export function resolveSiteRoute(
  game: string | null,
  route: string | null,
): { path: string; route: StaticRoute; site: SiteId } | undefined {
  if (game !== "cr" && game !== "bs" && game !== "hub") return undefined;
  const normalized = normalizeRoutePath(route ?? "/");
  const match = siteShellRoutes(game).find((candidate) => candidate.path === normalized);
  if (!match) return undefined;
  return { path: normalized, route: match, site: game };
}

/** Title, description, canonical, and social tags shared by every crawler document. */
export function pageHeadTags(title: string, description: string, url: string): string[] {
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="StatsConnect" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="https://statsconnect.app/og.png" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="https://statsconnect.app/og.png" />`,
  ];
}

export function injectStaticBody(shell: string, body: string): string {
  const root = '<div id="root"></div>';
  if (!shell.includes(root)) return shell;
  return shell.replace(root, `<div id="root">${body}</div>`);
}

const hubLinks = [
  { label: "Connect Clash Royale", path: "/connect/clash-royale" },
  { label: "Connect Brawl Stars", path: "/connect/brawl-stars" },
  { label: "Clash Royale statistics", path: `${siteOrigin("cr")}/` },
  { label: "Brawl Stars statistics", path: `${siteOrigin("bs")}/` },
  { label: "About", path: "/about" },
  { label: "FAQ", path: "/faq" },
  { label: "Data & methodology", path: "/data-methodology" },
  { label: "Privacy", path: "/privacy" },
] as const;

export const staticBodyStyles = `
.sc-static{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 4rem;color:#e8e6ef;font:16px/1.7 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
.sc-static h1{font-size:2rem;line-height:1.2;margin:.25rem 0 1rem}
.sc-static h2{font-size:1.15rem;margin:2rem 0 .5rem;color:#fff}
.sc-static h3{font-size:1rem;margin:1.5rem 0 .5rem;color:#fff}
.sc-static a{color:#c4b5fd;text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
.sc-static nav{display:flex;flex-wrap:wrap;gap:.75rem 1.25rem;margin-top:2rem}
.sc-static p,.sc-static li{color:#c9c5da}
.sc-static ul{padding-left:1.25rem}
.sc-static li+li{margin-top:.35rem}
.sc-static__eyebrow{color:#a78bfa;font-size:.8rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;margin:0}
.sc-static__summary{font-size:1.05rem}
.sc-static__note{margin-top:2.5rem;padding:1rem 1.25rem;border:1px solid #26223c;border-radius:12px;background:#131120;color:#a9a4c0;font-size:.9rem}
`;

function hubStaticBody(route: StaticRoute): string {
  const heading = route.title.replace(/ · StatsConnect$/, "");
  const links = hubLinks
    .filter((link) => link.path !== route.path)
    .map((link) => `<a href="${escapeHtml(link.path)}">${escapeHtml(link.label)}</a>`)
    .join(" ");
  return `
<style>${staticBodyStyles}</style>
<main class="sc-static" lang="en">
  <p class="sc-static__eyebrow">StatsConnect</p>
  <h1>${escapeHtml(heading)}</h1>
  <p class="sc-static__summary">${escapeHtml(route.description)}</p>
  <nav aria-label="StatsConnect">${links}</nav>
</main>`;
}

function researchStaticBody(content: BrawlPageContent | typeof clashDeckContent, game: "Brawl Stars" | "Clash Royale"): string {
  const steps = content.steps.map((step) => `<li><h3>${escapeHtml(step.title)}</h3><p>${escapeHtml(step.copy)}</p></li>`).join("");
  const questions = content.questions.map((item) => `<h3>${escapeHtml(item.question)}</h3><p>${escapeHtml(item.answer)}</p>`).join("");
  const links = content.links.map((link) => `<a href="${escapeHtml(link.path)}">${escapeHtml(link.label)}</a>`).join(" ");
  return `
<style>${staticBodyStyles}</style>
<main class="sc-static" lang="en">
  <p class="sc-static__eyebrow">StatsConnect ${game}</p>
  <h1>${escapeHtml(content.heading)}</h1>
  <p class="sc-static__summary">${escapeHtml(content.intro)}</p>
  <h2>${escapeHtml(content.workflowTitle)}</h2>
  <ol>${steps}</ol>
  ${questions}
  <nav aria-label="Continue researching ${game === "Brawl Stars" ? "brawler picks" : "decks"}">${links} <a href="https://statsconnect.app/data-methodology">Data sources and methodology</a></nav>
  <p class="sc-static__note">${game === "Brawl Stars" ? "Live rotation, filters, and observed statistics load with the interactive app. This explanation does not establish any current picks or rates." : "Observed decks, filters, and the manual builder load with the interactive app. This explanation does not establish any current deck win rates."}</p>
</main>`;
}

/**
 * Head metadata for a known site-shell route, plus static body HTML for Hub
 * routes, the Brawl research pages, and Clash deck discovery so readers see
 * content before JavaScript loads.
 */
export function sitePageParts(game: string | null, route: string | null): SitePageParts | undefined {
  const resolved = resolveSiteRoute(game, route);
  if (!resolved) return undefined;

  const { path, route: staticRoute, site } = resolved;
  const url = `${siteOrigin(site)}${path}`;
  const tags = pageHeadTags(staticRoute.title, staticRoute.description, url);

  const brawlContent = site === "bs"
    ? path === "/maps" ? brawlPageContent.maps : path === "/meta" ? brawlPageContent.meta : undefined
    : undefined;
  const body = brawlContent ? researchStaticBody(brawlContent, "Brawl Stars")
    : site === "cr" && path === "/decks" ? researchStaticBody(clashDeckContent, "Clash Royale")
    : site === "hub" ? hubStaticBody(staticRoute)
    : undefined;
  return { body, tags };
}
