// Explaining a play as a few simple steps that change as little of the table as possible.
//
// The solver only says which tiles end up on the table. To explain the play, sets are kept exactly as they
// are wherever the rest can still be arranged (largest sets first), then sets that only need rack tiles
// added are found, and what's left is shown as new sets from the rack or a rearrangement of a few sets.
import { type TableSet, displayOrder, shapeOf } from '../core/sets.ts';
import { type Color, type Counts, type Tile, JOKER_INDEX, KINDS, colorOfKind, countsOf, numberOfKind } from '../core/tiles.ts';
import { type ArrangedSet, arrange, canArrange } from './arrange.ts';
import type { Play } from './play.ts';

export type Step =
  /** Put down sets from the rack: the initial meld. */
  | { readonly type: 'meld'; readonly sets: readonly TableSet[] }
  /** Add rack tiles to a set on the table. */
  | { readonly type: 'add'; readonly set: TableSet; readonly tiles: readonly Tile[]; readonly result: TableSet }
  /** Put down a new set made only of rack tiles. */
  | { readonly type: 'new'; readonly set: TableSet }
  /** Take some sets apart and, with some rack tiles, make new ones. */
  | { readonly type: 'rearrange'; readonly from: readonly TableSet[]; readonly tiles: readonly Tile[]; readonly into: readonly TableSet[] }
  /** Swap a rack tile for the joker standing for it (when only a swap can free a joker). */
  | { readonly type: 'swap'; readonly tile: Tile; readonly joker: Tile; readonly before: TableSet; readonly after: TableSet };

export interface PlacedSet {
  /** In display order. */
  readonly tiles: TableSet;
  /** Tiles that came from the rack this turn. */
  readonly fromRack: ReadonlySet<Tile>;
  /** False for sets left exactly as they were. */
  readonly changed: boolean;
}

export interface Explanation {
  readonly steps: readonly Step[];
  /** The table afterwards, sets in their old places where they have one. */
  readonly table: readonly PlacedSet[];
  /** The rack tiles played. */
  readonly played: readonly Tile[];
  /** Jokers freed by a swap this turn, which go back on the table like rack tiles. */
  readonly freed?: ReadonlySet<Tile>;
}

/** Take a tile of this kind (or a joker, for JOKER_INDEX) out of the pool. */
function take(pool: Tile[], kind: number): Tile {
  const i = pool.findIndex((t) => (kind === JOKER_INDEX ? t.joker : !t.joker && t.kind === kind));
  if (i < 0) throw new Error('Tile missing from the pool');
  return pool.splice(i, 1)[0];
}

function takeCounts(pool: Tile[], counts: Counts): Tile[] {
  const out: Tile[] = [];
  for (let k = 0; k <= KINDS; k++) for (let i = 0; i < counts[k]; i++) out.push(take(pool, k));
  return out;
}

/**
 * Rack tiles that could be added to a set without touching anything else: more numbers on either end of a
 * run, or a missing color in a group of 3. Most tiles first. Jokers only where no real tile fits.
 */
function additions(set: TableSet, rest: readonly Tile[]): { low: Tile[]; high: Tile[] }[] {
  const shape = shapeOf(set);
  if (!shape) return [];
  const out: { low: Tile[]; high: Tile[]; size: number }[] = [];
  if (shape.type === 'run') {
    const color = colorOfKind(shape.stands[0]);
    const first = numberOfKind(shape.stands[0]);
    const last = first + set.length - 1;
    for (let below = 0; below < first; below++) {
      for (let above = 0; last + above <= 13; above++) {
        if (below + above === 0 || set.length + below + above > 13) continue;
        const pool = rest.slice();
        const pick = (number: number) => {
          const kind = color * 13 + number - 1;
          const i = pool.findIndex((t) => !t.joker && t.kind === kind);
          const j = i >= 0 ? i : pool.findIndex((t) => t.joker);
          return j >= 0 ? pool.splice(j, 1)[0] : null;
        };
        const low: (Tile | null)[] = [];
        for (let n = first - below; n < first; n++) low.push(pick(n));
        const high: (Tile | null)[] = [];
        for (let n = last + 1; n <= last + above; n++) high.push(pick(n));
        if (low.includes(null) || high.includes(null)) continue;
        out.push({ low: low as Tile[], high: high as Tile[], size: below + above });
      }
    }
  } else if (set.length === 3) {
    const number = numberOfKind(shape.stands[0]);
    const colors = new Set(shape.stands.map(colorOfKind));
    for (let c = 0; c < 4; c++) {
      if (colors.has(c as Color)) continue;
      const tile = rest.find((t) => !t.joker && t.kind === c * 13 + number - 1);
      if (tile) out.push({ low: [], high: [tile], size: 1 });
    }
    const joker = rest.find((t) => t.joker);
    if (joker) out.push({ low: [], high: [joker], size: 1 });
  }
  return out.sort((a, b) => b.size - a.size);
}

