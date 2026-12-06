// Board shapes and colours. A board is a track (a curve) with two lanes of holes, one lane per player.
// Holes sit at even spacing along the curve with a small gap after every 5, like a real board.

export type BoardThemeId = 'classic' | 'speedway' | 'space' | 'snake' | 'minimal';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type BoardDecor = 'wood' | 'speedway' | 'space' | 'snake' | 'none';

export interface BoardTheme {
  readonly id: BoardThemeId;
  readonly name: string;
  readonly blurb: string;
  readonly width: number;
  readonly height: number;
  /** Dense points along the middle of the track, from the start to the finish. */
  readonly path: readonly Point[];
  /** Distance from the middle of the track to each lane. */
  readonly laneOffset: number;
  readonly trackWidth: number;
  readonly holeRadius: number;
  readonly pegRadius: number;
  /** Print the score next to every n-th hole (0 = never). */
  readonly labelsEvery: number;
  readonly decor: BoardDecor;
  readonly colors: {
    readonly background: string;
    readonly track: string;
    readonly trackEdge: string;
    readonly hole: string;
    readonly pegs: readonly [string, string];
    readonly text: string;
    readonly accent: string;
  };
}

// ---------- path helpers ----------

function arc(cx: number, cy: number, r: number, from: number, to: number, steps = 40): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = from + ((to - from) * i) / steps;
    return { x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) };
  });
}

/** Back-and-forth rows joined by half-circles, optionally wavy. */
function serpentine(rows: number, left: number, right: number, top: number, gap: number, wave = 0): Point[] {
  const pts: Point[] = [];
  const r = gap / 2;
  for (let row = 0; row < rows; row++) {
    const y = top + row * gap;
    const ltr = row % 2 === 0;
    const steps = 160;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const x = ltr ? left + (right - left) * t : right - (right - left) * t;
      // Waves fade out near the ends so the turns stay round.
      const fade = Math.min(1, Math.min(t, 1 - t) * 8);
      pts.push({ x, y: y + wave * fade * Math.sin(((x - left) / (right - left)) * Math.PI * 6) });
    }
    if (row < rows - 1) {
      pts.push(...(ltr
        ? arc(right, y + r, r, -Math.PI / 2, Math.PI / 2)
        : arc(left, y + r, r, (3 * Math.PI) / 2, Math.PI / 2)));
    } else {
      pts.push({ x: ltr ? right : left, y });
    }
  }
  return pts;
}

/** Two laps of a rounded oval, spiralling inwards so the laps never overlap. */
function speedwayPath(): Point[] {
  const pts: Point[] = [];
  const laps = 2;
  const steps = 1600;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI / 2 + t * laps * 2 * Math.PI;
    const a = 184 - 72 * t;
    const b = 102 - 56 * t;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // A superellipse (|x/a|^4 + |y/b|^4 = 1) looks like a stadium with long straights.
    pts.push({ x: 200 + a * Math.sign(c) * Math.sqrt(Math.abs(c)), y: 116 + b * Math.sign(s) * Math.sqrt(Math.abs(s)) });
  }
  return pts;
}

/** An oval spiral into the centre. */
function spiralPath(): Point[] {
  const pts: Point[] = [];
  const turns = 2.35;
  const steps = 1400;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = Math.PI + t * turns * 2 * Math.PI;
    const k = 1 - 0.8 * t;
    pts.push({ x: 200 + Math.cos(angle) * 182 * k, y: 112 + Math.sin(angle) * 96 * k });
  }
  return pts;
}

