// Valid sets: groups (3 or 4 of a number, all different colors) and runs (3+ in a row, one color).
// Jokers stand in for any tile.
import { type Color, type Tile, kindOf } from './tiles.ts';

export type SetType = 'run' | 'group';

/** A set on the table, in display order. */
export type TableSet = readonly Tile[];

/** How a set's tiles are read: what kind of set it is and what each joker stands for. */
export interface SetShape {
  readonly type: SetType;
  /** The tiles in display order: a run from low to high, with each joker where it stands; a group by color, jokers last. */
  readonly tiles: readonly Tile[];
  /** The kind (color × 13 + number − 1) each tile stands for, in display order. */
  readonly stands: readonly number[];
  /** Points for an initial meld: the numbers the tiles stand for. */
  readonly value: number;
}

/** Read the tiles as a run in the order given (jokers where they sit), if that works. */
function orderedRun(tiles: readonly Tile[]): SetShape | null {
  const n = tiles.length;
  if (n < 3 || n > 13) return null;
  const real = tiles.findIndex((t) => !t.joker);
  if (real < 0) return null;
  const color = tiles[real].color;
  const start = tiles[real].number - real;
  if (start < 1 || start + n - 1 > 13) return null;
  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    if (!t.joker && (t.color !== color || t.number !== start + i)) return null;
  }
  const stands = tiles.map((_, i) => kindOf(color, start + i));
  return { type: 'run', tiles: tiles.slice(), stands, value: (n * (2 * start + n - 1)) / 2 };
}

/** Read the tiles as a run in any order: real tiles sorted, jokers filling gaps, then the high end, then the low end. */
function anyRun(tiles: readonly Tile[]): SetShape | null {
  const n = tiles.length;
  if (n < 3 || n > 13) return null;
  const real = tiles.filter((t) => !t.joker).sort((a, b) => a.number - b.number);
  const jokers = tiles.filter((t) => t.joker);
  if (real.length === 0) return null;
  const color = real[0].color;
  for (let i = 0; i < real.length; i++) {
    if (real[i].color !== color) return null;
    if (i > 0 && real[i].number === real[i - 1].number) return null;
  }
  const lo = real[0].number;
  const hi = real[real.length - 1].number;
  if (hi - lo + 1 > n) return null;
  // Spare jokers go above the highest tile where they fit, and below the lowest otherwise.
  const start = Math.max(1, Math.min(lo, 14 - n));
  const ordered: Tile[] = [];
  let r = 0;
  let j = 0;
  for (let number = start; number < start + n; number++) {
    if (r < real.length && real[r].number === number) ordered.push(real[r++]);
    else ordered.push(jokers[j++]);
  }
  return orderedRun(ordered);
}

function group(tiles: readonly Tile[]): SetShape | null {
  const n = tiles.length;
  if (n < 3 || n > 4) return null;
  const real = tiles.filter((t) => !t.joker).sort((a, b) => a.color - b.color);
  if (real.length === 0) return null;
  const number = real[0].number;
  const colors = new Set<Color>();
  for (const t of real) {
    if (t.number !== number || colors.has(t.color)) return null;
    colors.add(t.color);
  }
  const missing = ([0, 1, 2, 3] as Color[]).filter((c) => !colors.has(c));
  const jokers = tiles.filter((t) => t.joker);
  const stands = [...real.map((t) => t.kind), ...jokers.map((_, i) => kindOf(missing[i], number))];
  return { type: 'group', tiles: [...real, ...jokers], stands, value: number * n };
}

/**
 * How to read some tiles as a valid set, or null if they aren't one. Tiles given in run order are read that
 * way (so a joker means the tile in its place); otherwise a group, otherwise a run in any order.
 */
export function shapeOf(tiles: readonly Tile[]): SetShape | null {
  return orderedRun(tiles) ?? group(tiles) ?? anyRun(tiles);
}

export function isValidSet(tiles: readonly Tile[]): boolean {
  return shapeOf(tiles) !== null;
}

/** Points the sets are worth towards an initial meld. Null if any of them isn't a valid set. */
export function meldValue(sets: readonly TableSet[]): number | null {
  let total = 0;
  for (const set of sets) {
    const shape = shapeOf(set);
    if (!shape) return null;
    total += shape.value;
  }
  return total;
}

/** The set in display order (runs low to high, groups by color). Leaves invalid sets as they are. */
export function displayOrder(set: TableSet): TableSet {
  return shapeOf(set)?.tiles ?? set;
}

/**
 * Every way a valid set's jokers can be read: the kinds they stand for, sorted (the jokers are alike, so it
 * doesn't matter which is which). A joker at the end of a run can stand for the tile at either end, and one in
 * a group of 3 for either missing color. A set with no jokers has one reading, []; an invalid set has none.
 */
export function jokerReadings(set: TableSet): number[][] {
  const n = set.length;
  const real = set.filter((t) => !t.joker);
  const jokers = n - real.length;
  if (jokers === 0) return isValidSet(set) ? [[]] : [];
  if (real.length === 0) return [];
  const out = new Map<string, number[]>();
  const add = (kinds: number[]) => {
    const sorted = kinds.slice().sort((a, b) => a - b);
    out.set(sorted.join(','), sorted);
  };
  const numbers = real.map((t) => t.number);
  const sameColor = real.every((t) => t.color === real[0].color);
  if (n >= 3 && n <= 13 && sameColor && new Set(numbers).size === real.length) {
    const lo = Math.min(...numbers);
    const hi = Math.max(...numbers);
    for (let start = Math.max(1, hi - n + 1); start <= Math.min(lo, 14 - n); start++) {
      const missing: number[] = [];
      for (let number = start; number < start + n; number++) if (!numbers.includes(number)) missing.push(kindOf(real[0].color, number));
      add(missing);
    }
  }
  const colors = new Set(real.map((t) => t.color));
  if (n >= 3 && n <= 4 && real.every((t) => t.number === real[0].number) && colors.size === real.length) {
    const missing = ([0, 1, 2, 3] as Color[]).filter((c) => !colors.has(c)).map((c) => kindOf(c, real[0].number));
    const choose = (from: number, picked: number[]) => {
      if (picked.length === jokers) return add(picked);
      for (let i = from; i < missing.length; i++) choose(i + 1, [...picked, missing[i]]);
    };
    choose(0, []);
  }
  return [...out.values()];
}
