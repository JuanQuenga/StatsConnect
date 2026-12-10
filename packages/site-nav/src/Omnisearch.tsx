import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { hubGame, type GameShellId, type GameSiteShellId } from "@statsconnect/site-theme/games";
import {
  entityLabel,
  isOmnisearchShortcut,
  type OmnisearchItem,
  type OmnisearchProvider,
  type OmnisearchSectionId,
} from "./omnisearch-model";
import type { SiteNavigationLinkAdapter } from "./SiteNavigation";

export type OmnisearchLabels = {
  /** Accessible name of the dialog and the input. */
  label: string;
  placeholder: string;
  close: string;
  sections: Record<OmnisearchSectionId, string>;
  searching: string;
  /** Shown when no name provider is wired: only tags can be opened. */
  tagHint: string;
  /** Shown before the user types, when there is nothing tracked or recent. */
  emptyHint: string;
  noResults: (query: string) => string;
  error: string;
};

export type OmnisearchProps = {
  currentSite: GameShellId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The app's router link: same-game results navigate through it. */
  linkAdapter: SiteNavigationLinkAdapter;
  /** Origin used to build cross-game links (production hosts vs preview paths). */
  hubOrigin?: string;
  /** Name search per Game Site. Without any, only tag rows and a hint show. */
  providers?: readonly OmnisearchProvider[];
  /** Profile Tracking: the signed-in account's tracked profiles. */
  tracked?: readonly OmnisearchItem[];
  /** The Game Site's Personalization Store: recent visits. */
  recent?: readonly OmnisearchItem[];
  labels?: Partial<OmnisearchLabels>;
  /** Called after a result is chosen, before navigation. */
  onNavigate?: () => void;
  /** Debounce before providers run, in milliseconds. */
  debounceMs?: number;
};

export type OmnisearchTriggerProps = {
  onOpen: () => void;
  expanded?: boolean;
  label?: string;
  placeholder?: string;
  className?: string;
  /** Hides the shortcut hint, e.g. in a narrow hero slot. */
  hideShortcut?: boolean;
};

let prefetchedDialog: Promise<typeof import("./OmnisearchDialog")> | null = null;
function loadOmnisearchDialog() {
  prefetchedDialog ??= import("./OmnisearchDialog");
  return prefetchedDialog;
}

const LazyOmnisearchDialog = lazy(loadOmnisearchDialog);

function placeholderFor(site: GameShellId): string {
  // The Hub has no single group noun (clan, club), so it asks for a player or tag.
  if (site === hubGame.shellId) return "Search a player or #tag";
  return `Search player, ${entityLabel(site as GameSiteShellId, "group").toLowerCase()} or #tag`;
}

export function defaultOmnisearchLabels(currentSite: GameShellId): OmnisearchLabels {
  return {
    label: "Search StatsConnect",
    placeholder: placeholderFor(currentSite),
    close: "Close search",
    sections: { tag: "Open tag", results: "Results", tracked: "Tracked", recent: "Recent" },
    searching: "Searching…",
    tagHint: "Paste a #tag to open a profile in any game.",
    emptyHint: "Type a name or paste a #tag.",
    noResults: (query) => `No matches for “${query}”.`,
    error: "Name search is unavailable right now. Tags still work.",
  };
}

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

/** Opens the Omnisearch on `⌘K` / `Ctrl+K`, or on `/` outside text fields. */
export function useOmnisearchShortcut(onOpen: () => void, enabled = true): void {
  const latest = useRef(onOpen);
  latest.current = onOpen;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isOmnisearchShortcut({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        defaultPrevented: event.defaultPrevented,
        isComposing: event.isComposing,
        typing: isTypingTarget(event.target),
      })) return;
      event.preventDefault();
      void loadOmnisearchDialog();
      latest.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

export function SearchGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>;
}

/** The search-field-shaped button that opens the Omnisearch. */
export function OmnisearchTrigger({ onOpen, expanded, label, placeholder, className, hideShortcut }: OmnisearchTriggerProps) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMacPlatform()), []);
  const prefetch = () => { void loadOmnisearchDialog(); };
  return (
    <button
      type="button"
      className={["sc-omni-trigger", className].filter(Boolean).join(" ")}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-keyshortcuts="Meta+K Control+K /"
      aria-label={label ?? "Search StatsConnect"}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onClick={onOpen}
    >
      <SearchGlyph />
      <span className="sc-omni-trigger__placeholder">{placeholder ?? "Search player, clan or #tag"}</span>
      {hideShortcut ? null : <kbd className="sc-omni-kbd" aria-hidden="true">{mac ? "⌘K" : "Ctrl K"}</kbd>}
    </button>
  );
}

/**
 * The Site Navigation's search dialog, lazily loaded on first open so initial
 * route bundles stay lean. Prefetches on trigger hover/focus.
 */
export function Omnisearch(props: OmnisearchProps) {
  const [mounted, setMounted] = useState(props.open);
  useEffect(() => {
    if (props.open && !mounted) setMounted(true);
  }, [props.open, mounted]);

  if (!mounted && !props.open) return null;
  return (
    <Suspense fallback={null}>
      <LazyOmnisearchDialog {...props} />
    </Suspense>
  );
}
