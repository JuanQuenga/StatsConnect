import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, CardBody, CardHeader, DataTable, EmptyState, Input, Notice, Page, PageHeader, SectionHeader, SiteUiLink, Skeleton, SkeletonText, StatCard, StatGrid } from "@statsconnect/site-ui";
import { DeckStrip } from "@/components/network/DeckStrip";
import { usePersonalization } from "@/components/personalization/PersonalizationProvider";
import type { Card as ClashCard, Player } from "@/lib/clash/domain";
import { usePlayerAcquisition } from "@/lib/clash/profileAcquisition";
import { normalizeTag } from "@/lib/clash/tag";
import { isConvexConfigured } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useI18n } from "@/lib/i18n";
import type { FavoriteProfile, RecentProfile } from "@/lib/recentProfiles";
import { useRouter } from "@/lib/router";

export default function PlayerComparePage() {
  const router = useRouter();
  const { t } = useI18n();
  const personalization = usePersonalization();
  const [draftA, setDraftA] = useState("");
  const [draftB, setDraftB] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [formError, setFormError] = useState("");
  const favorites: FavoriteProfile[] = personalization.profiles
    .filter((profile) => profile.kind === "players")
    .map(({ tag, name, clan }) => ({ kind: "players" as const, tag, name, clan }));
  const recents = personalization.recents;

  useDocumentHead({
    title: "Compare Players | StatsConnect · Clash Royale statistics",
    description: "Compare two Clash Royale players side by side.",
  });

  useEffect(() => {
    if (!router.isReady || initialized) return;
    const available = uniqueProfiles([...favorites, ...recents.filter((profile) => profile.kind === "players")]);
    setDraftA(queryInput(router.query.a) || tagInput(available[0]?.tag));
    setDraftB(queryInput(router.query.b) || tagInput(available.find((profile) => profile.tag !== available[0]?.tag)?.tag));
    setInitialized(true);
  }, [favorites, initialized, recents, router.isReady, router.query.a, router.query.b]);

  const queryA = queryTag(router.query.a);
  const queryB = queryTag(router.query.b);
  const queryError = router.isReady ? queryValidationError(router.query.a, "First player") || queryValidationError(router.query.b, "Second player") : "";
  const queryPairError = queryA && queryB && queryA === queryB ? "Choose two different players to compare." : "";
  const visibleError = formError || queryError || queryPairError;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const a = validateTag(draftA, "First player");
    const b = validateTag(draftB, "Second player");
    if (a.error || b.error) {
      setFormError(a.error || b.error || "Enter two valid player tags.");
      return;
    }
    if (a.tag === b.tag) {
      setFormError("Choose two different players to compare.");
      return;
    }
    setFormError("");
    void router.replace({ pathname: "/players/compare", query: { a: a.tag, b: b.tag } }, undefined, { shallow: true });
  }

  const suggestions = uniqueProfiles([...favorites, ...recents.filter((profile) => profile.kind === "players")]);

  return (
    <Page className="cr-compare">
      <PageHeader title="Compare players" description="Put two profiles side by side and see where each player leads." />
      <form className="cr-compare__form" onSubmit={submit} noValidate aria-label={t("compare.form")}>
        <Input size="sm" value={draftA} onChange={(event) => setDraftA(event.target.value)} placeholder="#PLAYER_TAG" list="player-suggestions" aria-label="First player" />
        <span className="cr-compare__vs sc-caption" aria-hidden="true">vs</span>
        <Input size="sm" value={draftB} onChange={(event) => setDraftB(event.target.value)} placeholder="#PLAYER_TAG" list="player-suggestions" aria-label="Second player" />
        <Button type="submit" size="sm" variant="primary">Compare</Button>
        <datalist id="player-suggestions">
          {suggestions.map((profile) => (
            <option key={profile.tag} value={tagInput(profile.tag)} label={`${profile.name}${profile.clan ? ` · ${profile.clan}` : ""}`} />
          ))}
        </datalist>
      </form>
      {visibleError ? <Notice tone="negative" role="alert">{visibleError}</Notice> : null}
      {favorites.length || recents.length ? (
        <p className="sc-caption">Suggestions come from your <strong>favorites</strong> and recently viewed profiles.</p>
      ) : null}

      {!isConvexConfigured ? <PageSetupNotice /> : null}
      {isConvexConfigured && queryA && queryB && !visibleError ? <ComparisonResults tagA={queryA} tagB={queryB} /> : null}
      {isConvexConfigured && router.isReady && (!queryA || !queryB) && !visibleError ? (
        <EmptyState title="Choose two players" detail="Enter two player tags above, or select profiles from your favorites and recents." />
      ) : null}
    </Page>
  );
}

/** The setup state inside the page (the page keeps its own `h1`). */
function PageSetupNotice() {
  const { t } = useI18n();
  return <Notice tone="warning" title={`${t("state.setupTitle")}: player comparisons`}>{t("state.setupCopy")}</Notice>;
}

