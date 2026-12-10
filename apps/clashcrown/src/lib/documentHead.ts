import { useEffect } from "react";
import { gameRoutePath } from "@statsconnect/site-nav";

export type DocumentMeta = { attribute: "name" | "property"; key: string; content: string };

export type DocumentHead = {
  title?: string;
  /** `<meta name="description">`. */
  description?: string;
  /** `<meta name="robots">`. */
  robots?: string;
  /** Any further `<meta name|property>` tags. */
  meta?: readonly DocumentMeta[];
  /** In-app path; rendered as an absolute URL under the Game Site base path. */
  canonical?: string;
};

/**
 * Document head management for the Clash Royale Game Site: sets the title,
 * meta tags and canonical link while the calling component is mounted and
 * restores the previous values on unmount. Static pre-rendered heads come from
 * `shared/site-page-html.ts`; this keeps the live document in step after
 * client-side navigation.
 */
export function useDocumentHead({ title, description, robots, meta = [], canonical }: DocumentHead): void {
  const entries: DocumentMeta[] = [
    ...(description !== undefined ? [{ attribute: "name" as const, key: "description", content: description }] : []),
    ...(robots !== undefined ? [{ attribute: "name" as const, key: "robots", content: robots }] : []),
    ...meta,
  ];
  const signature = JSON.stringify(entries);

  useEffect(() => {
    const previousTitle = document.title;
    if (title) document.title = title;

    const changes = entries.map((item) => {
      const existing = Array.from(document.head.querySelectorAll("meta")).find(
        (element) => element.getAttribute(item.attribute) === item.key,
      );
      const element = existing ?? document.createElement("meta");
      const previousContent = existing?.getAttribute("content") ?? null;

      if (!existing) {
        element.setAttribute(item.attribute, item.key);
        document.head.append(element);
      }
      element.setAttribute("content", item.content);
      return { element, created: !existing, previousContent };
    });

    const existingCanonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const canonicalElement = canonical ? (existingCanonical ?? document.createElement("link")) : null;
    const previousCanonical = existingCanonical?.getAttribute("href") ?? null;
    if (canonicalElement && canonical) {
      if (!existingCanonical) {
        canonicalElement.rel = "canonical";
        document.head.append(canonicalElement);
      }
      canonicalElement.href = new URL(
        gameRoutePath("clash-royale", import.meta.env.BASE_URL, window.location.hostname, canonical),
        window.location.origin,
      ).toString();
    }

    return () => {
      if (title) document.title = previousTitle;
      for (const change of changes) {
        if (change.created) change.element.remove();
        else if (change.previousContent === null) change.element.removeAttribute("content");
        else change.element.setAttribute("content", change.previousContent);
      }
      if (canonicalElement) {
        if (!existingCanonical) canonicalElement.remove();
        else if (previousCanonical === null) canonicalElement.removeAttribute("href");
        else canonicalElement.setAttribute("href", previousCanonical);
      }
    };
    // `entries` is captured through its serialised signature.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, signature, canonical]);
}

