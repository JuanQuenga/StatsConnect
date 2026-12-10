/**
 * SVG polyline points for a sparkline in a `width`×`height` box, with `inset`
 * px of breathing room top and bottom. A flat or single-value series draws a
 * centred line.
 */
export function sparklinePoints(values: readonly number[], width: number, height: number, inset = 2): string {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return "";
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = max - min;
  const usable = Math.max(0, height - inset * 2);
  const step = finite.length > 1 ? width / (finite.length - 1) : 0;
  const round = (value: number) => Math.round(value * 100) / 100;
  const points = finite.map((value, index) => {
    const y = span === 0 ? height / 2 : inset + usable - ((value - min) / span) * usable;
    return `${round(index * step)},${round(y)}`;
  });
  return finite.length === 1 ? `0,${round(height / 2)} ${round(width)},${round(height / 2)}` : points.join(" ");
}
