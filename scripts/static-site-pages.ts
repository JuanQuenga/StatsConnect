import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { injectDocumentHead, injectStaticBody, sitePageParts } from "../shared/site-page-html.ts";
import { siteShellRoutes, type SiteId } from "../shared/site-routes.ts";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));

export const staticPagesDirectory = "pages";

/** Maps a site + canonical route path to its on-disk HTML file path relative to dist/. */
export function staticPageFilePath(site: SiteId, routePath: string): string {
  const suffix = routePath === "/" ? "/index.html" : `${routePath}.html`;
  return `${staticPagesDirectory}/${site}${suffix}`;
}

/** Maps a site + canonical route path to its Vercel cleanUrls route destination. */
export function staticPageDestination(site: SiteId, routePath: string): string {
  const suffix = routePath === "/" ? "" : routePath;
  return `/${staticPagesDirectory}/${site}${suffix}`;
}

/**
 * Pre-renders every static site-shell route (Hub, CR, BS) from the built
 * root shell into `dist/pages/{site}/...` so Vercel Edge CDN serves them
 * directly without invoking `/api/site-shell` or routing middleware.
 */
export function writeStaticSitePages(rootDirectory = repositoryRoot): void {
  const shell = readFileSync(path.join(rootDirectory, "dist/index.html"), "utf8");

  const writePage = (filePathRelativeToDist: string, html: string) => {
    const filePath = path.join(rootDirectory, "dist", filePathRelativeToDist.replace(/^\/+/, ""));
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, html, "utf8");
  };

  writePage(staticPageFilePath("hub", "/"), shell);

  for (const site of ["cr", "bs", "hub"] as const) {
    for (const route of siteShellRoutes(site)) {
      const parts = sitePageParts(site, route.path);
      if (!parts) throw new Error(`Missing static site page parts for ${site}:${route.path}`);
      const withHead = injectDocumentHead(shell, parts.tags);
      const html = parts.body ? injectStaticBody(withHead, parts.body) : withHead;
      writePage(staticPageFilePath(site, route.path), html);
    }
  }
}
