import { ShellAreaChart } from "@/components/network/charts";
import type { TrendPoint } from "@/lib/analytics";

type Metric = "usageRate" | "winRate";

function dayLabel(day: number) {
  const value = String(day);
  return `${value.slice(4, 6)}/${value.slice(6, 8)}`;
}

const percent = (value: number) => `${value.toFixed(1)}%`;
const metricLabel = (metric: Metric) => (metric === "usageRate" ? "Usage" : "Win rate");

function chartDomain(values: number[], metric: Metric): [number, number] {
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  if (metric === "usageRate") return [0, Math.min(100, Math.max(5, Math.ceil((maximum * 1.15) / 5) * 5))];
  const lower = Math.max(0, Math.floor((minimum - 5) / 5) * 5);
  const upper = Math.min(100, Math.ceil((maximum + 5) / 5) * 5);
  if (upper - lower >= 10) return [lower, upper];
  return [Math.max(0, lower - 5), Math.min(100, upper + 5)];
}

/** One card's daily usage or win rate: a summary row (window, latest, change) over a token area chart. */
export function TrendChart({ points, metric, label }: { points: TrendPoint[]; metric: Metric; label: string }) {
  const data = points.map((point) => {
    const value = metric === "usageRate" ? point.usageRate : point.winRate;
    return { label: dayLabel(point.day), value: value === null ? null : value * 100, detail: `${point.uses.toLocaleString()} games` };
  });
  const values = data.flatMap((point) => (point.value === null ? [] : [point.value]));
  if (values.length < 2) return <p className="sc-muted">Not enough daily observations to draw a trend yet.</p>;

  const current = values.at(-1) ?? 0;
  const change = current - (values[0] ?? current);
  const domain = chartDomain(values, metric);
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  return (
    <div className="sc-stack">
      <p className="cr-trend-summary">
        <span className="sc-caption">{dayLabel(points[0]?.day ?? 0)}–{dayLabel(points.at(-1)?.day ?? 0)} window</span>
        <strong className="sc-num">{percent(current)}</strong>
        <span className={`cr-delta cr-delta--${direction} sc-num`}>{change > 0 ? "+" : ""}{change.toFixed(1)} pts</span>
      </p>
      <ShellAreaChart
        data={data}
        label={`${label} daily ${metricLabel(metric).toLowerCase()} trend`}
        series={metric === "usageRate" ? 2 : 0}
        domain={domain}
        height={180}
        formatValue={(value) => `${Math.round(value)}%`}
        reference={metric === "winRate" && domain[0] <= 50 && domain[1] >= 50 ? 50 : undefined}
      />
    </div>
  );
}
