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
import { gameByShellId } from "@statsconnect/site-theme/games";
import { ApplicationLink } from "./ApplicationLink";
import { gameIcon } from "./nav-art";
import {
  createOmnisearchCache,
  flattenSections,
  nextActiveIndex,
  omnisearchCacheKey,
  omnisearchDefaultDebounceMs,
  omnisearchDestination,
  omnisearchSections,
  shouldRunOmnisearchProviders,
  type OmnisearchItem,
  type OmnisearchKey,
  type OmnisearchProvider,
  type OmnisearchResult,
} from "./omnisearch-model";
import { defaultOmnisearchLabels, SearchGlyph, type OmnisearchProps } from "./Omnisearch";

const SESSION_CACHE_PREFIX = "statsconnect.omnisearch.v1:";
const CACHE_TTL_MS = 5 * 60_000;
const memoryCache = createOmnisearchCache({ maxEntries: 50, ttlMs: CACHE_TTL_MS });

function readCachedResults(key: string): readonly OmnisearchItem[] | null {
  const hit = memoryCache.get(key);
  if (hit) return hit;
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { items?: OmnisearchItem[]; expiresAt?: number };
    if (!Array.isArray(parsed.items) || typeof parsed.expiresAt !== "number" || parsed.expiresAt <= Date.now()) {
      sessionStorage.removeItem(`${SESSION_CACHE_PREFIX}${key}`);
      return null;
    }
    memoryCache.set(key, parsed.items);
    return parsed.items;
  } catch {
    return null;
  }
}

function writeCachedResults(key: string, items: readonly OmnisearchItem[]): void {
  memoryCache.set(key, items);
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(
      `${SESSION_CACHE_PREFIX}${key}`,
      JSON.stringify({ items, expiresAt: Date.now() + CACHE_TTL_MS }),
    );
  } catch {
    // Quota or private browsing errors must never break search.
  }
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
    if (!enabled || !shouldRunOmnisearchProviders(trimmed, providersRef.current.length)) {
      setState({ status: "idle" });
      return;
    }
    const key = omnisearchCacheKey(providerKey, trimmed);
    const cached = readCachedResults(key);
    if (cached) {
      setState({ status: "done", query: trimmed, items: cached, failed: false });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading", query: trimmed });
    const timer = window.setTimeout(() => {
      void Promise.allSettled(providersRef.current.map((provider) => provider.search(trimmed, controller.signal))).then((settled) => {
        if (controller.signal.aborted) return;
        const items = settled.flatMap((outcome) => outcome.status === "fulfilled" ? outcome.value : []);
        const failed = settled.some((outcome) => outcome.status === "rejected");
        if (!failed) writeCachedResults(key, items);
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
        <img src={gameIcon(result.game)} alt="" loading="lazy" decoding="async" />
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

export default function OmnisearchDialog({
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
  debounceMs = omnisearchDefaultDebounceMs,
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
    status = shouldRunOmnisearchProviders(trimmed, providers.length) ? labels.noResults(trimmed) : labels.tagHint;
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