function ComparisonResults({ tagA, tagB }: { tagA: string; tagB: string }) {
  const { t } = useI18n();
  const first = usePlayerAcquisition(tagA);
  const second = usePlayerAcquisition(tagB);

  if (first.isLoading || second.isLoading) {
    return (
      <div className="sc-stack" role="status" aria-live="polite">
        <p className="sc-muted">{t("common.loading")} player comparison…</p>
        <div className="cr-two-up" aria-hidden="true">
          <Skeleton shape="block" height={120} />
          <Skeleton shape="block" height={120} />
        </div>
        <Card><CardBody><SkeletonText lines={6} /></CardBody></Card>
      </div>
    );
  }
  if (first.errorMessage || second.errorMessage) return <Notice tone="negative" title={t("state.errorTitle")}>{first.errorMessage ?? second.errorMessage ?? "Player comparison failed."}</Notice>;
  if (!first.data || !second.data) return <Notice tone="negative" title={t("state.errorTitle")}>No player data was returned.</Notice>;

  return <ComparisonView first={first.data} second={second.data} />;
}

function ComparisonView({ first, second }: { first: Player; second: Player }) {
  const metrics = comparisonMetrics(first, second);
  const rows: ComparisonRow[] = [
    ...metrics,
    { label: "Clan", firstText: first.clan, secondText: second.clan },
    { label: "Arena", firstText: first.arena, secondText: second.arena },
  ];
  const leads = [metrics.filter((item) => item.firstBetter).length, metrics.filter((item) => item.secondBetter).length];
  return (
    <>
      <div className="cr-two-up">
        <PlayerSummary player={first} leads={leads[0]} of={metrics.length} />
        <PlayerSummary player={second} leads={leads[1]} of={metrics.length} />
      </div>
      <section className="sc-stack" aria-labelledby="compare-metrics">
        <SectionHeader id="compare-metrics" title="Profile comparison" />
        <DataTable<ComparisonRow>
          className="cr-compare__table"
          columns={[
            { key: "metric", header: "Stat", role: "entity", cell: (row) => <span className="cr-compare__label">{row.label}</span> },
            { key: "first", header: first.name, role: "metric", primary: true, width: "30%", cell: (row) => <ComparisonValue row={row} side="first" /> },
            { key: "second", header: second.name, role: "metric", pinned: true, width: "30%", cell: (row) => <ComparisonValue row={row} side="second" /> },
          ]}
          rows={rows}
          getRowKey={(row) => row.label}
          caption={`Profile comparison: ${first.name} and ${second.name}`}
          stickyHeader={false}
        />
        <p className="sc-caption">▲ marks the player who leads that stat. Fewer losses counts as leading.</p>
      </section>
      <DeckComparison first={first} second={second} />
    </>
  );
}

