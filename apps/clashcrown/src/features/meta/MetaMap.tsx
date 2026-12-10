import { useMemo } from "react";
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, type ScatterShapeProps } from "recharts";
import { SiteUiLink } from "@statsconnect/site-ui";
import { CHART_AXIS, CHART_GRID, CHART_SERIES } from "@/components/network/charts";
import type { TierRow } from "@/lib/analytics";
import { buildMetaMap, QUADRANTS, type Quadrant } from "@/lib/metaReport";
import { useRouter } from "@/lib/router";
import { useMetaCopy } from "./metaCopy";
import { cardFor, cardHref, type CardIndex } from "./shared";

/** Quadrant series: staples and gems read as the first two chart series, the losing quadrants as warning/muted. */
const QUADRANT_COLOR: Record<Quadrant, string> = {
  staple: CHART_SERIES[0],
  gem: CHART_SERIES[1],
  overplayed: "var(--sc-warning)",
  struggling: "var(--sc-fg-3)",
};

/**
 * Usage (x) against win rate (y) for every tier-eligible card. The four
 * quadrant lists underneath are the keyboard and screen-reader route to the
 * same information.
 */
export function MetaMap({ tiers, byId }: { tiers: readonly TierRow[]; byId: CardIndex }) {
  const { copy, pct, count } = useMetaCopy();
  const router = useRouter();
  const map = useMemo(() => buildMetaMap(tiers.map((row) => ({ ...row, name: cardFor(row.cardId, byId).name }))), [tiers, byId]);
  const [xMax, [yMin, yMax]] = [map.usageMax, map.winDomain];
  const threshold = map.usageThreshold;

  function renderPoint(props: ScatterShapeProps) {
    const point = map.points[props.index];
    if (!point || props.cx === undefined || props.cy === undefined) return <g />;
    return (
      <circle
        cx={props.cx}
        cy={props.cy}
        r={5}
        fill={QUADRANT_COLOR[point.quadrant]}
        fillOpacity={0.85}
        stroke="var(--sc-bg-1)"
        strokeWidth={1}
        className="cr-map__dot"
        onClick={() => void router.push(cardHref(point.cardId, byId))}
      />
    );
  }

  return (
    <div className="sc-stack">
      <p className="sc-muted">{copy.mapDek} {copy.mapHint}</p>
      <figure className="cr-chart cr-map" aria-label={`${copy.mapTitle}: ${copy.mapX} / ${copy.mapY}`} style={{ height: 360 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 12, right: 12, bottom: 24, left: 0 }}>
            <CartesianGrid stroke={CHART_GRID} />
            <XAxis
              type="number"
              dataKey="usageRate"
              domain={[0, xMax]}
              tickFormatter={(value: number) => pct(value, 0)}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={{ fill: CHART_AXIS.stroke, fontSize: CHART_AXIS.fontSize }}
              label={{ value: copy.mapX, position: "insideBottom", offset: -16, fill: CHART_AXIS.stroke, fontSize: CHART_AXIS.fontSize }}
            />
            <YAxis
              type="number"
              dataKey="winRate"
              domain={[yMin, yMax]}
              tickFormatter={(value: number) => pct(value, 0)}
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: CHART_AXIS.stroke, fontSize: CHART_AXIS.fontSize }}
            />
            <ReferenceLine y={0.5} stroke="var(--sc-line-2)" strokeDasharray="5 5" />
            <ReferenceLine x={threshold} stroke="var(--sc-line-2)" strokeDasharray="2 6" />
            <Tooltip
              cursor={false}
              isAnimationActive={false}
              content={({ active, payload }) => {
                const datum = payload?.[0]?.payload as (typeof map.points)[number] | undefined;
                if (!active || !datum) return null;
                return (
                  <div className="cr-chart__tooltip">
                    <strong>{datum.name}</strong>
                    <span className="sc-caption">{copy.quadrants[datum.quadrant]} · {datum.tier}</span>
                    <span className="sc-num">{pct(datum.winRate)} {copy.winRate.toLowerCase()} · {pct(datum.usageRate)} {copy.usage.toLowerCase()} · {copy.cardTooltipGames(count(datum.uses))}</span>
                  </div>
                );
              }}
            />
            <Scatter data={map.points} shape={renderPoint} isAnimationActive={false} />
          </ScatterChart>
        </ResponsiveContainer>
      </figure>
      <p className="sc-caption">{copy.mapNote(pct(threshold, 1))}</p>
      <div className="cr-quadrants">
        {QUADRANTS.map((quadrant) => {
          const rows = map.groups[quadrant];
          return (
            <section key={quadrant} className="cr-quadrant" aria-label={copy.quadrants[quadrant]}>
              <h3 className="cr-label">
                <span className="cr-quadrant__swatch" style={{ background: QUADRANT_COLOR[quadrant] }} aria-hidden="true" />
                {copy.quadrants[quadrant]} <span className="sc-num sc-muted">{rows.length}</span>
              </h3>
              <p className="sc-caption">{copy.quadrantHelp[quadrant]}</p>
              {rows.length ? (
                <ul className="cr-list cr-list--tight">
                  {rows.slice(0, 6).map((row) => (
                    <li key={row.cardId}>
                      <SiteUiLink href={cardHref(row.cardId, byId)} className="sc-link-quiet">{row.name}</SiteUiLink>
                      <span className="sc-caption sc-num">{pct(row.winRate)} · {pct(row.usageRate)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="sc-muted">{copy.quadrantEmpty}</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
