// Arranging tiles into valid sets: the engine behind "what can I play?".
//
// Given tiles that must all be placed (the table) and tiles that may be placed (a rack), find valid sets
// that use every table tile and the best-scoring selection of rack tiles (by default, as many as possible).
// The table can be rearranged completely, so only which tiles are on it matters, not how they're grouped.
//
// Dynamic programming over the numbers 1 to 13, after van Rijn, Takes and Vis, "The Complexity of
// Rummikub Problems" (2015). Going up through the numbers, each color has a few open runs ("slots"); the
// state is how long each open run is (0, 1, 2, or 3 and more). At each number, every tile used either
// extends a run of its color, starts one, or joins a group of that number. A run of length 1 or 2 must be
// extended (it isn't valid yet); one of 3 or more may stop. Jokers can do any of these.
//
// Each color has two slots, or three when there are jokers: up to three runs of one color can hold the same
// number (both copies of a tile plus a joker standing for a third). Four would need both jokers at one
// number, and one of them can always be moved, so three slots are enough.
//
// Pruning. Jokers multiply the states a hundredfold, but almost all of them are beaten by another state.
// An open run of 3 or more can do anything a shorter run or an empty slot can (stop, or take the next tile),
// so a state that's the same except for longer runs, with at least the same score, is never worse. Nor is
// one that has used fewer jokers, when no joker has to be placed. States beaten like this are dropped.
import { type Color, type Counts, JOKER_INDEX, KINDS } from '../core/tiles.ts';

export interface ArrangeInput {
  /** Tiles that must all be placed, by kind (index 52: jokers). */
  readonly forced: Counts;
  /** Tiles that may be placed, by kind (index 52: jokers). */
  readonly optional: Counts;
  /** Score for placing each optional numbered tile, by kind. Default 1 each. */
  readonly weights?: ArrayLike<number>;
  /** Score for placing an optional joker. Default 1. */
  readonly jokerWeight?: number;
  /**
   * Score for an optional joker by the number it stands for (index 1–13), instead of `jokerWeight`. Used for
   * meld points, where a joker is worth the number it stands for. Only allowed with no forced jokers.
   */
  readonly jokerByNumber?: ArrayLike<number>;
  /**
   * Only allow arrangements whose tiles add up to at least this many points (the numbers on them; a joker
   * counts as the number it stands for), as an initial meld must. Only with no forced tiles.
   */
  readonly minPoints?: number;
  /** Keep every state instead of dropping beaten ones. Much slower with jokers; for checking. */
  readonly noPruning?: boolean;
}

/** One tile in an arranged set. */
export interface Cell {
  /** The kind this tile is, or stands for if it's a joker. */
  readonly kind: number;
  readonly joker: boolean;
  /** Whether it came from the optional tiles (the rack). */
  readonly optional: boolean;
}

export interface ArrangedSet {
  readonly type: 'run' | 'group';
  /** Runs low to high; groups by color, jokers last. */
  readonly cells: readonly Cell[];
}

export interface Arrangement {
  readonly score: number;
  readonly sets: readonly ArrangedSet[];
  /** Optional tiles placed, by kind (index 52: jokers). */
  readonly placed: Counts;
  readonly placedCount: number;
}

// ---------------------------------------------------------------------------------------------------------
// Groups: which mixes of colors (each used 0–2 times) plus jokers split into groups of 3–4 distinct colors.

interface GroupPlan {
  readonly colors: readonly Color[];
  readonly jokers: number;
}

/** Split tiles of one number into groups, or null if they can't be. `counts` is per color (0–2). */
function partitionGroups(counts: readonly number[], jokers: number): GroupPlan[] | null {
  const first = counts.findIndex((n) => n > 0);
  if (first < 0) return jokers === 0 ? [] : null;
  const others = [0, 1, 2, 3].filter((c) => c !== first && counts[c] > 0);
  // Every group containing `first` is tried: it plus any of the other colors present, plus jokers.
  for (let mask = 0; mask < 1 << others.length; mask++) {
    const chosen = [first, ...others.filter((_, i) => mask & (1 << i))] as Color[];
    for (let j = 0; j <= jokers; j++) {
      const size = chosen.length + j;
      if (size < 3 || size > 4) continue;
      const rest = counts.slice();
      for (const c of chosen) rest[c]--;
      const tail = partitionGroups(rest, jokers - j);
      if (tail) return [{ colors: chosen, jokers: j }, ...tail];
    }
  }
  return null;
}

