import {
  injectDocumentHead,
  injectStaticBody,
  pageHeadTags,
  resolveSiteRoute,
  sitePageParts,
  staticBodyStyles,
  type SitePageParts,
} from "../shared/site-page-html.ts";
import { applicationShell } from "./profile-metadata.ts";

/** Game-site shell documents stay valid at the edge for a day and refresh in the background. */
export const siteCacheControl = "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800";

export {
  injectStaticBody,
  pageHeadTags,
  resolveSiteRoute,
  sitePageParts,
  staticBodyStyles,
  type SitePageParts,
};

export async function sitePageDocument(game: string | null, route: string | null): Promise<string | undefined> {
  const parts = sitePageParts(game, route);
  if (!parts) return undefined;
  const shell = await applicationShell();
  const document = injectDocumentHead(shell, parts.tags);
  return parts.body ? injectStaticBody(document, parts.body) : document;
}
