import type { ReactNode } from 'react';

/** Categorical slots 1 and 2 of the validated reference palette (blue, orange). */
export const SERIES_COLOURS = ['#257de0', '#f47230'] as const;

export interface ColumnSeries { label: string; values: number[]; colour: string }

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** A column with a 4px rounded top and a square foot on the baseline. */
function column(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Grouped column chart, drawn on the server as SVG. Each column has a hover tooltip (<title>), and
 * the same numbers are in a table under "Show the numbers", so nothing depends on colour or hover.
 */
export function ColumnChart({ title, categories, series, format, height = 200, counts = false }: {
  title: string;
  /** Whole numbers (visits): the axis steps by whole numbers too. */
  counts?: boolean;
  categories: string[];
  series: ColumnSeries[];
  format: (n: number) => string;
  height?: number;
}) {
  const W = 640; const H = height;
  const left = 56; const right = 8; const top = 8; const bottom = 24;
  const plotW = W - left - right; const plotH = H - top - bottom;
  const top0 = Math.max(0, ...series.flatMap((s) => s.values));
  const max = counts ? Math.max(4, Math.ceil(top0 / 4) * 4) : niceMax(top0);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const band = plotW / Math.max(1, categories.length);
  const gap = 2;
  const barW = Math.min(24, (band * 0.7 - gap * (series.length - 1)) / series.length);
  const groupW = barW * series.length + gap * (series.length - 1);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const empty = series.every((s) => s.values.every((v) => !v));

  return (
    <figure className="m-0">
      <figcaption className="sr-only">{title}</figcaption>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-4 text-xs text-stone-600" aria-hidden>
          {series.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-sm" style={{ background: s.colour }} />{s.label}</li>)}
        </ul>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${title}. The numbers are in the table below.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#a8a29e' : '#e7e5e4'} strokeWidth={1} />
            <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#78716c">{format(t)}</text>
          </g>
        ))}
        {categories.map((c, i) => {
          const x0 = left + band * i + (band - groupW) / 2;
          return (
            <g key={c}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const x = x0 + si * (barW + gap);
                return (
                  <g key={s.label}>
                    {/* Hit target taller than the mark, so small columns are easy to hover. */}
                    <rect x={x - 1} y={top} width={barW + 2} height={plotH} fill="transparent">
                      <title>{`${c} · ${s.label}: ${format(v)}`}</title>
                    </rect>
                    <path d={column(x, y(v), barW, top + plotH - y(v))} fill={s.colour} pointerEvents="none" />
                  </g>
                );
              })}
              <text x={left + band * i + band / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#78716c">{c}</text>
            </g>
          );
        })}
        {empty && <text x={left + plotW / 2} y={top + plotH / 2} textAnchor="middle" fontSize={13} fill="#a8a29e">Nothing yet</text>}
      </svg>
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-stone-500 hover:text-ink">Show the numbers</summary>
        <DataTable head={['', ...series.map((s) => s.label)]} rows={categories.map((c, i) => [c, ...series.map((s) => format(s.values[i] ?? 0))])} />
      </details>
    </figure>
  );
}

export function DataTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr>{head.map((h, i) => <th key={i} className={i ? 'text-right' : ''}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((v, i) => <td key={i} className={i ? 'text-right tabular-nums' : ''}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