function PlayerSummary({ player, leads, of }: { player: Player; leads: number; of: number }) {
  const stats = numericStats(player);
  return (
    <Card aria-labelledby={`compare-${player.tag}`}>
      <CardHeader
        title={<span id={`compare-${player.tag}`}><SiteUiLink className="sc-link-quiet" href={`/players/${player.tag}`}>{player.name}</SiteUiLink></span>}
        action={<span className="sc-caption sc-num">#{player.tag}</span>}
      />
      <CardBody className="sc-stack">
        <p className="sc-caption">{player.clan} · {player.arena}</p>
        <StatGrid columns={3}>
          <StatCard label="Trophies" value={player.trophies === undefined ? "—" : player.trophies.toLocaleString()} />
          <StatCard label="Win rate" value={stats.winRate === undefined ? "—" : `${stats.winRate.toFixed(1)}%`} />
          <StatCard label="Leads" value={`${leads} / ${of}`} />
        </StatGrid>
      </CardBody>
    </Card>
  );
}

type ComparisonRow = {
  label: string;
  first?: number;
  second?: number;
  firstBetter?: boolean;
  secondBetter?: boolean;
  format?: (value: number) => string;
  firstText?: string;
  secondText?: string;
};

function ComparisonValue({ row, side }: { row: ComparisonRow; side: "first" | "second" }) {
  const text = side === "first" ? row.firstText : row.secondText;
  if (!row.format) return <span className="cr-compare__text">{text ?? "—"}</span>;
  const value = side === "first" ? row.first : row.second;
  const better = side === "first" ? row.firstBetter : row.secondBetter;
  if (value === undefined) return <span className="sc-muted">Not reported</span>;
  return (
    <span className={better ? "cr-compare__lead" : undefined}>
      {better ? <span className="cr-compare__mark" aria-hidden="true">▲ </span> : null}
      {row.format(value)}
      {better ? <span className="sc-visually-hidden"> (leads)</span> : null}
    </span>
  );
}

function DeckComparison({ first, second }: { first: Player; second: Player }) {
  const firstKeys = new Set(first.deck.map(cardKey));
  const shared = second.deck.filter((card) => firstKeys.has(cardKey(card)));
  return (
    <section className="sc-stack" aria-labelledby="compare-decks">
      <SectionHeader id="compare-decks" title="Current decks" action={<span className="sc-caption sc-num">{shared.length} shared {shared.length === 1 ? "card" : "cards"}</span>} />
      <div className="cr-two-up">
        <DeckPanel player={first} />
        <DeckPanel player={second} />
      </div>
      {shared.length ? <p className="sc-caption">Shared: {shared.map((card) => card.name).join(", ")}</p> : null}
    </section>
  );
}

function DeckPanel({ player }: { player: Player }) {
  return (
    <Card>
      <CardHeader level={3} title={player.name} action={<SiteUiLink className="sc-link" href={`/players/${player.tag}`}>Full profile</SiteUiLink>} />
      <CardBody>
        {player.deck.length
          ? <DeckStrip cards={player.deck} label={`${player.name}'s current deck`} />
          : <EmptyState compact title="No current deck available." />}
      </CardBody>
    </Card>
  );
}

type ComparisonMetric = Required<Pick<ComparisonRow, "label" | "format">> & Pick<ComparisonRow, "first" | "second"> & { firstBetter: boolean; secondBetter: boolean };

function comparisonMetrics(first: Player, second: Player): ComparisonMetric[] {
  const firstStats = numericStats(first);
  const secondStats = numericStats(second);
  return [
    metric("Trophies", first.trophies, second.trophies),
    metric("Best trophies", first.bestTrophies, second.bestTrophies),
    metric("Wins", firstStats.wins, secondStats.wins),
    metric("Losses", firstStats.losses, secondStats.losses, "lower"),
    metric("Win rate", firstStats.winRate, secondStats.winRate, "higher", (value) => `${value.toFixed(1)}%`),
    metric("Three-crown wins", firstStats.threeCrownWins, secondStats.threeCrownWins),
    metric("King level", first.level, second.level),
    metric("Cards found", first.cards.length, second.cards.length),
    metric("Donations", firstStats.donations, secondStats.donations),
  ].filter((item) => item.first !== undefined || item.second !== undefined);
}

function metric(
  label: string,
  first: number | undefined,
  second: number | undefined,
  direction: "higher" | "lower" = "higher",
  format: (value: number) => string = (value) => value.toLocaleString(),
): ComparisonMetric {
  return {
    label,
    first,
    second,
    firstBetter: first !== undefined && second !== undefined && first !== second && (direction === "higher" ? first > second : first < second),
    secondBetter: first !== undefined && second !== undefined && first !== second && (direction === "higher" ? second > first : second < first),
    format,
  };
}

function numericStats(player: Player) {
  const wins = statNumber(player, "Wins");
  const losses = statNumber(player, "Losses");
  return {
    wins,
    losses,
    threeCrownWins: statNumber(player, "3 crown wins"),
    donations: statNumber(player, "Total donations"),
    winRate: wins !== undefined && losses !== undefined && wins + losses > 0 ? (wins / (wins + losses)) * 100 : undefined,
  };
}

function statNumber(player: Player, label: string) {
  const source = player.stats[label];
  if (!source) return undefined;
  const value = Number.parseInt(source.replaceAll(",", ""), 10);
  return Number.isFinite(value) ? value : undefined;
}

function cardKey(card: ClashCard) {
  return typeof card.id === "number" ? `id:${card.id}` : `name:${card.name.toLowerCase()}`;
}

function validateTag(input: string, label: string) {
  try {
    return { tag: normalizeTag(input), error: "" };
  } catch {
    return { tag: "", error: `${label}: enter a valid Clash Royale tag, such as #2PP or #P0LYQ.` };
  }
}

function queryTag(value: string | string[] | undefined) {
  if (typeof value !== "string") return "";
  try {
    return normalizeTag(value);
  } catch {
    return "";
  }
}

function queryValidationError(value: string | string[] | undefined, label: string) {
  if (typeof value !== "string" || !value) return "";
  try {
    normalizeTag(value);
    return "";
  } catch {
    return `${label}: enter a valid Clash Royale tag, such as #2PP or #P0LYQ.`;
  }
}

function queryInput(value: string | string[] | undefined) {
  if (typeof value !== "string") return "";
  return value ? tagInput(value) : "";
}

function tagInput(tag: string | undefined) {
  if (!tag) return "";
  try {
    return `#${normalizeTag(tag)}`;
  } catch {
    return tag;
  }
}

function uniqueProfiles(profiles: Array<FavoriteProfile | RecentProfile>) {
  return profiles.filter(
    (profile, index) => profiles.findIndex((item) => item.kind === profile.kind && storedTag(item.tag) === storedTag(profile.tag)) === index,
  );
}

function storedTag(tag: string) {
  return tag.replace(/^#/, "").toUpperCase();
}
