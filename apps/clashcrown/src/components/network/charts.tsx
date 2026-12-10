import { useId, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * Recharts on Network Shell tokens. Series use `--game-accent`,
 * `--game-accent-2`, `--sc-info`, `--sc-positive`, `--sc-warning` in that
 * order; axes and grid use `--sc-fg-3` and `--sc-line-1`. No colour literals.
 */
export const CHART_SERIES = ["var(--game-accent)", "var(--game-accent-2)", "var(--sc-info)", "var(--sc-positive)", "var(--sc-warning)"] as const;
export const CHART_AXIS = { stroke: "var(--sc-fg-3)", fontSize: 11 } as const;
export const CHART_GRID = "var(--sc-line-1)";

export type AreaPoint = { label: string; value: number | null; detail?: ReactNode };

/** A single-series area chart with a token tooltip. */
export function ShellAreaChart({ data, label, height = 200, series = 0, domain, formatValue, reference }: {
  data: readonly AreaPoint[];
  /** Accessible summary of the chart. */
  label: string;
  height?: number;
  /** Index into `CHART_SERIES`. */
  series?: number;
  domain?: [number | "auto", number | "auto"];
  formatValue: (value: number) => string;
  /** A dashed horizontal reference (e.g. 50% win rate). */
  reference?: number;
}) {
  const gradient = `cr-area-${useId().replaceAll(":", "")}`;
  const color = CHART_SERIES[series % CHART_SERIES.length];
  return (
    <figure className="cr-chart" role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={[...data]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART_GRID} />
          {reference !== undefined ? <ReferenceLine y={reference} stroke="var(--sc-line-2)" strokeDasharray="4 4" /> : null}
          <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} tick={{ fill: CHART_AXIS.stroke, fontSize: CHART_AXIS.fontSize }} />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={52}
            tickMargin={6}
            domain={domain ?? ["auto", "auto"]}
            tickCount={4}
            tick={{ fill: CHART_AXIS.stroke, fontSize: CHART_AXIS.fontSize }}
            tickFormatter={(value: number) => formatValue(value)}
          />
          <Tooltip
            cursor={{ stroke: "var(--sc-line-2)" }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as AreaPoint | undefined;
              if (!active || !point || point.value === null) return null;
              return (
                <div className="cr-chart__tooltip">
                  <span className="sc-caption">{point.label}{point.detail ? <> · {point.detail}</> : null}</span>
                  <strong className="sc-num">{formatValue(point.value)}</strong>
                </div>
              );
            }}
          />
          <Area
            dataKey="value"
            type="monotone"
            connectNulls={false}
            fill={`url(#${gradient})`}
            stroke={color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: color, stroke: "var(--sc-bg-1)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  );
}
