/** A tiny line chart drawn with plain SVG. Decorative: the numbers next to it carry the meaning. */
export function Sparkline({ series, tone = "#0fa968", width = 96, height = 28 }: { series: number[]; tone?: string; width?: number; height?: number }) {
  const max = Math.max(1, ...series);
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const pts = series.map((v, i) => `${(i * step).toFixed(1)},${(height - 3 - (v / max) * (height - 8)).toFixed(1)}`).join(" ");
  const last = series.length ? { x: (series.length - 1) * step, y: height - 3 - ((series.at(-1) ?? 0) / max) * (height - 8) } : null;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="overflow-visible">
      <polyline points={pts} fill="none" stroke={tone} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {last && <circle cx={last.x} cy={last.y} r="3" fill={tone} stroke="#111318" strokeWidth="1.4" />}
    </svg>
  );
}