export const BOARD_THEMES: readonly BoardTheme[] = [
  {
    id: 'classic', name: 'Classic walnut', blurb: 'A traditional wooden board with brass pegs.',
    width: 400, height: 192, path: serpentine(4, 34, 366, 30, 44), laneOffset: 6.2, trackWidth: 22,
    holeRadius: 2.1, pegRadius: 4, labelsEvery: 0, decor: 'wood',
    colors: {
      background: '#7a4a26', track: '#5c3519', trackEdge: '#9a6a3c', hole: '#2a170a',
      pegs: ['#e0412f', '#3a7be0'], text: '#f3dfbf', accent: '#e2b25a',
    },
  },
  {
    id: 'speedway', name: 'Speedway', blurb: 'Two laps around the oval. First past the flag wins.',
    width: 400, height: 232, path: speedwayPath(), laneOffset: 5.6, trackWidth: 21,
    holeRadius: 1.9, pegRadius: 4, labelsEvery: 0, decor: 'speedway',
    colors: {
      background: '#3f8f3a', track: '#3b3f45', trackEdge: '#f2f2f2', hole: '#15171a',
      pegs: ['#ff4d3d', '#3dc4ff'], text: '#ffffff', accent: '#ffd23f',
    },
  },
  {
    id: 'space', name: 'Deep space', blurb: 'Spiral in towards the planet at the centre of the galaxy.',
    width: 400, height: 224, path: spiralPath(), laneOffset: 5.2, trackWidth: 19,
    holeRadius: 1.8, pegRadius: 3.6, labelsEvery: 0, decor: 'space',
    colors: {
      background: '#0b0f2a', track: '#1d2456', trackEdge: '#7b5cff', hole: '#05071a',
      pegs: ['#ff5ecf', '#5effa1'], text: '#d9e1ff', accent: '#58e0ff',
    },
  },
  {
    id: 'snake', name: 'Garden snake', blurb: 'Slither from the tail to the head.',
    width: 400, height: 200, path: serpentine(4, 38, 362, 34, 44, 6), laneOffset: 6, trackWidth: 22,
    holeRadius: 2, pegRadius: 4, labelsEvery: 0, decor: 'snake',
    colors: {
      background: '#a7d67a', track: '#3f8a3a', trackEdge: '#2b6428', hole: '#183b16',
      pegs: ['#e8434b', '#7b4dff'], text: '#1f3d1c', accent: '#f4e04d',
    },
  },
  {
    id: 'minimal', name: 'Minimal', blurb: 'High contrast with numbers, easy to read across the table.',
    width: 400, height: 192, path: serpentine(4, 34, 366, 30, 44), laneOffset: 6.2, trackWidth: 22,
    holeRadius: 2.2, pegRadius: 4.2, labelsEvery: 10, decor: 'none',
    colors: {
      background: '#ffffff', track: '#eef0f3', trackEdge: '#c9ced6', hole: '#8a94a3',
      pegs: ['#dc2626', '#2563eb'], text: '#111827', accent: '#111827',
    },
  },
];

export function boardTheme(id: BoardThemeId): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0];
}

// ---------- hole layout ----------

export interface BoardLayout {
  /**
   * holes[lane][i]: i = 0 is the start hole, 1–120 the scoring holes, and 121 a second start hole
   * (each player has two pegs, and both start off the scoring track).
   */
  readonly holes: readonly (readonly Point[])[];
  /** The shared 121st (game) hole at the end of the track. */
  readonly finish: Point;
  /** SVG path for the middle of the track. */
  readonly trackD: string;
  /** A point along the track at a score position, with the direction across the track. */
  readonly across: (score: number) => { readonly p: Point; readonly nx: number; readonly ny: number };
}

const cache = new Map<BoardThemeId, BoardLayout>();

export function layoutBoard(theme: BoardTheme): BoardLayout {
  const cached = cache.get(theme.id);
  if (cached) return cached;
  const pts = theme.path;
  const cumulative = [0];
  for (let i = 1; i < pts.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const total = cumulative[cumulative.length - 1];
  const at = (distance: number): { p: Point; nx: number; ny: number } => {
    const target = Math.max(0, Math.min(total, distance));
    let lo = 0;
    let hi = cumulative.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < target) lo = mid;
      else hi = mid;
    }
    const segment = cumulative[hi] - cumulative[lo] || 1;
    const f = (target - cumulative[lo]) / segment;
    const a = pts[lo];
    const b = pts[hi];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { p: { x: a.x + dx * f, y: a.y + dy * f }, nx: -dy / len, ny: dx / len };
  };

  // Along the track: two start holes, 120 holes with a small gap after each 5, then the game hole.
  const margin = theme.trackWidth * 0.55;
  const GAP = 0.55;
  const units = 2.4 + 119 + 23 * GAP + 1.9;
  const h = (total - 2 * margin) / units;
  const distanceOf = (score: number): number => {
    if (score < 0) return margin;
    if (score === 0) return margin + 1.1 * h;
    if (score >= 121) return margin + units * h;
    return margin + 2.4 * h + (score - 1) * h + Math.floor((score - 1) / 5) * GAP * h;
  };
  const holes = [0, 1].map((lane) => {
    const sign = lane === 0 ? -1 : 1;
    const out: Point[] = [];
    for (let i = 0; i <= 121; i++) {
      const { p, nx, ny } = at(distanceOf(i === 121 ? -1 : i));
      out.push({ x: p.x + sign * theme.laneOffset * nx, y: p.y + sign * theme.laneOffset * ny });
    }
    return out;
  });
  const finish = at(distanceOf(121)).p;
  const trackD = 'M' + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L');
  const across = (score: number) => at(score === Math.floor(score) ? distanceOf(score) : (distanceOf(Math.floor(score)) + distanceOf(Math.ceil(score))) / 2);
  const layout: BoardLayout = { holes, finish, trackD, across };
  cache.set(theme.id, layout);
  return layout;
}

/**
 * Where a peg sits for a (possibly fractional, while animating) position:
 * −1 = the spare start hole, 0 = the start hole, 1–120 = the track, 121 = the game hole.
 */
export function pegPoint(layout: BoardLayout, lane: number, position: number): Point {
  const hole = (i: number): Point => (i >= 121 ? layout.finish : i < 0 ? layout.holes[lane][121] : layout.holes[lane][i]);
  const lo = Math.floor(position);
  const f = position - lo;
  const a = hole(lo);
  if (f === 0) return a;
  const b = hole(lo + 1);
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}