// Group summary while going through the colors of one number: how many colors put 1 tile into groups (n1)
// and how many put 2 (n2). Whether they can form groups depends only on these and on the jokers.
const GS_CODE: number[][] = [];
const GS_N1: number[] = [];
const GS_N2: number[] = [];
for (let n1 = 0; n1 <= 4; n1++) {
  GS_CODE.push([]);
  for (let n2 = 0; n1 + n2 <= 4; n2++) {
    GS_CODE[n1][n2] = GS_N1.length;
    GS_N1.push(n1);
    GS_N2.push(n2);
  }
}
const GS_COUNT = GS_N1.length; // 15
/** groupsOk[gs * 3 + jokers]: whether that mix of tiles makes groups. */
const groupsOk: boolean[] = [];
for (let gs = 0; gs < GS_COUNT; gs++) {
  const counts = [0, 0, 0, 0];
  let c = 0;
  for (let i = 0; i < GS_N2[gs]; i++) counts[c++] = 2;
  for (let i = 0; i < GS_N1[gs]; i++) counts[c++] = 1;
  for (let j = 0; j <= 2; j++) groupsOk[gs * 3 + j] = partitionGroups(counts, j) !== null;
}

function addToSummary(gs: number, tiles: number): number {
  if (tiles === 0) return gs;
  const n1 = GS_N1[gs] + (tiles === 1 ? 1 : 0);
  const n2 = GS_N2[gs] + (tiles === 2 ? 1 : 0);
  return GS_CODE[n1][n2];
}

// ---------------------------------------------------------------------------------------------------------
// Run slots for one color: a sorted tuple of open-run lengths (0, 1, 2, 3 = 3 or more).

interface SlotOption {
  /** Index of the new tuple. */
  readonly next: number;
  /** How many slots take a tile at this number. */
  readonly extended: number;
  /** Which positions of the sorted tuple take a tile (for rebuilding the sets). */
  readonly mask: number;
}

interface SlotTable {
  readonly size: number;
  readonly tuples: readonly (readonly number[])[];
  readonly options: readonly (readonly SlotOption[])[];
  /** Whether every run in the tuple is complete (no run of 1 or 2 left open). */
  readonly closed: readonly boolean[];
  /** For each tuple, the other tuples that are never worse (see the pruning note at the top). */
  readonly better: readonly (readonly number[])[];
  /** Runs that need the next tile (length 1 or 2), and runs that need the next two (length 1). */
  readonly short: readonly number[];
  readonly single: readonly number[];
}

/** Whether a run of length `a` can do anything one of length `b` can. */
function runBeats(a: number, b: number): boolean {
  return a === b || a === 3 || (a === 2 && b === 1);
}

