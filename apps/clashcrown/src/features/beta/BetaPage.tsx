import { useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useMutation } from "convex/react";
import {
  Badge,
  Button,
  Card as Panel,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Entity,
  FilterBar,
  Input,
  Notice,
  Page,
  PageHeader,
  RankCell,
  RateBar,
  Select,
  StatCard,
  StatGrid,
  rateScale,
  type DataTableColumn,
} from "@statsconnect/site-ui";
import { CardImage } from "@/components/network/CardImage";
import { DeckStrip } from "@/components/network/DeckStrip";
import { PageSetup } from "@/components/network/PageStates";
import { UNKNOWN_CARD_IMAGE } from "@/lib/clash/assets";
import { META_MODES, modeLabel, type MetaMode } from "@/lib/clash/battles";
import { cardSlug } from "@/lib/clash/cards";
import type { Card } from "@/lib/clash/domain";
import type { PipelineRun, PipelineStatusPayload } from "@/lib/clash/types";
import { isConvexConfigured, pipelineStatusQuery, seedTagMutation, topCardsQuery, topDecksQuery } from "@/lib/convex";
import { useDocumentHead } from "@/lib/documentHead";
import { useCardCatalog } from "@/lib/useCardCatalog";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

function unknownCard(id: number): Card {
  return { id, name: "Unknown Card", elixir: 0, rarity: "Common", image: UNKNOWN_CARD_IMAGE };
}

function cardsForIds(ids: readonly number[], byId: Map<number, Card>): Card[] {
  return ids.map((id) => byId.get(id) ?? unknownCard(id));
}

/**
 * Internal dashboard for the battle-log pipeline. It ships to production on
 * purpose — the crawler only runs against the deployed Convex instance, so the
 * only honest way to watch it is from the deployed site. Kept out of the nav
 * and out of search indexes.
 */
export default function BetaPage() {
  if (!isConvexConfigured) return <BetaSetup />;
  return <Beta />;
}

function BetaSetup() {
  useDocumentHead({ robots: "noindex, nofollow" });
  return <PageSetup feature="the pipeline dashboard" />;
}

const WINDOWS = [1, 7] as const;

function Beta() {
  useDocumentHead({ title: "Beta | StatsConnect · Clash Royale statistics", robots: "noindex, nofollow" });
  const [mode, setMode] = useState<MetaMode>("ladder");
  const [windowDays, setWindowDays] = useState<(typeof WINDOWS)[number]>(7);
  const [now] = useState(() => Date.now());

  const status = useConvexOneShot(pipelineStatusQuery, { now }, { staleTime: 30_000 });
  const decks = useConvexOneShot(topDecksQuery, { mode, windowDays, limit: 20 }, { staleTime: 15 * 60_000 });
  const cards = useConvexOneShot(topCardsQuery, { mode, windowDays, limit: 24 }, { staleTime: 15 * 60_000 });

  // The catalog is only needed to turn card ids into art, so it goes through
  // the same shared query the rest of the site uses.
  const byId = useCardCatalog();

  return (
    <Page className="cr-page-stack">
      <PageHeader
        title="Pipeline beta"
        description={(
          <>
            The official API only exposes battles one player at a time, so deck statistics are built by crawling
            battle logs and folding them into daily aggregates. This page shows what the crawler has managed so far.
          </>
        )}
      />

      <PipelineHealth status={status} />
      <RunLog runs={status?.lastRuns} />

      <FilterBar
        label="Meta preview controls"
        filters={(
          <>
            <Select<MetaMode> size="sm" label="Battle mode" value={mode} onValueChange={setMode} options={META_MODES.map((item) => ({ value: item, label: modeLabel(item) }))} />
            <Select size="sm" label="Time window" value={String(windowDays)} onValueChange={(value) => setWindowDays(Number(value) as (typeof WINDOWS)[number])} options={WINDOWS.map((item) => ({ value: String(item), label: `${item}d` }))} />
          </>
        )}
      />

      <div className="cr-two-up cr-two-up--wide-first">
        <TopDecks decks={decks?.decks} byId={byId} mode={mode} windowDays={windowDays} />
        <TopCards cards={cards?.cards} decksObserved={cards?.decksObserved ?? 0} byId={byId} mode={mode} windowDays={windowDays} />
      </div>

      <Playground byId={byId} />
      <SeedTag />
    </Page>
  );
}

