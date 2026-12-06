// Small inline-SVG charts. Colours come from CSS variables (.viz-* classes in app.css) so light and dark
// mode each get their own validated steps. Every chart has a tap/focus readout and a table view.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/** A bar path with a rounded data end and a square end on the baseline. */
function barPath(x: number, base: number, width: number, end: number, radius = 4): string {
  const h = Math.abs(end - base);
  const r = Math.min(radius, h, width / 2);
  if (end <= base) {
    // grows upwards
    return `M${x},${base}V${end + r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + r}V${base}Z`;
  }
  return `M${x},${base}V${end - r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end - r}V${base}Z`;
}

/** A horizontal bar path, rounded at the data end (right if it grows right). */
function hBarPath(base: number, end: number, y: number, height: number, radius = 4): string {
  const w = Math.abs(end - base);
  const r = Math.min(radius, w, height / 2);
  if (end >= base) {
    return `M${base},${y}H${end - r}Q${end},${y} ${end},${y + r}V${y + height - r}Q${end},${y + height} ${end - r},${y + height}H${base}Z`;
  }
  return `M${base},${y}H${end + r}Q${end},${y} ${end},${y + r}V${y + height - r}Q${end},${y + height} ${end + r},${y + height}H${base}Z`;
}

export function TableView({ children, summary = 'Show as a table' }: { children: ComponentChildren; summary?: string }) {
  return (
    <details class="viz-table">
      <summary>{summary}</summary>
      <div class="table-scroll">{children}</div>
    </details>
  );
}

function Readout({ children }: { children: ComponentChildren }) {
  return <p class="viz-readout small" aria-live="polite">{children}</p>;
}

// ---------- 1. distribution of points ----------

interface DistributionProps {
  /** probability[points] */
  readonly distribution: readonly number[];
  /** What a bar counts, for the readout, e.g. "starters". */
  readonly unit: string;
  /** Total number of equally likely outcomes, to show "11 of 46". */
  readonly outcomes?: number;
  readonly label: string;
  /** How a value reads in words (default "7 points"). */
  readonly valueLabel?: (value: number) => string;
  /** How a value reads under its bar (default the number). */
  readonly tickLabel?: (value: number) => string;
  /** The table's first column (default "Points"). */
  readonly column?: string;
}

const pointsLabel = (v: number) => `${v} ${v === 1 ? 'point' : 'points'}`;