function slotTable(k: number): SlotTable {
  const tuples: number[][] = [];
  const build = (prefix: number[]) => {
    if (prefix.length === k) {
      tuples.push(prefix);
      return;
    }
    for (let l = prefix.length ? prefix[prefix.length - 1] : 0; l <= 3; l++) build([...prefix, l]);
  };
  build([]);
  const index = new Map(tuples.map((t, i) => [t.join(','), i]));
  const options = tuples.map((t) => {
    const out: SlotOption[] = [];
    const seen = new Set<string>();
    for (let mask = 0; mask < 1 << k; mask++) {
      // Runs of 1 or 2 must take a tile.
      if (t.some((l, p) => (l === 1 || l === 2) && !(mask & (1 << p)))) continue;
      const next = t.map((l, p) => (mask & (1 << p) ? Math.min(l + 1, 3) : 0)).sort((a, b) => a - b);
      const extended = t.filter((_, p) => mask & (1 << p)).length;
      const key = `${next.join(',')}/${extended}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ next: index.get(next.join(','))!, extended, mask });
    }
    return out;
  });
  // Tuple a beats tuple b if its runs can be matched up with b's so that each beats its partner.
  const orders = k === 2 ? [[0, 1], [1, 0]] : [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const better = tuples.map((b, bi) =>
    tuples.flatMap((a, ai) => (ai !== bi && orders.some((order) => order.every((q, i) => runBeats(a[q], b[i]))) ? [ai] : [])),
  );
  return {
    size: tuples.length,
    tuples,
    options,
    closed: tuples.map((t) => t.every((l) => l === 0 || l === 3)),
    better,
    short: tuples.map((t) => t.filter((l) => l === 1 || l === 2).length),
    single: tuples.map((t) => t.filter((l) => l === 1).length),
  };
}

const SLOTS = [slotTable(2), slotTable(3)];

// ---------------------------------------------------------------------------------------------------------

/**
 * One step of the DP: the states reached, each with its best score and how it was reached (the state it came
 * from in the step before, and the choice made). States beaten by others are marked dead.
 */
interface Layer {
  readonly keys: number[];
  readonly scores: number[];
  readonly from: number[];
  readonly choice: number[];
  readonly index: Map<number, number>;
}

function emptyLayer(): Layer {
  return { keys: [], scores: [], from: [], choice: [], index: new Map() };
}

/** Record reaching `key` with `score`, if it's the best way so far. */
function reach(layer: Layer, key: number, score: number, from: number, choice: number): void {
  const at = layer.index.get(key);
  if (at === undefined) {
    layer.index.set(key, layer.keys.length);
    layer.keys.push(key);
    layer.scores.push(score);
    layer.from.push(from);
    layer.choice.push(choice);
  } else if (score > layer.scores[at]) {
    layer.scores[at] = score;
    layer.from[at] = from;
    layer.choice[at] = choice;
  }
}

const DEAD = -Infinity;

/**
 * The best way to place every forced tile and some optional ones in valid sets, or null if the forced tiles
 * can't all be placed.
 */
export function arrange(input: ArrangeInput): Arrangement | null {
  const { forced, optional } = input;
  const forcedJokers = forced[JOKER_INDEX];
  const jokers = forcedJokers + optional[JOKER_INDEX];
  if (input.jokerByNumber && forcedJokers > 0) throw new Error('jokerByNumber needs no forced jokers');
  for (let k = 0; k < KINDS; k++) {
    if (forced[k] + optional[k] > 2) throw new Error('More than two copies of a tile');
  }
  if (jokers > 2) throw new Error('More than two jokers');
  const minPoints = input.minPoints ?? 0;
  if (minPoints > 0 && forced.some((n) => n > 0)) throw new Error('minPoints needs no forced tiles');
  const weights = input.weights;
  const jokerScore = (number: number) => (input.jokerByNumber ? input.jokerByNumber[number] : input.jokerWeight ?? 1);

  const table = SLOTS[jokers > 0 ? 1 : 0];
  const T = table.size;
  const POW = [1, T, T * T, T * T * T];
  const J = jokers + 1;
  // Points so far, counted up to minPoints (only tracked when there's a minimum).
  const V = minPoints + 1;
  const keyOf = (slots: number, used: number, points: number, gs: number) => ((slots * J + used) * V + points) * GS_COUNT + gs;
  const tilesOf = (color: number, number: number) => (number > 13 ? 0 : forced[color * 13 + number - 1] + optional[color * 13 + number - 1]);

  /** Mark the states another state beats as dead (see the note at the top). */
  const prune = (layer: Layer) => {
    if (input.noPruning) return;
    const { keys, scores, index } = layer;
    const beaten: number[] = [];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const score = scores[i];
      const gs = key % GS_COUNT;
      const rest = (key - gs) / GS_COUNT;
      const points = rest % V;
      const used = ((rest - points) / V) % J;
      const slots = ((rest - points) / V - used) / J;
      let isBeaten = false;
      for (let color = 0; color < 4 && !isBeaten; color++) {
        const tuple = Math.floor(slots / POW[color]) % T;
        const better = table.better[tuple];
        for (let b = 0; b < better.length; b++) {
          const at = index.get(keyOf(slots + (better[b] - tuple) * POW[color], used, points, gs));
          if (at !== undefined && scores[at] >= score) {
            isBeaten = true;
            break;
          }
        }
      }
      // Fewer jokers used is never worse when none has to be placed: the spare ones can do what the others did.
      for (let u = 0; u < used && !isBeaten && forcedJokers === 0; u++) {
        const at = index.get(keyOf(slots, u, points, gs));
        if (at !== undefined && scores[at] >= score) isBeaten = true;
      }
      // Nor is having more points towards the minimum.
      for (let v = points + 1; v < V && !isBeaten; v++) {
        const at = index.get(keyOf(slots, used, v, gs));
        if (at !== undefined && scores[at] >= score) isBeaten = true;
      }
      if (isBeaten) beaten.push(i);
    }
    for (const i of beaten) scores[i] = DEAD;
  };

  let layer = emptyLayer();
  reach(layer, keyOf(0, 0, 0, 0), 0, -1, 0);
  const steps: { from: Int32Array; choice: Uint8Array }[] = [];
  const finish = (next: Layer) => {
    steps.push({ from: Int32Array.from(next.from), choice: Uint8Array.from(next.choice) });
    layer = next;
  };
  const needJokers = new Array<number>(T);

  for (let number = 1; number <= 13; number++) {
    for (let color = 0; color < 4; color++) {
      const kind = color * 13 + number - 1;
      const mustUse = forced[kind];
      const mayUse = optional[kind];
      const weight = weights ? weights[kind] : 1;
      const jokerHere = jokerScore(number);
      // Jokers each run state will need to finish its short runs, at the least (Infinity: it can't).
      const ahead1 = tilesOf(color, number + 1);
      const ahead2 = tilesOf(color, number + 2);
      for (let t = 0; t < T; t++) {
        const need1 = table.short[t];
        const need2 = table.single[t];
        if ((need1 > 0 && number + 1 > 13) || (need2 > 0 && number + 2 > 13)) needJokers[t] = Infinity;
        else needJokers[t] = Math.max(0, need1 - ahead1) + Math.max(0, need2 - ahead2);
      }
      const next = emptyLayer();
      const { keys, scores } = layer;
      for (let i = 0; i < keys.length; i++) {
        const score = scores[i];
        if (score === DEAD) continue;
        const key = keys[i];
        const gs = key % GS_COUNT;
        const rest = (key - gs) / GS_COUNT;
        const points = rest % V;
        const used = ((rest - points) / V) % J;
        const slots = ((rest - points) / V - used) / J;
        const tuple = Math.floor(slots / POW[color]) % T;
        const base = slots - tuple * POW[color];
        const options = table.options[tuple];
        for (let o = 0; o < options.length; o++) {
          const option = options[o];
          const spare = jokers - used - needJokers[option.next];
          if (spare < 0) continue;
          const maxJokers = Math.min(option.extended, spare);
          for (let y = 0; y <= mayUse; y++) {
            const real = mustUse + y;
            for (let jr = 0; jr <= maxJokers; jr++) {
              const inRuns = option.extended - jr;
              if (inRuns > real) continue;
              const nextPoints = Math.min(minPoints, points + (y + jr) * number);
              const nextKey = keyOf(base + option.next * POW[color], used + jr, nextPoints, addToSummary(gs, real - inRuns));
              reach(next, nextKey, score + y * weight + jr * jokerHere, i, (o * 3 + y) * 3 + jr);
            }
          }
        }
      }
      if (next.keys.length === 0) return null;
      finish(next);
    }
    // Close the number: the tiles put aside for groups (plus any jokers) must form groups.
    const next = emptyLayer();
    const jokerHere = jokerScore(number);
    const { keys, scores } = layer;
    for (let i = 0; i < keys.length; i++) {
      const score = scores[i];
      if (score === DEAD) continue;
      const key = keys[i];
      const gs = key % GS_COUNT;
      const rest = (key - gs) / GS_COUNT;
      const points = rest % V;
      const used = ((rest - points) / V) % J;
      const slots = ((rest - points) / V - used) / J;
      for (let jg = 0; used + jg <= jokers; jg++) {
        if (groupsOk[gs * 3 + jg]) {
          reach(next, keyOf(slots, used + jg, Math.min(minPoints, points + jg * number), 0), score + jg * jokerHere, i, jg);
        }
      }
    }
    if (next.keys.length === 0) return null;
    prune(next);
    finish(next);
  }

  // Every run must be complete, every forced joker placed, and the points reached.
  let best = -1;
  for (let i = 0; i < layer.keys.length; i++) {
    const score = layer.scores[i];
    if (score === DEAD || (best >= 0 && score <= layer.scores[best])) continue;
    const key = layer.keys[i];
    const rest = (key - (key % GS_COUNT)) / GS_COUNT;
    const points = rest % V;
    const used = ((rest - points) / V) % J;
    const slots = ((rest - points) / V - used) / J;
    if (used < forcedJokers || points < minPoints) continue;
    let closed = true;
    for (let color = 0; color < 4 && closed; color++) closed = table.closed[Math.floor(slots / POW[color]) % T];
    if (closed) best = i;
  }
  if (best < 0) return null;
  const choices = new Array<number>(steps.length);
  for (let s = steps.length - 1, at = best; s >= 0; s--) {
    choices[s] = steps[s].choice[at];
    at = steps[s].from[at];
  }
  const score = layer.scores[best] - forcedJokers * (input.jokerWeight ?? 1);
  return rebuild(input, table, choices, score);
}

/** Build the sets from the choices made at each step. */
function rebuild(input: ArrangeInput, table: SlotTable, choices: readonly number[], score: number): Arrangement {
  const { forced } = input;
  const forcedJokers = forced[JOKER_INDEX];
  let jokersPlaced = 0;
  const jokerCell = (kind: number): Cell => ({ kind, joker: true, optional: jokersPlaced++ >= forcedJokers });
  const placed = new Uint8Array(KINDS + 1);
  const sets: ArrangedSet[] = [];
  // Open runs per color, kept in the same order as the DP's sorted tuples.
  const runs: Cell[][][] = [0, 1, 2, 3].map(() => Array.from({ length: table.tuples[0].length }, () => []));
  const capped = (run: readonly Cell[]) => Math.min(run.length, 3);
  let step = 0;

  for (let number = 1; number <= 13; number++) {
    const groupCells: Cell[][] = [[], [], [], []];
    for (let color = 0; color < 4; color++) {
      const choice = choices[step++];
      const jr = choice % 3;
      const y = Math.floor(choice / 3) % 3;
      const o = Math.floor(choice / 9);
      const kind = color * 13 + number - 1;
      const slotRuns = runs[color].sort((a, b) => capped(a) - capped(b));
      const tuple = table.tuples.findIndex((t) => t.every((l, p) => l === capped(slotRuns[p])));
      const option = table.options[tuple][o];
      const real: Cell[] = [];
      for (let i = 0; i < forced[kind]; i++) real.push({ kind, joker: false, optional: false });
      for (let i = 0; i < y; i++) real.push({ kind, joker: false, optional: true });
      placed[kind] += y;
      let jokersLeft = jr;
      for (let p = 0; p < slotRuns.length; p++) {
        if (option.mask & (1 << p)) {
          if (jokersLeft > 0) {
            slotRuns[p].push(jokerCell(kind));
            jokersLeft--;
          } else {
            slotRuns[p].push(real.shift()!);
          }
        } else {
          if (slotRuns[p].length >= 3) sets.push({ type: 'run', cells: slotRuns[p] });
          slotRuns[p] = [];
        }
      }
      groupCells[color] = real;
    }
    const jg = choices[step++];
    const plan = partitionGroups(groupCells.map((cells) => cells.length), jg)!;
    for (const g of plan) {
      const cells: Cell[] = g.colors.map((c) => groupCells[c].shift()!);
      const missing = ([0, 1, 2, 3] as Color[]).filter((c) => !g.colors.includes(c));
      for (let j = 0; j < g.jokers; j++) cells.push(jokerCell(missing[j] * 13 + number - 1));
      sets.push({ type: 'group', cells });
    }
  }
  for (const colorRuns of runs) {
    for (const run of colorRuns) if (run.length >= 3) sets.push({ type: 'run', cells: run });
  }
  placed[JOKER_INDEX] = Math.max(0, jokersPlaced - forcedJokers);
  let placedCount = 0;
  for (const n of placed) placedCount += n;
  return { score, sets, placed, placedCount };
}

/** Whether these tiles can all be laid out in valid sets. */
export function canArrange(tiles: Counts): boolean {
  return arrange({ forced: tiles, optional: new Uint8Array(KINDS + 1) }) !== null;
}
