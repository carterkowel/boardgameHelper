// A cribbage board drawn in SVG. Each player has two pegs; on every score the back peg
// jumps ahead of the front one, travelling along the track.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type BoardLayout, type BoardTheme, type BoardThemeId, type Point, boardTheme, layoutBoard, pegPoint } from './boardThemes.ts';

interface BoardProps {
  readonly theme: BoardThemeId;
  /** Score per side (0–121). */
  readonly scores: readonly number[];
  /** Where each side's back peg is (its score before the latest points). */
  readonly backPegs: readonly number[];
  readonly names?: readonly string[];
  /** Show names and scores under the board. */
  readonly legend?: boolean;
  /** Side that deals the current hand, marked in the legend. */
  readonly dealer?: number | null;
}

let boardCount = 0;

export function Board({ theme: themeId, scores, backPegs, names = ['Player 1', 'Player 2'], legend = true, dealer = null }: BoardProps) {
  const theme = boardTheme(themeId);
  const layout = layoutBoard(theme);
  const [uid] = useState(() => `bd${++boardCount}`);
  const label = names.map((n, i) => `${n} ${scores[i] ?? 0}`).join(', ');

  return (
    <div>
      <div class="board-wrap">
        <svg class="board" viewBox={`0 0 ${theme.width} ${theme.height}`} role="img" aria-label={`Cribbage board: ${label}`}>
          <Background theme={theme} uid={uid} />
          <Track theme={theme} layout={layout} />
          <Foreground theme={theme} layout={layout} />
          {[0, 1].map((lane) => (
            <PegPair key={lane} theme={theme} layout={layout} lane={lane} score={scores[lane] ?? 0} back={backPegs[lane] ?? 0} />
          ))}
        </svg>
      </div>
      {legend ? (
        <div class="board-legend">
          {[0, 1].map((i) => (
            <span class="who" key={i}>
              <span class="peg-dot" style={{ background: theme.colors.pegs[i] }} />
              <span class="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{names[i]}</span>
              {dealer === i ? <span class="dealer-chip" title="Dealer">D</span> : null}
              <span class="num">{scores[i] ?? 0}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---------- track and holes ----------

function Track({ theme, layout }: { theme: BoardTheme; layout: BoardLayout }) {
  const { colors } = theme;
  const half = theme.trackWidth / 2;
  const tick = (s: number, text: string) => {
    const { p, nx, ny } = layout.across(s);
    return (
      <g key={text}>
        <line x1={p.x - nx * half} y1={p.y - ny * half} x2={p.x + nx * half} y2={p.y + ny * half}
          stroke={colors.accent} stroke-width="1.4" stroke-linecap="round" />
        <text x={p.x + nx * (half + 4.5)} y={p.y + ny * (half + 4.5)} fill={colors.accent} font-size="6.5" font-weight="800"
          text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">{text}</text>
      </g>
    );
  };
  const numbers: JSX.Element[] = [];
  if (theme.labelsEvery > 0) {
    for (let s = theme.labelsEvery; s <= 120; s += theme.labelsEvery) {
      const { p, nx, ny } = layout.across(s);
      const d = -(theme.laneOffset + 7.5);
      numbers.push(
        <text key={s} x={p.x + nx * d} y={p.y + ny * d} fill={colors.text} font-size="5.6" font-weight="700" opacity="0.7"
          text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">{s}</text>,
      );
    }
  }
  const start = layout.across(0.5);
  return (
    <g>
      <path d={layout.trackD} fill="none" stroke={colors.trackEdge} stroke-width={theme.trackWidth + 3}
        stroke-linecap={theme.decor === 'snake' ? 'butt' : 'round'} stroke-linejoin="round" />
      <path d={layout.trackD} fill="none" stroke={colors.track} stroke-width={theme.trackWidth}
        stroke-linecap={theme.decor === 'snake' ? 'butt' : 'round'} stroke-linejoin="round" />
      {theme.decor === 'snake' ? (
        <path d={layout.trackD} fill="none" stroke="#5aa64f" stroke-width={theme.trackWidth * 0.32}
          stroke-dasharray="3 5" stroke-linecap="round" opacity="0.6" />
      ) : null}
      {[0, 1].map((lane) => (
        <polyline key={lane} points={layout.holes[lane].slice(0, 121).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          fill="none" stroke={theme.colors.pegs[lane]} stroke-width="0.9" opacity="0.4" />
      ))}
      {[0, 1].map((lane) => layout.holes[lane].map((p, i) => (
        <circle key={`${lane}-${i}`} cx={p.x} cy={p.y} r={i === 0 || i === 121 ? theme.holeRadius * 1.05 : theme.holeRadius} fill={colors.hole} />
      )))}
      <line x1={start.p.x - start.nx * half} y1={start.p.y - start.ny * half} x2={start.p.x + start.nx * half} y2={start.p.y + start.ny * half}
        stroke={colors.text} stroke-width="1" opacity="0.55" />
      {tick(60.5, 'SS')}
      {tick(90.5, 'S')}
      <circle cx={layout.finish.x} cy={layout.finish.y} r={theme.holeRadius * 2.1} fill={colors.hole} stroke={colors.accent} stroke-width="1.6" />
      {numbers}
    </g>
  );
}

// ---------- pegs ----------

interface PegAnim {
  readonly a: number;
  readonly b: number;
  readonly liftA: number;
  readonly liftB: number;
}

/** Board positions for a side's two pegs: [front, back]. −1 and 0 are the two start holes. */
function pegTargets(score: number, back: number): [number, number] {
  if (score <= 0) return [0, -1];
  return [Math.min(score, 121), back <= 0 ? 0 : Math.min(back, 120)];
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Animated positions of a side's two physical pegs (A and B), which take turns being in front. */
function useAnimatedPegs(front: number, back: number): PegAnim & { frontIsA: boolean } {
  const targets = useRef<[number, number]>([front, back]);
  const [shown, setShown] = useState<PegAnim>({ a: front, b: back, liftA: 0, liftB: 0 });
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    const [pa, pb] = targets.current;
    let next: [number, number];
    if (pa === front && pb === back) next = [pa, pb];
    else if (pa === back) next = [back, front]; // B leapfrogs A
    else if (pb === back) next = [front, back]; // A leapfrogs B
    else {
      const keep = Math.abs(pa - front) + Math.abs(pb - back);
      const swap = Math.abs(pa - back) + Math.abs(pb - front);
      next = keep <= swap ? [front, back] : [back, front];
    }
    targets.current = next;
    const from = shownRef.current;
    const distance = Math.max(Math.abs(next[0] - from.a), Math.abs(next[1] - from.b));
    if (distance === 0 && from.liftA === 0 && from.liftB === 0) return;
    if (prefersReducedMotion() || distance === 0) {
      setShown({ a: next[0], b: next[1], liftA: 0, liftB: 0 });
      return;
    }
    const duration = Math.min(1500, 320 + 45 * distance);
    const movesA = next[0] !== from.a;
    const movesB = next[1] !== from.b;
    const startTime = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const lift = t < 1 ? Math.sin(Math.PI * t) : 0;
      setShown({
        a: from.a + (next[0] - from.a) * e,
        b: from.b + (next[1] - from.b) * e,
        liftA: movesA ? lift : 0,
        liftB: movesB ? lift : 0,
      });
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [front, back]);

  return { ...shown, frontIsA: targets.current[0] === front };
}

function PegPair({ theme, layout, lane, score, back }: { theme: BoardTheme; layout: BoardLayout; lane: number; score: number; back: number }) {
  const [front, rear] = pegTargets(score, back);
  const anim = useAnimatedPegs(front, rear);
  const color = theme.colors.pegs[lane];
  const pegs = [
    { pos: anim.a, lift: anim.liftA, isFront: anim.frontIsA },
    { pos: anim.b, lift: anim.liftB, isFront: !anim.frontIsA },
  ].sort((x, y) => Number(x.isFront) - Number(y.isFront) || x.lift - y.lift);
  return (
    <g>
      {pegs.map((peg, i) => (
        <Peg key={i} at={pegPoint(layout, lane, peg.pos)} r={theme.pegRadius * (peg.isFront ? 1 : 0.86)} color={color} lift={peg.lift} />
      ))}
    </g>
  );
}

function Peg({ at, r, color, lift }: { at: Point; r: number; color: string; lift: number }) {
  const scale = 1 + 0.5 * lift;
  return (
    <g transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) scale(${scale.toFixed(3)})`}>
      <circle r={r} cx={0.6 + lift * 1.2} cy={0.9 + lift * 1.6} fill="rgba(0,0,0,0.35)" />
      <circle r={r} fill={color} stroke="rgba(0,0,0,0.5)" stroke-width="0.7" />
      <circle r={r * 0.36} cx={-r * 0.32} cy={-r * 0.34} fill="rgba(255,255,255,0.6)" />
    </g>
  );
}

// ---------- decoration ----------

/** A repeatable pseudo-random sequence, so decorations look the same every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function Background({ theme, uid }: { theme: BoardTheme; uid: string }) {
  const { width: w, height: h, colors } = theme;
  switch (theme.decor) {
    case 'wood': {
      const rand = seeded(7);
      const grain = Array.from({ length: 14 }, (_, k) => {
        const y0 = (k + 0.5) * (h / 14) + (rand() - 0.5) * 6;
        const amp = 1.5 + rand() * 3;
        const freq = 1 + rand() * 2;
        let d = `M0,${y0.toFixed(1)}`;
        for (let x = 10; x <= w; x += 10) d += ` L${x},${(y0 + amp * Math.sin((x / w) * Math.PI * 2 * freq + k)).toFixed(1)}`;
        return <path key={k} d={d} fill="none" stroke="#3b200c" stroke-width={0.6 + rand() * 1.2} opacity={0.18 + rand() * 0.15} />;
      });
      return (
        <g>
          <defs>
            <linearGradient id={`${uid}-wood`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#8a5630" />
              <stop offset="0.5" stop-color={colors.background} />
              <stop offset="1" stop-color="#5f3619" />
            </linearGradient>
          </defs>
          <rect width={w} height={h} fill={`url(#${uid}-wood)`} />
          {grain}
          <rect x="2" y="2" width={w - 4} height={h - 4} rx="10" fill="none" stroke="#e2b25a" stroke-width="1" opacity="0.35" />
        </g>
      );
    }
    case 'speedway': {
      const stripes = Array.from({ length: 10 }, (_, k) => (
        <rect key={k} x={k * (w / 10)} y="0" width={w / 20} height={h} fill="#ffffff" opacity="0.05" />
      ));
      return (
        <g>
          <rect width={w} height={h} fill={colors.background} />
          {stripes}
          <text x={w / 2} y={h / 2 - 4} fill="#ffffff" opacity="0.9" font-size="17" font-weight="900" font-style="italic"
            text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" letter-spacing="1">CRIBBAGE 121</text>
          <text x={w / 2} y={h / 2 + 12} fill={colors.accent} font-size="7" font-weight="800"
            text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif" letter-spacing="3">SPEEDWAY</text>
        </g>
      );
    }
    case 'space': {
      const rand = seeded(42);
      const stars = Array.from({ length: 90 }, (_, k) => (
        <circle key={k} cx={rand() * w} cy={rand() * h} r={0.3 + rand() * 0.9} fill="#ffffff" opacity={0.25 + rand() * 0.6} />
      ));
      const c = { x: 200, y: 112 };
      return (
        <g>
          <defs>
            <radialGradient id={`${uid}-neb`} cx="0.3" cy="0.3" r="0.8">
              <stop offset="0" stop-color="#3a2a8a" stop-opacity="0.7" />
              <stop offset="1" stop-color={colors.background} stop-opacity="0" />
            </radialGradient>
            <radialGradient id={`${uid}-planet`} cx="0.35" cy="0.35" r="0.7">
              <stop offset="0" stop-color="#ffd27a" />
              <stop offset="1" stop-color="#e0662e" />
            </radialGradient>
          </defs>
          <rect width={w} height={h} fill={colors.background} />
          <rect width={w} height={h} fill={`url(#${uid}-neb)`} />
          {stars}
          <ellipse cx={c.x} cy={c.y} rx="13" ry="3.6" fill="none" stroke="#ffd27a" stroke-width="1" opacity="0.7" transform={`rotate(-18 ${c.x} ${c.y})`} />
          <circle cx={c.x} cy={c.y} r="7.5" fill={`url(#${uid}-planet)`} />
        </g>
      );
    }
    case 'snake': {
      const rand = seeded(3);
      const flowers = Array.from({ length: 24 }, (_, k) => {
        const x = rand() * w;
        const y = rand() * h;
        const hue = ['#fff6a8', '#ffffff', '#ffc2d1'][k % 3];
        return <circle key={k} cx={x} cy={y} r={1 + rand() * 1.2} fill={hue} opacity="0.75" />;
      });
      return (
        <g>
          <rect width={w} height={h} fill={colors.background} />
          {flowers}
        </g>
      );
    }
    default:
      return (
        <g>
          <rect width={w} height={h} fill={colors.background} />
          <rect x="0.5" y="0.5" width={w - 1} height={h - 1} rx="12" fill="none" stroke={colors.trackEdge} />
        </g>
      );
  }
}

function Foreground({ theme, layout }: { theme: BoardTheme; layout: BoardLayout }) {
  if (theme.decor === 'speedway') {
    // Checkered flag across the track at the finish.
    const { p, nx, ny } = layout.across(120.5);
    const tx = ny;
    const ty = -nx;
    const half = theme.trackWidth / 2;
    const size = theme.trackWidth / 6;
    const squares: JSX.Element[] = [];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 2; j++) {
        const u = -half + (i + 0.5) * size;
        const v = (j - 0.5) * size;
        const x = p.x + nx * u + tx * v;
        const y = p.y + ny * u + ty * v;
        squares.push(
          <rect key={`${i}-${j}`} x={x - size / 2} y={y - size / 2} width={size} height={size}
            fill={(i + j) % 2 === 0 ? '#111' : '#fff'} transform={`rotate(${(Math.atan2(ny, nx) * 180) / Math.PI} ${x} ${y})`} />,
        );
      }
    }
    return <g opacity="0.9">{squares}</g>;
  }
  if (theme.decor === 'snake') {
    const pts = theme.path;
    const end = pts[pts.length - 1];
    const prev = pts[pts.length - 6];
    const angle = (Math.atan2(end.y - prev.y, end.x - prev.x) * 180) / Math.PI;
    const start = pts[0];
    const after = pts[5];
    const tailAngle = (Math.atan2(start.y - after.y, start.x - after.x) * 180) / Math.PI;
    const tw = theme.trackWidth;
    return (
      <g>
        <g transform={`translate(${end.x} ${end.y}) rotate(${angle})`}>
          <path d={`M${tw * 1.35},0 l6,-2.2 M${tw * 1.35},0 l6,2.2`} stroke="#d62828" stroke-width="1.2" stroke-linecap="round" fill="none" />
          <ellipse cx={tw * 0.55} cy="0" rx={tw * 0.82} ry={tw * 0.62} fill={theme.colors.track} stroke={theme.colors.trackEdge} stroke-width="1.5" />
          <circle cx={tw * 0.85} cy={-tw * 0.3} r="2.6" fill="#fff" />
          <circle cx={tw * 0.85} cy={tw * 0.3} r="2.6" fill="#fff" />
          <circle cx={tw * 0.95} cy={-tw * 0.3} r="1.3" fill="#111" />
          <circle cx={tw * 0.95} cy={tw * 0.3} r="1.3" fill="#111" />
        </g>
        <g transform={`translate(${start.x} ${start.y}) rotate(${tailAngle})`}>
          <path d={`M0,${-tw / 2 - 1.5} L${tw * 0.9},0 L0,${tw / 2 + 1.5} Z`} fill={theme.colors.trackEdge} />
          <path d={`M0,${-tw / 2} L${tw * 0.8},0 L0,${tw / 2} Z`} fill={theme.colors.track} />
        </g>
      </g>
    );
  }
  return null;
}
