import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, Card, CardBody, CardHeader, Notice, SectionHeader, Select, StatCard, StatGrid } from "@statsconnect/site-ui";
import { ShellAreaChart } from "@/components/network/charts";
import { deckReportQuery, type Archetype, type DeckReport } from "@/lib/analytics";
import type { MetaState } from "@/lib/metaReport";
import { useConvexOneShot } from "@/lib/useConvexOneShot";
import type { MetaChange } from "./MetaPage";
import { ArchetypeTable, CorePair } from "./MetaOverview";
import { useMetaCopy } from "./metaCopy";
import { archetypeName, DataNote, DeckTable, type CardIndex } from "./shared";

export function MetaArchetypesView({ state, onChange, byId }: { state: MetaState; onChange: MetaChange; byId: CardIndex }) {
  const { copy, count } = useMetaCopy();
  const report = useConvexOneShot(deckReportQuery, { mode: state.mode, windowDays: state.windowDays }, { staleTime: 15 * 60_000 });
  const active = report && state.archetype ? report.archetypes.find((item) => item.id === state.archetype) : undefined;
  if (report && active) return <ArchetypeDetail archetype={active} report={report} byId={byId} state={state} onChange={onChange} />;

  return (
    <section className="cr-meta-stack" aria-labelledby="meta-archetypes">
      <SectionHeader id="meta-archetypes" title={copy.views.archetypes} />
      {report && state.archetype ? <Notice tone="warning">{copy.archetypeMissing}</Notice> : null}
      <ArchetypeTable archetypes={report?.archetypes ?? []} loading={!report} byId={byId} state={state} caption={copy.views.archetypes} />
      {report ? (
        <DataNote warning={report.truncated ? copy.truncated : undefined}>
          <p>{copy.archetypeNote(count(report.minArchetypeUses))}</p>
        </DataNote>
      ) : null}
    </section>
  );
}

function ArchetypeDetail({ archetype, report, byId, state, onChange }: { archetype: Archetype; report: DeckReport; byId: CardIndex; state: MetaState; onChange: MetaChange }) {
  const { copy, pct, pts, count } = useMetaCopy();
  const [metric, setMetric] = useState<"usageRate" | "winRate">("usageRate");
  const name = archetypeName(archetype.coreCardIds, byId);
  const data = archetype.points.map((point) => {
    const day = String(point.day);
    const value = metric === "usageRate" ? point.usageRate : point.winRate;
    return { label: `${day.slice(4, 6)}/${day.slice(6, 8)}`, value: value === null || value === undefined ? null : value, detail: copy.matchupGames(count(point.uses)) };
  });

  return (
    <div className="cr-meta-stack">
      <Card aria-labelledby="meta-archetype-title">
        <CardHeader
          title={<span id="meta-archetype-title" className="cr-archetype-title"><CorePair ids={archetype.coreCardIds} byId={byId} />{name}</span>}
          eyebrow={(
            <button type="button" className="sc-link cr-back" onClick={() => onChange({ archetype: undefined }, { toContent: true })}>
              <ArrowLeft aria-hidden="true" />{copy.archetypeBack}
            </button>
          )}
        />
        <CardBody className="sc-stack">
          <p className="sc-muted">{copy.archetypeDetailDek(name, count(archetype.uses))}</p>
          <StatGrid columns={3}>
            <StatCard label={copy.usage} value={pct(archetype.usageRate)} />
            <StatCard label={copy.winRate} value={pct(archetype.winRate)} />
            <StatCard
              label={copy.changeLabel(state.windowDays)}
              value={copy.pointsValue(pts(archetype.usageDelta))}
              delta={{ value: "", direction: archetype.usageDelta > 0 ? "up" : archetype.usageDelta < 0 ? "down" : "flat" }}
            />
          </StatGrid>
          <div className="cr-chart-head">
            <Select<"usageRate" | "winRate">
              size="sm"
              label={copy.trendMetric}
              value={metric}
              onValueChange={setMetric}
              options={[{ value: "usageRate", label: copy.trendUsage }, { value: "winRate", label: copy.trendWinRate }]}
            />
          </div>
          {data.filter((point) => point.value !== null).length >= 2 ? (
            <ShellAreaChart
              data={data}
              label={`${name}: ${metric === "usageRate" ? copy.trendUsage : copy.trendWinRate}`}
              series={metric === "usageRate" ? 0 : 1}
              reference={metric === "winRate" ? 0.5 : undefined}
              formatValue={(value) => pct(value, 0)}
            />
          ) : <p className="sc-muted">Not enough daily observations to draw a trend yet.</p>}
        </CardBody>
      </Card>

      <section className="sc-stack" aria-labelledby="meta-archetype-decks">
        <SectionHeader id="meta-archetype-decks" title={copy.archetypeDecks} />
        <DeckTable decks={archetype.representativeDecks} byId={byId} caption={copy.archetypeDecks} />
        <DataNote warning={report.truncated ? copy.truncated : undefined}><p>{copy.archetypeNote(count(report.minArchetypeUses))}</p></DataNote>
      </section>
      <Button variant="ghost" onClick={() => onChange({ archetype: undefined }, { toContent: true })} icon={<ArrowLeft />}>{copy.archetypeBack}</Button>
    </div>
  );
}