export function DistributionChart({ distribution, unit, outcomes, label, valueLabel = pointsLabel, tickLabel = String, column = 'Points' }: DistributionProps) {
  const [active, setActive] = useState<number | null>(null);
  const nonzero = distribution.map((p, v) => (p > 0 ? v : -1)).filter((v) => v >= 0);
  if (nonzero.length === 0) return null;
  const lo = Math.min(...nonzero);
  const hi = Math.max(...nonzero);
  const values = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const W = 320;
  const top = 16;
  const H = 96;
  const bottom = 20;
  const pad = 2;
  const band = (W - pad * 2) / values.length;
  const bw = Math.min(24, band - 2);
  const maxP = Math.max(...distribution);
  const mode = distribution.indexOf(maxP);
  const every = values.length > 18 ? 4 : values.length > 9 ? 2 : 1;
  const describe = (v: number) => {
    const p = distribution[v];
    const count = outcomes ? ` (${Math.round(p * outcomes)} of ${outcomes} ${unit})` : '';
    return `${valueLabel(v)}: ${(p * 100).toFixed(1)}%${count}`;
  };
  return (
    <div class="viz">
      <Readout>{active === null ? `Most likely: ${describe(mode)}. Tap a bar for the others.` : describe(active)}</Readout>
      <svg class="chart" viewBox={`0 0 ${W} ${top + H + bottom}`} role="img" aria-label={`${label}. Most likely ${describe(mode)}.`}>
        <line class="viz-axis" x1={pad} x2={W - pad} y1={top + H + 0.5} y2={top + H + 0.5} />
        {values.map((v, i) => {
          const p = distribution[v];
          const h = maxP > 0 ? (p / maxP) * H : 0;
          const x = pad + i * band + (band - bw) / 2;
          return (
            <g key={v} class={`viz-hit${active === v ? ' active' : ''}`} tabIndex={0} role="img" aria-label={describe(v)}
              onPointerEnter={() => setActive(v)} onFocus={() => setActive(v)} onClick={() => setActive(v)}>
              <rect x={pad + i * band} y={0} width={band} height={top + H + bottom} fill="transparent" />
              {p > 0 ? <path class="viz-fill-1" d={barPath(x, top + H, bw, top + H - Math.max(h, 1.5))} /> : null}
            </g>
          );
        })}
        <text class="viz-label" x={pad + (mode - lo + 0.5) * band} y={top + H - (maxP > 0 ? H : 0) - 4} text-anchor="middle">
          {(maxP * 100).toFixed(0)}%
        </text>
        {values.map((v, i) => (v % every === 0 ? (
          <text key={v} class="viz-tick" x={pad + (i + 0.5) * band} y={top + H + 14} text-anchor="middle">{tickLabel(v)}</text>
        ) : null))}
      </svg>
      <TableView>
        <table class="data-table">
          <thead><tr><th>{column}</th><th>Chance</th>{outcomes ? <th>{unit}</th> : null}</tr></thead>
          <tbody>
            {values.filter((v) => distribution[v] > 0).map((v) => (
              <tr key={v}>
                <td>{tickLabel(v)}</td>
                <td>{(distribution[v] * 100).toFixed(1)}%</td>
                {outcomes ? <td>{Math.round(distribution[v] * outcomes)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </div>
  );
}

// ---------- 2. win rates around 50% ----------

export interface RateRow {
  readonly key: string;
  readonly name: string;
  readonly rate: number;
  /** Standard error. The whisker shows ±1.96 × se (a 95% interval). */
  readonly se: number;
  readonly note?: string;
}

interface WinRateBarsProps {
  readonly rows: readonly RateRow[];
  readonly label: string;
  /** Where bars start from (default 50%): above it they're one color, below it another. */
  readonly baseline?: number;
  /** The right end of the axis (default 100%). */
  readonly max?: number;
  /** The readout before a bar is tapped. */
  readonly intro?: string;
  /** The table's first column (default "Strategy"). */
  readonly column?: string;
}

/** Horizontal bars growing left or right from a baseline (50% by default), with 95% intervals. */
export function WinRateBars({ rows, label, baseline = 0.5, max = 1, intro, column = 'Strategy' }: WinRateBarsProps) {
  const [active, setActive] = useState<string | null>(null);
  const W = 320;
  const rowH = 40;
  const barH = 14;
  const left = 4;
  const right = 44;
  const plotW = W - left - right;
  const x = (r: number) => left + (Math.min(max, Math.max(0, r)) / max) * plotW;
  const mid = x(baseline);
  const ticks = max >= 1 ? [0, 0.25, 0.5, 0.75, 1] : Array.from({ length: Math.round(max / 0.1) + 1 }, (_, i) => i / 10);
  const current = rows.find((r) => r.key === active);
  return (
    <div class="viz">
      <Readout>
        {current
          ? `${current.name}: wins ${(current.rate * 100).toFixed(1)}% (95% range ${(Math.max(0, current.rate - 1.96 * current.se) * 100).toFixed(1)}–${(Math.min(1, current.rate + 1.96 * current.se) * 100).toFixed(1)}%)${current.note ? `. ${current.note}` : ''}`
          : intro ?? 'Bars right of the middle line beat the Strong computer more than half the time. Tap a bar for details.'}
      </Readout>
      <svg class="chart" viewBox={`0 0 ${W} ${rows.length * rowH + 18}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            {Math.abs(t - baseline) > 1e-9 ? <line class="viz-grid" x1={x(t)} x2={x(t)} y1={0} y2={rows.length * rowH} /> : null}
            <text class="viz-tick" x={x(t)} y={rows.length * rowH + 13} text-anchor="middle">{Math.round(t * 100)}%</text>
          </g>
        ))}
        <line class="viz-axis" x1={mid} x2={mid} y1={0} y2={rows.length * rowH} />
        {rows.map((r, i) => {
          const y0 = i * rowH;
          const yBar = y0 + 18;
          const lo = Math.max(0, r.rate - 1.96 * r.se);
          const hi = Math.min(1, r.rate + 1.96 * r.se);
          const above = r.rate >= baseline;
          return (
            <g key={r.key} class={`viz-hit${active === r.key ? ' active' : ''}`} tabIndex={0} role="img"
              aria-label={`${r.name}: ${(r.rate * 100).toFixed(1)}%`}
              onPointerEnter={() => setActive(r.key)} onFocus={() => setActive(r.key)} onClick={() => setActive(r.key)}>
              <rect x={0} y={y0} width={W} height={rowH} fill="transparent" />
              <text class="viz-name" x={left} y={y0 + 12}>{r.name}</text>
              <path class={above ? 'viz-fill-pos' : 'viz-fill-neg'} d={hBarPath(mid, x(r.rate), yBar, barH)} />
              <line class="viz-whisker" x1={x(lo)} x2={x(hi)} y1={yBar + barH / 2} y2={yBar + barH / 2} />
              <line class="viz-whisker" x1={x(lo)} x2={x(lo)} y1={yBar + 3} y2={yBar + barH - 3} />
              <line class="viz-whisker" x1={x(hi)} x2={x(hi)} y1={yBar + 3} y2={yBar + barH - 3} />
              <text class="viz-label" x={W - right + 6} y={yBar + barH / 2 + 4}>{(r.rate * 100).toFixed(1)}%</text>
            </g>
          );
        })}
      </svg>
      <TableView>
        <table class="data-table">
          <thead><tr><th>{column}</th><th>Wins</th><th>±95%</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}><td>{r.name}</td><td>{(r.rate * 100).toFixed(1)}%</td><td>{(1.96 * r.se * 100).toFixed(1)}</td></tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </div>
  );
}

// ---------- 3. columns that can be negative ----------

export interface ColumnItem {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly detail: string;
}

/** Columns from a zero baseline. Only the best and worst carry a value label. */
export function SignedColumns({ items, label, format, intro }: { items: readonly ColumnItem[]; label: string; format: (v: number) => string; intro: string }) {
  const [active, setActive] = useState<string | null>(null);
  const W = 320;
  const top = 18;
  const H = 110;
  const bottom = 20;
  const pad = 2;
  const minV = Math.min(0, ...items.map((i) => i.value));
  const maxV = Math.max(0, ...items.map((i) => i.value));
  const span = maxV - minV || 1;
  const y = (v: number) => top + ((maxV - v) / span) * H;
  const band = (W - 2 * pad) / items.length;
  const bw = Math.min(24, band - 4);
  const best = items.reduce((a, b) => (b.value > a.value ? b : a));
  const worst = items.reduce((a, b) => (b.value < a.value ? b : a));
  const current = items.find((i) => i.key === active);
  return (
    <div class="viz">
      <Readout>{current ? current.detail : intro}</Readout>
      <svg class="chart" viewBox={`0 0 ${W} ${top + H + bottom}`} role="img" aria-label={label}>
        <line class="viz-axis" x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} />
        {items.map((it, i) => {
          const x = pad + i * band + (band - bw) / 2;
          const showLabel = it === best || it === worst;
          const end = y(it.value);
          return (
            <g key={it.key} class={`viz-hit${active === it.key ? ' active' : ''}`} tabIndex={0} role="img" aria-label={it.detail}
              onPointerEnter={() => setActive(it.key)} onFocus={() => setActive(it.key)} onClick={() => setActive(it.key)}>
              <rect x={pad + i * band} y={0} width={band} height={top + H + bottom} fill="transparent" />
              <path class="viz-fill-1" d={barPath(x, y(0), bw, end)} />
              {showLabel ? (
                <text class="viz-label" x={x + bw / 2} y={it.value < 0 ? end + 12 : end - 4} text-anchor="middle">{format(it.value)}</text>
              ) : null}
              <text class="viz-tick" x={x + bw / 2} y={minV < 0 ? top - 6 : top + H + 14} text-anchor="middle">{it.label}</text>
            </g>
          );
        })}
      </svg>
      <TableView>
        <table class="data-table">
          <tbody>
            {items.map((it) => <tr key={it.key}><td>{it.label}</td><td>{format(it.value)}</td></tr>)}
          </tbody>
        </table>
      </TableView>
    </div>
  );
}

// ---------- 4. heatmap ----------

/** A square heatmap on the sequential blue ramp (13 steps), tap a cell to read it. */
export function Heatmap({ values, labels, describe, label }: {
  values: readonly number[];
  labels: readonly string[];
  describe: (row: number, col: number, value: number) => string;
  label: string;
}) {
  const n = labels.length;
  const [active, setActive] = useState<[number, number] | null>(null);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = (v: number) => Math.round(((v - min) / (max - min || 1)) * 12);
  const cell = 22;
  const gap = 2;
  const head = 16;
  const size = head + n * cell;
  return (
    <div class="viz">
      <Readout>{active ? describe(active[0], active[1], values[active[0] * n + active[1]]) : 'Tap a square to see its value. The scale under the chart runs from fewest to most points.'}</Readout>
      <svg class="chart" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} style={{ maxWidth: '420px', margin: '0 auto' }}>
        {labels.map((l, i) => (
          <g key={l}>
            <text class="viz-tick" x={head + i * cell + cell / 2} y={11} text-anchor="middle">{l}</text>
            <text class="viz-tick" x={head / 2} y={head + i * cell + cell / 2 + 4} text-anchor="middle">{l}</text>
          </g>
        ))}
        {values.map((v, k) => {
          const r = Math.floor(k / n);
          const c = k % n;
          const isActive = active !== null && active[0] === r && active[1] === c;
          return (
            <rect key={k} class={`hm${step(v)}${isActive ? ' hm-active' : ''}`} x={head + c * cell + gap / 2} y={head + r * cell + gap / 2}
              width={cell - gap} height={cell - gap} rx="3" tabIndex={0} role="img" aria-label={describe(r, c, v)}
              onPointerEnter={() => setActive([r, c])} onFocus={() => setActive([r, c])} onClick={() => setActive([r, c])} />
          );
        })}
      </svg>
      <div class="viz-scale small">
        <span>{min.toFixed(1)}</span>
        <span class="viz-scale-bar" aria-hidden="true" />
        <span>{max.toFixed(1)} points</span>
      </div>
    </div>
  );
}

// ---------- 5. stacked bars ----------

export interface StackPart {
  readonly key: string;
  readonly name: string;
  /** Categorical slot 1–4. */
  readonly slot: number;
}

/** Horizontal stacked bars on one shared axis, with a legend; values print inside segments that fit them. */
export function StackedBars({ parts, bars, label, unit }: {
  parts: readonly StackPart[];
  bars: readonly { readonly name: string; readonly values: Readonly<Record<string, number>> }[];
  label: string;
  unit: string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const W = 320;
  const nameW = 0;
  const barH = 26;
  const rowH = 52;
  const totals = bars.map((b) => parts.reduce((s, p) => s + (b.values[p.key] ?? 0), 0));
  const maxTotal = Math.max(...totals);
  const niceMax = Math.ceil(maxTotal / 5) * 5;
  const x = (v: number) => nameW + (v / niceMax) * (W - nameW - 4);
  const ticks = Array.from({ length: niceMax / 5 + 1 }, (_, i) => i * 5);
  const [ab, ap] = active ? active.split(':') : [null, null];
  return (
    <div class="viz">
      <div class="viz-legend small">
        {parts.map((p) => (
          <span key={p.key}><i class={`viz-swatch viz-fill-${p.slot}`} />{p.name}</span>
        ))}
      </div>
      <Readout>
        {active && ab !== null && ap !== null
          ? `${bars[Number(ab)].name}, ${parts.find((p) => p.key === ap)?.name.toLowerCase()}: ${(bars[Number(ab)].values[ap] ?? 0).toFixed(2)} ${unit}`
          : `Tap a segment for its exact value.`}
      </Readout>
      <svg class="chart" viewBox={`0 0 ${W} ${bars.length * rowH + 16}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line class="viz-grid" x1={x(t)} x2={x(t)} y1={0} y2={bars.length * rowH} />
            <text class="viz-tick" x={x(t)} y={bars.length * rowH + 12} text-anchor={t === 0 ? 'start' : 'middle'}>{t}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          let acc = 0;
          const y0 = i * rowH;
          return (
            <g key={b.name}>
              <text class="viz-name" x={0} y={y0 + 12}>{b.name}</text>
              <text class="viz-label" x={W - 2} y={y0 + 12} text-anchor="end">{totals[i].toFixed(1)} {unit}</text>
              {parts.map((p) => {
                const v = b.values[p.key] ?? 0;
                if (v <= 0) return null;
                const start = acc;
                acc += v;
                const x0 = x(start) + (start > 0 ? 1 : 0);
                const x1 = x(acc) - 1;
                const w = Math.max(0.5, x1 - x0);
                const fits = w > 28;
                const id = `${i}:${p.key}`;
                return (
                  <g key={p.key} class={`viz-hit${active === id ? ' active' : ''}`} tabIndex={0} role="img"
                    aria-label={`${b.name}, ${p.name}: ${v.toFixed(2)} ${unit}`}
                    onPointerEnter={() => setActive(id)} onFocus={() => setActive(id)} onClick={() => setActive(id)}>
                    <rect class={`viz-fill-${p.slot}`} x={x0} y={y0 + 18} width={w} height={barH} rx="4" />
                    {fits ? (
                      <text class={`viz-inside viz-inside-${p.slot}`} x={x0 + 6} y={y0 + 18 + barH / 2 + 4}>{v.toFixed(1)}</text>
                    ) : null}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <TableView>
        <table class="data-table">
          <thead><tr><th></th>{parts.map((p) => <th key={p.key}>{p.name}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {bars.map((b, i) => (
              <tr key={b.name}><td>{b.name}</td>{parts.map((p) => <td key={p.key}>{(b.values[p.key] ?? 0).toFixed(2)}</td>)}<td>{totals[i].toFixed(2)}</td></tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </div>
  );
}
