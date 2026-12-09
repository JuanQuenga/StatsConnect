import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { gameByShellId, hubGame, type GameShellId, type GameSiteShellId } from "@statsconnect/site-theme/games";
import { ApplicationLink } from "./ApplicationLink";
import { gameIcon } from "./nav-art";
import {
  entityLabel,
  flattenSections,
  isOmnisearchShortcut,
  nextActiveIndex,
  omnisearchDestination,
  omnisearchMinQuery,
  omnisearchSections,
  type OmnisearchItem,
  type OmnisearchKey,
  type OmnisearchProvider,
  type OmnisearchResult,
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
  return (
    <button
      type="button"
      className={["sc-omni-trigger", className].filter(Boolean).join(" ")}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-keyshortcuts="Meta+K Control+K /"
      aria-label={label ?? "Search StatsConnect"}
      onClick={onOpen}
    >
      <SearchGlyph />
      <span className="sc-omni-trigger__placeholder">{placeholder ?? "Search player, clan or #tag"}</span>
      {hideShortcut ? null : <kbd className="sc-omni-kbd" aria-hidden="true">{mac ? "⌘K" : "Ctrl K"}</kbd>}
    </button>
  );
}

type SearchState =
  | { status: "idle" }
  | { status: "loading"; query: string }
  | { status: "done"; query: string; items: readonly OmnisearchItem[]; failed: boolean };

function useProviderSearch(query: string, providers: readonly OmnisearchProvider[], enabled: boolean, debounceMs: number): SearchState {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const providersRef = useRef(providers);
  providersRef.current = providers;
  const providerKey = providers.map((provider) => provider.game).join(",");

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || !providerKey || trimmed.length < omnisearchMinQuery) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading", query: trimmed });
    const timer = window.setTimeout(() => {
      void Promise.allSettled(providersRef.current.map((provider) => provider.search(trimmed, controller.signal))).then((settled) => {
        if (controller.signal.aborted) return;
        const items = settled.flatMap((outcome) => outcome.status === "fulfilled" ? outcome.value : []);
        const failed = settled.some((outcome) => outcome.status === "rejected");
        setState({ status: "done", query: trimmed, items, failed });
      });
    }, debounceMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, providerKey, enabled, debounceMs]);

  return state;
}

function ResultContent({ result, active, isTagRow }: { result: OmnisearchResult; active: boolean; isTagRow: boolean }) {
  return (
    <>
      <span className="sc-omni__game">
        <img src={gameIcon(result.game)} alt="" />
        <span>{result.gameLabel}</span>
      </span>
      <span className="sc-omni__main">
        {isTagRow ? (
          <span className="sc-omni__name"><span className="sc-omni__entity">{result.entityLabel}</span> {result.name}</span>
        ) : (
          <>
            <span className="sc-omni__name">{result.name}</span>
            <span className="sc-omni__detail">{result.detail ?? (result.tag ? `${result.entityLabel} · #${result.tag.replace(/^#/, "").toUpperCase()}` : result.entityLabel)}</span>
          </>
        )}
      </span>
      <kbd className="sc-omni-kbd sc-omni__enter" aria-hidden="true" data-visible={active ? "" : undefined}>↵</kbd>
    </>
  );
}

/**
 * The Site Navigation's search dialog. Input matching the Supercell tag alphabet
 * offers "open tag" rows per game; anything else runs the host app's name
 * providers. Empty input shows tracked profiles, then recent visits.
 */
