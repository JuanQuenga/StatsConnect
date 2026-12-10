import { Card, CardBody, CardHeader, StatCard, StatGrid } from "@statsconnect/site-ui";
import { ShellAreaChart, type AreaPoint } from "@/components/network/charts";
import type { Player } from "@/lib/clash/domain";
import type { ProfileHistoryPoint } from "@/lib/clash/types";
import { isConvexConfigured, profileHistoryQuery } from "@/lib/convex";
import { useI18n, type Locale } from "@/lib/i18n";
import { useConvexOneShot } from "@/lib/useConvexOneShot";

/** A single real snapshot is still more trustworthy than an inferred battle curve. */
const MIN_OBSERVED_POINTS = 2;

/**
 * Trophy chart: real, visit-triggered snapshots when the Platform Backend has
 * at least two, else a curve reconstructed from the battle log's trophy
 * changes (labelled as such).
 */
export function TrophyActivity({ player }: { player: Player }) {
  if (isConvexConfigured) return <WithHistory player={player} />;
  return <Inferred player={player} />;
}

function WithHistory({ player }: { player: Player }) {
  const history = useConvexOneShot(profileHistoryQuery, { kind: "player", tag: player.tag }, { staleTime: 5 * 60_000 });
  if (history && history.length >= MIN_OBSERVED_POINTS) return <Observed history={history} />;
  return <Inferred player={player} />;
}

function windowLabel(spanMs: number, locale: Locale) {
  const days = spanMs / 86_400_000;
  if (days < 1) return locale === "es" ? "menos de un día" : "under a day";
  const rounded = Math.round(days);
  return locale === "es" ? `${rounded} día${rounded === 1 ? "" : "s"}` : `${rounded} day${rounded === 1 ? "" : "s"}`;
}

function Observed({ history }: { history: ProfileHistoryPoint[] }) {
  const { formatNumber, locale } = useI18n();
  const snapshots = [...history].sort((a, b) => a.recordedAt - b.recordedAt);
  const earliest = snapshots[0]?.recordedAt ?? 0;
  const latest = snapshots.at(-1)?.recordedAt ?? earliest;
  const format = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
  const data = snapshots.map((point) => ({ label: format.format(new Date(point.recordedAt)), value: point.value }));
  return (
    <TrophyCard
      data={data}
      range={`${history.length} ${locale === "es" ? "instantáneas" : "snapshots"} · ${windowLabel(latest - earliest, locale)}`}
      label="Observed trophy snapshots trend"
      formatNumber={formatNumber}
      note="Trophy Road standing is recorded when this profile is viewed and its trophy count has changed. Gaps between points are not a complete battle-by-battle history."
    />
  );
}

function Inferred({ player }: { player: Player }) {
  const { formatNumber } = useI18n();
  if (player.trophies === undefined) return null;
  const battles = player.battles.filter((battle) => battle.trophyChange !== undefined).slice(0, 10).reverse();
  if (battles.length < 2) return null;
  const start = player.trophies - battles.reduce((total, battle) => total + (battle.trophyChange ?? 0), 0);
  const values = battles.reduce<number[]>((points, battle) => {
    points.push((points.at(-1) ?? start) + (battle.trophyChange ?? 0));
    return points;
  }, [start]);
  const labels = ["Start", ...battles.map((battle) => battle.date.replace(/, \d{4}$/, ""))];
  const data = values.map((value, index) => ({ label: labels[index] ?? "Battle", value }));
  return (
    <TrophyCard
      data={data}
      range={`Last ${battles.length} battles`}
      label="Recent trophy activity line chart"
      formatNumber={formatNumber}
      note={`Recent trophy changes reconstruct this ${battles.length}-battle run. It may not include battles outside the current log.`}
    />
  );
}

function TrophyCard({ data, range, label, note, formatNumber }: { data: AreaPoint[]; range: string; label: string; note: string; formatNumber: (value: number) => string }) {
  const values = data.map((point) => point.value ?? 0);
  const first = values[0] ?? 0;
  const current = values.at(-1) ?? first;
  const change = current - first;
  return (
    <Card aria-labelledby="profile-trophies">
      <CardHeader title={<span id="profile-trophies">Trophy activity</span>} action={<span className="sc-caption">{range}</span>} />
      <CardBody className="sc-stack">
        <StatGrid columns={3}>
          <StatCard label="Current" value={formatNumber(current)} />
          <StatCard label="Change" value={`${change > 0 ? "+" : ""}${formatNumber(change)}`} delta={{ value: "", direction: change > 0 ? "up" : change < 0 ? "down" : "flat" }} />
          <StatCard label="High" value={formatNumber(Math.max(...values))} />
        </StatGrid>
        <ShellAreaChart data={data} label={label} height={180} formatValue={formatNumber} />
        <p className="sc-caption">{note}</p>
      </CardBody>
    </Card>
  );
}
