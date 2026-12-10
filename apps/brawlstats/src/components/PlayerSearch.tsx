import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useId, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import { SiteSearch } from "@statsconnect/site-nav";
import { profileIconUrl } from "@/lib/artwork";
import { brawlData } from "@/lib/game-data";
import { normalizeTag, trophies } from "@/lib/format";
import { rememberRecentProfile } from "@/lib/preferences";
import type { PlayerDirectoryResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { searchKeyAction } from "@/lib/search-keyboard";

type SearchKind = "players" | "clubs";

type PlayerSearchProps = {
  initialValue?: string;
  placeholder?: string;
  buttonLabel?: string;
  clubButtonLabel?: string;
  compact?: boolean;
  className?: string;
  onNavigate?: () => void;
};

export function PlayerSearch({
  initialValue = "",
  placeholder,
  buttonLabel,
  clubButtonLabel,
  compact = false,
  className,
  onNavigate,
}: PlayerSearchProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const suggestionsId = useId();
  const [value, setValue] = useState(initialValue);
  const [debounced, setDebounced] = useState(initialValue.trim());
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [kind, setKind] = useState<SearchKind>("players");
  const [error, setError] = useState("");
  const errorId = useId();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [value]);

  const searchQuery = useQuery({
    ...brawlData.playerSearch(debounced, 8),
    enabled: kind === "players" && debounced.length >= 2,
  });

  const choices = useMemo(() => {
    const players = searchQuery.data?.players || [];
    const possibleTag = searchQuery.data?.possibleTag;
    const foundTag = possibleTag && players.some((player) => player.tag === possibleTag);
    return {
      players,
      tag: possibleTag && !foundTag ? possibleTag : undefined,
      count: players.length + (possibleTag && !foundTag ? 1 : 0),
    };
  }, [searchQuery.data]);

  function navigateToPlayer(tag: string) {
    const match = choices.players.find((player) => player.tag === tag.replace(/^#/, ""));
    rememberRecentProfile({
      tag,
      name: match?.name,
      iconId: match?.iconId,
      trophies: match?.trophies,
    });
    onNavigate?.();
    void navigate({ to: "/players", search: { tag: `#${tag.replace(/^#/, "")}` } });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const raw = value.trim();
    if (!raw) return;
    // The Brawl Stars API only looks clubs up by tag, so the club lane is tag-only.
    if (kind === "clubs") {
      const tag = normalizeTag(raw);
      if (!tag) return setError(t("search.clubTagError"));
      setError("");
      onNavigate?.();
      void navigate({ to: "/clubs", search: { tag } });
      return;
    }
    if (raw.startsWith("#")) {
      const tag = normalizeTag(raw);
      if (tag) return navigateToPlayer(tag);
    }
    onNavigate?.();
    void navigate({ to: "/players", search: { q: raw } });
  }

  function choose(index: number) {
    if (choices.tag && index === 0) return navigateToPlayer(choices.tag);
    const playerIndex = index - (choices.tag ? 1 : 0);
    const player = choices.players[playerIndex];
    if (player) navigateToPlayer(player.tag);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const action = searchKeyAction({ key: event.key, count: choices.count, activeIndex, open: showResults });
    if (action.kind === "none") return;
    event.preventDefault();
    switch (action.kind) {
      case "highlight":
        setActiveIndex(action.index);
        break;
      case "choose":
        choose(action.index);
        break;
      case "dismiss":
        setFocused(false);
        setActiveIndex(-1);
        break;
    }
  }

  const showResults = kind === "players" && focused && debounced.length >= 2;

  return (
    <div className={cn("relative", className)}>
      <SiteSearch
        compact={compact}
        value={value}
        onValueChange={(next) => {
          setValue(next);
          setError("");
          setFocused(true);
          setActiveIndex(-1);
        }}
        onSubmit={submit}
        label={kind === "players" ? t("search.aria") : t("search.clubPlaceholder")}
        placeholder={kind === "clubs" ? t("search.clubPlaceholder") : placeholder || t("search.placeholder")}
        showContext
        contextVariant="select"
        contextLabel={t("search.type")}
        contextOptions={[
          { value: "players", label: t("common.players") },
          { value: "clubs", label: t("common.clubs") },
        ]}
        contextValue={kind}
        onContextChange={(next) => {
          setKind(next);
          setError("");
          setActiveIndex(-1);
        }}
        submitLabel={(kind === "clubs" ? clubButtonLabel : buttonLabel) || t("common.search")}
        submitIcon={<Search />}
        inputProps={{
          autoComplete: "off",
          "aria-invalid": Boolean(error),
          "aria-describedby": error ? errorId : undefined,
          role: "combobox",
          "aria-autocomplete": "list",
          "aria-expanded": showResults,
          "aria-controls": showResults ? suggestionsId : undefined,
          "aria-activedescendant": showResults && activeIndex >= 0 && activeIndex < choices.count
            ? `${suggestionsId}-${activeIndex}`
            : undefined,
          onFocus: () => setFocused(true),
          onBlur: () => window.setTimeout(() => setFocused(false), 120),
          onKeyDown,
        }}
      />

      {error ? <p id={errorId} role="alert" className="mt-2 text-sm font-semibold text-destructive">{error}</p> : null}
      {showResults ? (
        <div
          id={suggestionsId}
          role="listbox"
          aria-label={t("search.aria")}
          aria-busy={searchQuery.isLoading}
          className="absolute top-full right-0 left-0 z-50 mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-card border border-input bg-popover shadow-floating"
        >
            {searchQuery.isLoading ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">{t("search.searching")}</p>
            ) : null}
            {choices.tag ? (
              <button
                type="button"
                id={`${suggestionsId}-0`}
                role="option"
                aria-selected={activeIndex === 0}
                tabIndex={-1}
                onMouseDown={() => choose(0)}
                className={cn(
                  "flex w-full items-center gap-3 border-b border-border px-3 py-2 text-left hover:bg-[var(--sc-bg-3-hover)]",
                  activeIndex === 0 && "bg-[var(--sc-bg-3-hover)]",
                )}
              >
                <span className="grid size-8 place-items-center rounded-md border border-input text-sm font-semibold text-muted-foreground">#</span>
                <span>
                  <span className="block text-sm font-medium">{t("search.openTag", { tag: choices.tag })}</span>
                  <span className="block text-xs text-muted-foreground">{t("search.exactTag")}</span>
                </span>
              </button>
            ) : null}
            {choices.players.map((player, index) => (
              <PlayerChoice
                key={player.tag}
                id={`${suggestionsId}-${index + (choices.tag ? 1 : 0)}`}
                player={player}
                active={activeIndex === index + (choices.tag ? 1 : 0)}
                onChoose={() => navigateToPlayer(player.tag)}
                noClubLabel={t("common.noTrackedClub")}
              />
            ))}
            {!searchQuery.isLoading && !choices.count ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">{t("search.empty")}</p>
            ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PlayerChoice({
  id,
  player,
  active,
  onChoose,
  noClubLabel,
}: {
  id: string;
  player: PlayerDirectoryResult;
  active: boolean;
  onChoose: () => void;
  noClubLabel: string;
}) {
  return (
    <button
      type="button"
      id={id}
      role="option"
      aria-selected={active}
      tabIndex={-1}
      onMouseDown={onChoose}
      className={cn("flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--sc-bg-3-hover)]", active && "bg-[var(--sc-bg-3-hover)]")}
    >
      <img src={profileIconUrl(player.iconId)} alt="" className="size-8 rounded-md object-contain" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{player.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          #{player.tag} · {player.clubName || noClubLabel}
        </span>
      </span>
      {typeof player.trophies === "number" ? (
        <span className="text-caption tabular-nums text-muted-foreground">{trophies(player.trophies)}</span>
      ) : null}
    </button>
  );
}