/** Explain a play found by the solver, given the actual tiles on the table and on the rack. */
export function explainPlay(table: readonly TableSet[], rack: readonly Tile[], play: Play): Explanation {
  const rackPool = rack.slice();
  const steps: Step[] = [];
  // The sets on the table before the rearranging starts (with the meld, if there is one).
  const sets: TableSet[] = table.map(displayOrder);
  const isMeld: boolean[] = sets.map(() => false);
  let meldTiles: Tile[] = [];
  if (play.meld) {
    const meldSets = play.meld.arrangement.sets.map((s) => s.cells.map((c) => take(rackPool, c.joker ? JOKER_INDEX : c.kind)));
    steps.push({ type: 'meld', sets: meldSets });
    for (const s of meldSets) {
      sets.push(s);
      isMeld.push(true);
    }
    meldTiles = meldSets.flat();
  }
  const meldCounts = countsOf(meldTiles);
  let rest = takeCounts(rackPool, play.played.map((n, k) => n - meldCounts[k]));
  const played = [...meldTiles, ...rest];

  // 1. Keep sets exactly as they are while the others and the rack tiles can still be arranged.
  const order = sets.map((_, i) => i).sort((a, b) => sets[b].length - sets[a].length);
  const kept = new Set<number>();
  const extended = new Map<number, { low: Tile[]; high: Tile[] }>();
  const loose = (skip: number) => sets.flatMap((s, i) => (kept.has(i) || extended.has(i) || i === skip ? [] : s));
  for (const i of order) {
    if (canArrange(countsOf([...loose(i), ...rest]))) kept.add(i);
  }
  // 2. Sets that only need rack tiles added.
  for (const i of order) {
    if (kept.has(i)) continue;
    for (const option of additions(sets[i], rest)) {
      const added = new Set([...option.low, ...option.high]);
      const left = rest.filter((t) => !added.has(t));
      if (canArrange(countsOf([...loose(i), ...left]))) {
        extended.set(i, option);
        rest = left;
        break;
      }
    }
  }
  for (const [i, { low, high }] of extended) {
    steps.push({ type: 'add', set: sets[i], tiles: [...low, ...high], result: [...low, ...sets[i], ...high] });
  }

  // 3. The other sets and the rest of the rack tiles are arranged afresh.
  const looseSets = sets.map((_, i) => i).filter((i) => !kept.has(i) && !extended.has(i));
  const tablePool = looseSets.flatMap((i) => sets[i].map((tile) => ({ tile, from: i })));
  const final = arrange({ forced: countsOf(tablePool.map((e) => e.tile)), optional: countsOf(rest) });
  if (!final || final.placedCount !== rest.length) throw new Error('The play can’t be arranged');
  const restPool = rest.slice();
  const newSets: { tiles: Tile[]; from: Set<number>; fromRack: Set<Tile> }[] = final.sets.map((set: ArrangedSet) => {
    const from = new Set<number>();
    const fromRack = new Set<Tile>();
    const tiles = set.cells.map((cell) => {
      const kind = cell.joker ? JOKER_INDEX : cell.kind;
      if (cell.optional) {
        const tile = take(restPool, kind);
        fromRack.add(tile);
        return tile;
      }
      // A table tile, from a set this one already draws on if possible.
      const matches = (e: { tile: Tile }) => (kind === JOKER_INDEX ? e.tile.joker : !e.tile.joker && e.tile.kind === kind);
      let at = tablePool.findIndex((e) => matches(e) && from.has(e.from));
      if (at < 0) at = tablePool.findIndex(matches);
      const entry = tablePool.splice(at, 1)[0];
      from.add(entry.from);
      return entry.tile;
    });
    return { tiles, from, fromRack };
  });
  // Sets made only from the rack are new; the others are grouped by the old sets they share.
  const groups: { from: Set<number>; into: typeof newSets }[] = [];
  for (const set of newSets) {
    if (set.from.size === 0) {
      steps.push({ type: 'new', set: set.tiles });
      continue;
    }
    const joined = groups.filter((g) => [...set.from].some((i) => g.from.has(i)));
    const group = { from: new Set([...set.from, ...joined.flatMap((g) => [...g.from])]), into: [...joined.flatMap((g) => g.into), set] };
    for (const g of joined) groups.splice(groups.indexOf(g), 1);
    groups.push(group);
  }
  for (const g of groups) {
    const from = [...g.from].sort((a, b) => a - b);
    steps.push({
      type: 'rearrange',
      from: from.map((i) => sets[i]),
      tiles: g.into.flatMap((s) => s.tiles.filter((t) => s.fromRack.has(t))),
      into: g.into.map((s) => s.tiles),
    });
  }

  // The table afterwards: each set at the place of the old set it came from (new ones at the end).
  const placed: { at: number; set: PlacedSet }[] = [];
  sets.forEach((set, i) => {
    if (kept.has(i)) placed.push({ at: i, set: { tiles: set, fromRack: new Set(isMeld[i] ? set : []), changed: isMeld[i] } });
    const ext = extended.get(i);
    if (ext) {
      const tiles = [...ext.low, ...set, ...ext.high];
      placed.push({ at: i, set: { tiles, fromRack: new Set([...ext.low, ...ext.high, ...(isMeld[i] ? set : [])]), changed: true } });
    }
  });
  for (const s of newSets) {
    const at = s.from.size ? Math.min(...s.from) + 0.5 : sets.length;
    const fromRack = new Set([...s.fromRack, ...s.tiles.filter((t) => [...s.from].some((i) => isMeld[i] && sets[i].includes(t)))]);
    placed.push({ at, set: { tiles: s.tiles, fromRack, changed: true } });
  }
  placed.sort((a, b) => a.at - b.at);
  return { steps, table: placed.map((p) => p.set), played };
}