// --- Health ---------------------------------------------------------------

function count(probe?: { count: number; capped: boolean }) {
  if (!probe) return "—";
  return probe.capped ? `${probe.count.toLocaleString()}+` : probe.count.toLocaleString();
}

function ago(timestamp?: number | null) {
  if (!timestamp) return "never";
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86_400)}d ago`;
}

function PipelineHealth({ status }: { status: PipelineStatusPayload | undefined }) {
  const counters = status?.counters;
  const failureRate = status?.apiCalls.lastHour ? status.apiCalls.failures / status.apiCalls.lastHour : 0;
  return (
    <Panel aria-labelledby="beta-health">
      <CardHeader title={<span id="beta-health">Pipeline health</span>} />
      <CardBody className="sc-stack">
        {!status || !counters ? <p className="sc-muted" role="status">Connecting to Convex…</p> : (
          <StatGrid columns={4}>
            <StatCard label="Tags tracked" value={(counters.crawlTargets ?? 0).toLocaleString()} hint="players in the crawl queue" />
            <StatCard label="Due now" value={count(status.due)} hint="waiting to be fetched" />
            <StatCard label="Battles ingested" value={(counters.battlesIngested ?? 0).toLocaleString()} hint="unique battles, all time" />
            <StatCard label="Deck observations" value={(counters.observationsIngested ?? 0).toLocaleString()} hint="two per battle, one per side" />
            <StatCard label="Battles today" value={status.battlesToday.toLocaleString()} hint={`${count(status.decksToday)} distinct decks`} />
            <StatCard label="API calls / hour" value={status.apiCalls.capped ? `${status.apiCalls.lastHour}+` : `${status.apiCalls.lastHour}`} hint={`${status.apiCalls.failures} failed (${Math.round(failureRate * 100)}%)`} />
            <StatCard label="Rankings computed" value={ago(status.rankingsComputedAt)} hint="rollup cron, every 30m" />
            <StatCard label="Fetch failures" value={(counters.playerFetchFailures ?? 0).toLocaleString()} hint={`of ${(counters.playerFetches ?? 0).toLocaleString()} battle-log reads`} />
          </StatGrid>
        )}
        {status ? (
          <p className="sc-caption">
            Counts marked with a “+” come from a bounded read — Convex has no count operator, so the page shows the cap
            rather than guessing past it.
          </p>
        ) : null}
      </CardBody>
    </Panel>
  );
}

function duration(run: PipelineRun) {
  if (!run.finishedAt) return "running…";
  const ms = run.finishedAt - run.startedAt;
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

const runColumns: DataTableColumn<PipelineRun>[] = [
  { key: "job", header: "Job", role: "entity", width: "20%", cell: (run) => <strong>{run.job}</strong> },
  { key: "started", header: "Started", role: "metric", width: "104px", cell: (run) => ago(run.startedAt) },
  { key: "took", header: "Took", role: "metric", width: "88px", cell: (run) => duration(run) },
  { key: "result", header: "Result", role: "text", primary: true, width: "88px", cell: (run) => <Badge tone={run.ok ? "positive" : "negative"}>{run.ok ? "ok" : "failed"}</Badge> },
  { key: "detail", header: "Detail", role: "text", cell: (run) => <span className="cr-ellipsis" title={run.note ?? undefined}>{run.note ?? "—"}</span> },
];

function RunLog({ runs }: { runs?: PipelineRun[] }) {
  return (
    <Panel aria-labelledby="beta-runs">
      <CardHeader title={<span id="beta-runs">Recent cron runs</span>} />
      <CardBody className="sc-stack">
        {runs && !runs.length ? <EmptyState compact title="No cron runs recorded yet." /> : (
          <DataTable columns={runColumns} rows={runs ?? []} loading={runs === undefined} loadingRows={4} getRowKey={(run) => run._id} caption="Recent cron runs" stickyHeader={false} />
        )}
        <p className="sc-caption">Discovery every 12h, crawl every 5m, rollup every 30m, prune every 6h.</p>
      </CardBody>
    </Panel>
  );
}

// --- Meta preview ---------------------------------------------------------

function pct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

/** Shown whenever a table has no rows yet, so nobody reads "0" as "nothing wins". */
function NotEnoughData({ mode, windowDays }: { mode: MetaMode; windowDays: number }) {
  return (
    <EmptyState
      compact
      title={`No ${modeLabel(mode)} data in the last ${windowDays === 1 ? "day" : `${windowDays} days`} yet.`}
      detail="The crawler needs to observe a deck at least five times before it is ranked."
    />
  );
}

type BetaDeck = { _id: string; rank: number; cardIds: number[]; evolutionIds: number[]; uses: number; winRate: number; usageRate: number };

function TopDecks({ decks, byId, mode, windowDays }: { decks?: BetaDeck[]; byId: Map<number, Card>; mode: MetaMode; windowDays: number }) {
  const usageMax = rateScale((decks ?? []).map((deck) => deck.usageRate));
  const columns: DataTableColumn<BetaDeck>[] = [
    { key: "rank", header: "#", role: "rank", cell: (deck) => <span className="sc-num">{deck.rank}</span> },
    { key: "deck", header: "Deck", role: "entity", cell: (deck) => <DeckStrip cards={cardsForIds(deck.cardIds, byId)} evolutionIds={deck.evolutionIds} size="sm" label={`Deck ranked ${deck.rank}`} /> },
    { key: "uses", header: "Uses", role: "metric", width: "72px", cell: (deck) => deck.uses.toLocaleString() },
    { key: "win", header: "Win rate", role: "metric", primary: true, width: "104px", cell: (deck) => <RateBar value={deck.winRate}>{pct(deck.winRate)}</RateBar> },
    { key: "usage", header: "Usage", role: "metric", width: "96px", cell: (deck) => <RateBar kind="usage" value={deck.usageRate} max={usageMax}>{pct(deck.usageRate)}</RateBar> },
  ];
  return (
    <Panel aria-labelledby="beta-decks">
      <CardHeader title={<span id="beta-decks">Top decks</span>} />
      <CardBody className="sc-stack">
        {decks && !decks.length ? <NotEnoughData mode={mode} windowDays={windowDays} /> : (
          <DataTable columns={columns} rows={decks ?? []} loading={!decks} loadingRows={6} getRowKey={(deck) => deck._id} caption="Top decks" stickyHeader={false} />
        )}
        {decks?.length ? <p className="sc-caption">{`${modeLabel(mode)}, last ${windowDays === 1 ? "24 hours" : `${windowDays} days`}. Ranked by how often the deck was played.`}</p> : null}
      </CardBody>
    </Panel>
  );
}

type BetaCard = { cardId: number; uses: number; winRate: number; usageRate: number };

function TopCards({ cards, decksObserved, byId, mode, windowDays }: { cards?: BetaCard[]; decksObserved: number; byId: Map<number, Card>; mode: MetaMode; windowDays: number }) {
  const usageMax = rateScale((cards ?? []).map((row) => row.usageRate));
  const columns: DataTableColumn<BetaCard>[] = [
    {
      key: "card",
      header: "Card",
      role: "entity",
      cell: (row) => {
        const card = byId.get(row.cardId);
        return (
          <Entity
            name={card?.name ?? `Card ${row.cardId}`}
            href={card ? `/cards/${cardSlug(card.name)}` : undefined}
            icon={<CardImage card={card ?? unknownCard(row.cardId)} className="cr-fit" />}
            sub={card ? `${card.rarity} · ${card.elixir} elixir` : "Not in the catalog"}
          />
        );
      },
    },
    { key: "uses", header: "Uses", role: "metric", width: "72px", cell: (row) => row.uses.toLocaleString() },
    { key: "win", header: "Win rate", role: "metric", primary: true, width: "104px", cell: (row) => <RateBar value={row.winRate}>{pct(row.winRate)}</RateBar> },
    { key: "usage", header: "Usage", role: "metric", width: "96px", cell: (row) => <RateBar kind="usage" value={row.usageRate} max={usageMax}>{pct(row.usageRate)}</RateBar> },
  ];
  return (
    <Panel aria-labelledby="beta-cards">
      <CardHeader title={<span id="beta-cards">Top cards</span>} />
      <CardBody className="sc-stack">
        {cards && !cards.length ? <NotEnoughData mode={mode} windowDays={windowDays} /> : (
          <DataTable columns={columns} rows={cards ?? []} loading={!cards} loadingRows={6} getRowKey={(row) => String(row.cardId)} caption="Top cards" stickyHeader={false} />
        )}
        {cards?.length ? <p className="sc-caption">{`Usage is the share of the ${Math.round(decksObserved).toLocaleString()} decks observed that included the card.`}</p> : null}
      </CardBody>
    </Panel>
  );
}

// --- Component playground -------------------------------------------------

/** Renders the shared Network Shell primitives against fixed inputs so regressions are visible. */
function Playground({ byId }: { byId: Map<number, Card> }) {
  const sample = [...byId.values()].slice(0, 8);
  const items: { label: string; content: ReactNode }[] = [
    { label: "RankCell", content: <><RankCell rank={1} /><RankCell rank={2} /><RankCell rank={3} /><RankCell rank={12} /></> },
    { label: "RateBar", content: <><RateBar value={0.562}>56.2%</RateBar><RateBar value={0.471}>47.1%</RateBar><RateBar kind="usage" value={0.08} max={0.12}>8.0%</RateBar></> },
    { label: "Entity", content: <><Entity name="StatsConnect" sub="#2PP · 48 members" href="/clans/search" /><Entity name="No badge" sub="fallback layout" /></> },
    {
      label: "Badges",
      content: <><Badge tone="accent">Legendary</Badge><Badge>4 elixir</Badge><Badge tone="info">Evolution</Badge><Badge tone="positive">In progress</Badge><Badge>Ended</Badge></>,
    },
    {
      label: "Card thumbs",
      content: sample.length
        ? <DeckStrip cards={sample} evolutionIds={sample[0]?.id === undefined ? [] : [sample[0].id]} label="Playground sample deck" size="sm" />
        : <DeckStrip cards={[unknownCard(0)]} label="Playground sample deck" size="sm" />,
    },
  ];
  return (
    <Panel aria-labelledby="beta-playground">
      <CardHeader title={<span id="beta-playground">Component playground</span>} />
      <CardBody>
        <dl className="cr-playground">
          {items.map((item) => (
            <div key={item.label}>
              <dt className="cr-label">{item.label}</dt>
              <dd>{item.content}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Panel>
  );
}

// --- Admin ----------------------------------------------------------------

/** Pushes a specific player to the front of the crawl queue, for testing a tag on demand. */
function SeedTag() {
  const queryClient = useQueryClient();
  const seed = useMutation(seedTagMutation);
  const [tag, setTag] = useState("");
  const [key, setKey] = useState("");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const response = await seed({ tag, key });
      setResult(response);
      if (response.ok) {
        void queryClient.invalidateQueries({ queryKey: ["convex-oneshot"] });
      }
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : "Request failed." });
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel aria-labelledby="beta-seed">
      <CardHeader title={<span id="beta-seed">Queue a player</span>} />
      <CardBody className="sc-stack">
        <form className="cr-inline-form" onSubmit={submit}>
          <Input value={tag} onChange={(event) => setTag(event.target.value)} placeholder="Player tag (#2PP0LYQ)" aria-label="Player tag" />
          <Input type="password" value={key} onChange={(event) => setKey(event.target.value)} placeholder="Admin key" aria-label="Admin key" />
          <Button type="submit" variant="primary" disabled={pending || !tag || !key}>{pending ? "Queueing…" : "Queue"}</Button>
        </form>
        {result ? <Notice tone={result.ok ? "positive" : "negative"}>{result.message}</Notice> : null}
        <p className="sc-caption">Requires BETA_ADMIN_KEY from the Convex environment. The key is only sent with the request; nothing is stored.</p>
      </CardBody>
    </Panel>
  );
}