export function Omnisearch({
  currentSite,
  open,
  onOpenChange,
  linkAdapter: LinkAdapter,
  hubOrigin,
  providers = [],
  tracked = [],
  recent = [],
  labels: labelOverrides,
  onNavigate,
  debounceMs = 200,
}: OmnisearchProps) {
  const labels = useMemo(() => ({ ...defaultOmnisearchLabels(currentSite), ...labelOverrides }), [currentSite, labelOverrides]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const statusId = `${baseId}-status`;
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const search = useProviderSearch(query, providers, open, debounceMs);
  const trimmed = query.trim();

  const sections = useMemo(() => omnisearchSections({
    query,
    currentSite,
    results: search.status === "done" && search.query === trimmed ? search.items : [],
    tracked,
    recent,
  }), [query, trimmed, currentSite, search, tracked, recent]);
  const results = useMemo(() => flattenSections(sections), [sections]);

  // Typing resets the highlight to the first row so Enter opens the best match.
  // Late provider results keep the user's place, clamped to the new list.
  useEffect(() => {
    setActiveIndex(trimmed && results.length ? 0 : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmed]);
  useEffect(() => {
    setActiveIndex((current) => {
      if (!results.length) return -1;
      if (current < 0) return trimmed ? 0 : -1;
      return Math.min(current, results.length - 1);
    });
  }, [results.length, trimmed]);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery("");
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      const opener = returnFocusRef.current;
      returnFocusRef.current = null;
      if (opener?.isConnected) opener.focus();
    }
  }, [open]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const option = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    option?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const choose = (index: number) => {
    const option = listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"] a`);
    option?.click();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Tab") {
      // Focus trap: the input and the close button are the dialog's only stops;
      // options are reached with the arrow keys (aria-activedescendant).
      event.preventDefault();
      const next = document.activeElement === inputRef.current ? closeRef.current : inputRef.current;
      next?.focus();
      return;
    }
    if (event.target !== inputRef.current) return;
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key)
      || ((event.key === "Home" || event.key === "End") && event.ctrlKey)) {
      event.preventDefault();
      setActiveIndex((current) => nextActiveIndex(current, results.length, event.key as OmnisearchKey));
      return;
    }
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (activeIndex >= 0) choose(activeIndex);
    }
  };

  const chosen = () => {
    onNavigate?.();
    close();
  };

  let status: ReactNode = null;
  if (!trimmed) {
    if (!results.length) status = providers.length ? labels.emptyHint : labels.tagHint;
  } else if (search.status === "loading" || (search.status === "done" && search.query !== trimmed)) {
    status = labels.searching;
  } else if (search.status === "done" && search.failed && !results.length) {
    status = labels.error;
  } else if (!results.length) {
    status = providers.length && trimmed.length >= omnisearchMinQuery ? labels.noResults(trimmed) : labels.tagHint;
  } else if (!providers.length && !sections.some((section) => section.id === "results")) {
    status = labels.tagHint;
  }

  const activeId = activeIndex >= 0 && results[activeIndex] ? `${baseId}-option-${activeIndex}` : undefined;
  let index = -1;

  return (
    <dialog
      ref={dialogRef}
      className="sc-omni"
      data-game={gameByShellId(currentSite).id}
      aria-label={labels.label}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        // A click on the backdrop (the dialog box itself, outside the panel) closes.
        if (event.target === event.currentTarget) close();
      }}
    >
      {open ? (
        <div className="sc-omni__panel">
          <div className="sc-omni__field">
            <SearchGlyph />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label={labels.label}
              aria-expanded={results.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeId}
              aria-describedby={status ? statusId : undefined}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder={labels.placeholder}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button ref={closeRef} type="button" className="sc-omni__close" aria-label={labels.close} onClick={close}>
              <kbd className="sc-omni-kbd">esc</kbd>
            </button>
          </div>
          <div ref={listRef} id={listId} role="listbox" aria-label={labels.label} className="sc-omni__list">
            {sections.map((section) => {
              const headingId = `${baseId}-${section.id}`;
              return (
                <div key={section.id} role="group" aria-labelledby={headingId} className="sc-omni__group">
                  <div id={headingId} role="presentation" className="sc-omni__heading">{labels.sections[section.id]}</div>
                  {section.results.map((result) => {
                    index += 1;
                    const optionIndex = index;
                    const active = optionIndex === activeIndex;
                    const destination = omnisearchDestination(result, currentSite, hubOrigin);
                    const content = <ResultContent result={result} active={active} isTagRow={section.id === "tag"} />;
                    return (
                      <div
                        key={result.key}
                        id={`${baseId}-option-${optionIndex}`}
                        role="option"
                        aria-selected={active}
                        data-index={optionIndex}
                        className="sc-omni__option"
                        onMouseMove={() => { if (!active) setActiveIndex(optionIndex); }}
                      >
                        {destination.kind === "app" ? (
                          <LinkAdapter href={destination.href} className="sc-omni__link" onNavigate={chosen}>{content}</LinkAdapter>
                        ) : (
                          <ApplicationLink href={destination.href} className="sc-omni__link" tabIndex={-1} onClick={chosen}>{content}</ApplicationLink>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <p id={statusId} className="sc-omni__status" role="status" aria-live="polite">{status}</p>
        </div>
      ) : null}
    </dialog>
  );
}
