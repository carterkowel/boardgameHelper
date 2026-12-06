import { describe, expect, it } from 'vitest';
import { createRng, randomInt } from '../../cribbage/core/rng.ts';
import { type Counts, JOKER_INDEX, KINDS, colorOfKind, countsOf, numberOfKind, parseTiles } from '../core/tiles.ts';
import { type Arrangement, type ArrangeInput, arrange, canArrange } from './arrange.ts';

const counts = (text: string) => countsOf(parseTiles(text));
const none = () => new Uint8Array(KINDS + 1);

/**
 * Whether the tiles can be split exactly into valid sets, by trying every set that could hold the lowest tile
 * (slow, for small cases). Shares nothing with the solver.
 */
function canPartition(tiles: Counts): boolean {
  const memo = new Map<string, boolean>();
  const solve = (c: Counts): boolean => {
    let kind = -1;
    for (let k = 0; k < KINDS; k++) {
      if (c[k] > 0) {
        kind = k;
        break;
      }
    }
    if (kind < 0) return c[JOKER_INDEX] === 0;
    const key = c.join(',');
    const known = memo.get(key);
    if (known !== undefined) return known;
    const color = colorOfKind(kind);
    const number = numberOfKind(kind);
    const rest = c.slice();
    rest[kind]--;
    // Runs: nothing of this color below `kind` is left, so anything below it in the run is a joker.
    // Above it, each place takes the real tile or a joker; every choice is tried.
    const extend = (top: number, length: number): boolean => {
      if (length >= 3 && solve(rest)) return true;
      if (top === 13) return false;
      const k = color * 13 + top; // the tile numbered top + 1
      for (const index of [k, JOKER_INDEX]) {
        if (rest[index] === 0) continue;
        rest[index]--;
        const ok = extend(top + 1, length + 1);
        rest[index]++;
        if (ok) return true;
      }
      return false;
    };
    let found = false;
    for (let below = 0; below <= c[JOKER_INDEX] && number - below >= 1 && !found; below++) {
      rest[JOKER_INDEX] -= below;
      found = extend(number, below + 1);
      rest[JOKER_INDEX] += below;
    }
    // Groups: this tile, any of the other colors of its number, and jokers.
    const others = [0, 1, 2, 3].filter((x) => x !== color && c[x * 13 + number - 1] > 0);
    for (let mask = 0; mask < 1 << others.length && !found; mask++) {
      const chosen = others.filter((_, i) => mask & (1 << i));
      for (let j = 0; j <= c[JOKER_INDEX] && !found; j++) {
        const size = 1 + chosen.length + j;
        if (size < 3 || size > 4) continue;
        const take = rest.slice();
        for (const x of chosen) take[x * 13 + number - 1]--;
        take[JOKER_INDEX] -= j;
        found = solve(take);
      }
    }
    memo.set(key, found);
    return found;
  };
  return solve(tiles);
}

/** The most optional tiles that can be placed along with all the forced ones (slow, for small cases). */
function bruteForceMax(forced: Counts, optional: Counts): number | null {
  const kinds: number[] = [];
  for (let k = 0; k <= KINDS; k++) for (let i = 0; i < optional[k]; i++) kinds.push(k);
  let best: number | null = null;
  for (let mask = 0; mask < 1 << kinds.length; mask++) {
    const size = kinds.filter((_, i) => mask & (1 << i)).length;
    if (best !== null && size <= best) continue;
    const all = forced.slice();
    kinds.forEach((k, i) => { if (mask & (1 << i)) all[k]++; });
    if (canPartition(all)) best = size;
  }
  return best;
}

/** Check an arrangement really is valid sets covering exactly the forced tiles plus what it says it placed. */
function checkArrangement(input: ArrangeInput, result: Arrangement): void {
  const used = new Uint8Array(KINDS + 1);
  const fromRack = new Uint8Array(KINDS + 1);
  for (const set of result.sets) {
    const cells = set.cells;
    expect(cells.length).toBeGreaterThanOrEqual(3);
    if (set.type === 'run') {
      expect(cells.length).toBeLessThanOrEqual(13);
      for (let i = 1; i < cells.length; i++) {
        expect(colorOfKind(cells[i].kind)).toBe(colorOfKind(cells[0].kind));
        expect(numberOfKind(cells[i].kind)).toBe(numberOfKind(cells[0].kind) + i);
      }
    } else {
      expect(cells.length).toBeLessThanOrEqual(4);
      expect(new Set(cells.map((c) => colorOfKind(c.kind))).size).toBe(cells.length);
      expect(new Set(cells.map((c) => numberOfKind(c.kind))).size).toBe(1);
    }
    for (const cell of cells) {
      const index = cell.joker ? JOKER_INDEX : cell.kind;
      used[index]++;
      if (cell.optional) fromRack[index]++;
    }
  }
  for (let k = 0; k <= KINDS; k++) {
    expect(used[k] - fromRack[k]).toBe(input.forced[k]);
    expect(fromRack[k]).toBe(result.placed[k]);
    expect(fromRack[k]).toBeLessThanOrEqual(input.optional[k]);
  }
}

describe('arranging tiles', () => {
  it('splits a run to fit a tile in the middle', () => {
    const input = { forced: counts('R3 R4 R5 R6 R7'), optional: counts('R5') };
    const result = arrange(input)!;
    expect(result.placedCount).toBe(1);
    checkArrangement(input, result);
    expect(result.sets.map((s) => s.cells.length).sort()).toEqual([3, 3]);
  });

  it('adds the fourth color to a group and extends runs', () => {
    const input = { forced: counts('K7 R7 B7 B1 B2 B3'), optional: counts('O7 B4 R12') };
    const result = arrange(input)!;
    expect(result.placedCount).toBe(2);
    checkArrangement(input, result);
  });

  it('frees a joker that isn’t needed and uses it with rack tiles', () => {
    const input = { forced: counts('K3 K4 K5 J'), optional: counts('R9 B9') };
    const result = arrange(input)!;
    expect(result.placedCount).toBe(2);
    checkArrangement(input, result);
  });

  it('says a table that isn’t valid can’t be arranged', () => {
    expect(arrange({ forced: counts('R3 R4'), optional: counts('K9') })).toBeNull();
    expect(canArrange(counts('R2 R3 R4 K4 B4'))).toBe(false); // the red 4 can't be in the run and the group
    expect(canArrange(counts('R2 R3 R4 R4 K4 B4'))).toBe(true);
    expect(canArrange(counts('R1 R2 R3 R4 K4 B4'))).toBe(true); // red 1-2-3 and a group of 4s
  });

  it('places nothing when nothing fits', () => {
    const input = { forced: counts('R3 R4 R5'), optional: counts('K9 B11') };
    expect(arrange(input)!.placedCount).toBe(0);
  });

  it('builds new sets from the rack, with jokers', () => {
    const input = { forced: none(), optional: counts('R10 R11 J K1 B5') };
    const result = arrange(input)!;
    expect(result.placedCount).toBe(3);
    checkArrangement(input, result);
  });

  it('handles three runs of one color overlapping (two copies and a joker)', () => {
    const input = { forced: counts('R3 R4 R5 R5 R6 R7 R4 J R6'), optional: none() };
    expect(arrange(input)).not.toBeNull();
  });

  it('scores jokers by the number they stand for when asked (meld points)', () => {
    const points = Array.from({ length: KINDS }, (_, k) => numberOfKind(k));
    const byNumber = Array.from({ length: 14 }, (_, n) => n);
    const input = { forced: none(), optional: counts('R11 R12 J'), weights: points, jokerByNumber: byNumber };
    // The joker is worth more as red 13 than as red 10: 11 + 12 + 13.
    expect(arrange(input)!.score).toBe(36);
    // Two jokers and a 1: as a run 1-2-3 that's 6, as a group of 1s only 3.
    expect(arrange({ ...input, optional: counts('K1 J J') })!.score).toBe(6);
  });

  it('can be told to avoid placing jokers', () => {
    const input = { forced: counts('R5 R6 R7'), optional: counts('J K2'), jokerWeight: -1.5 };
    const result = arrange(input)!;
    expect(result.placedCount).toBe(0);
    // Unless they're already on the table, where they have to stay.
    const table = arrange({ forced: counts('R5 R6 J'), optional: none(), jokerWeight: -1.5 })!;
    expect(table.score).toBe(0);
  });

  it('agrees with brute force on every one-color hand of 1 to 7 with up to two jokers', () => {
    let feasible = 0;
    for (let code = 0; code < 3 ** 7 * 3; code++) {
      const c = none();
      let rest = code;
      for (let n = 1; n <= 7; n++) {
        c[n - 1] = rest % 3; // black n (kinds 0–12 are black)
        rest = Math.floor(rest / 3);
      }
      c[JOKER_INDEX] = rest;
      const expected = canPartition(c);
      expect(canArrange(c), `hand ${code}`).toBe(expected);
      if (expected) feasible++;
    }
    expect(feasible).toBeGreaterThan(100);
  }, 60_000);

  it('agrees with brute force on thousands of small random cases', () => {
    const rng = createRng(1234);
    let checked = 0;
    for (let trial = 0; trial < 2500; trial++) {
      // Few colors and numbers, so tiles interact a lot.
      const colors = 1 + randomInt(3, rng);
      const top = 4 + randomInt(5, rng);
      const forced = none();
      const optional = none();
      const total = new Uint8Array(KINDS + 1);
      const add = (target: Counts, n: number) => {
        for (let i = 0; i < n; i++) {
          if (rng() < 0.08 && total[JOKER_INDEX] < 2) { target[JOKER_INDEX]++; total[JOKER_INDEX]++; continue; }
          const k = randomInt(colors, rng) * 13 + randomInt(top, rng);
          if (total[k] < 2) { target[k]++; total[k]++; }
        }
      };
      add(forced, randomInt(9, rng));
      add(optional, randomInt(7, rng));
      const expected = bruteForceMax(forced, optional);
      const input = { forced, optional };
      const result = arrange(input);
      if (expected === null) {
        expect(result, `trial ${trial}`).toBeNull();
      } else {
        expect(result, `trial ${trial}`).not.toBeNull();
        expect(result!.placedCount, `trial ${trial}`).toBe(expected);
        checkArrangement(input, result!);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
  }, 60_000);

  it('agrees with brute force when the table is made of real sets', () => {
    const rng = createRng(99);
    for (let trial = 0; trial < 1500; trial++) {
      const { forced, optional } = randomDeal(rng, { colors: 2 + randomInt(3, rng), top: 5 + randomInt(5, rng), sets: 1 + randomInt(4, rng), rack: randomInt(7, rng), jokerChance: 0.1 });
      const expected = bruteForceMax(forced, optional);
      const input = { forced, optional };
      const result = arrange(input);
      expect(expected, `trial ${trial}`).not.toBeNull();
      expect(result?.placedCount, `trial ${trial}`).toBe(expected);
      checkArrangement(input, result!);
    }
  }, 60_000);

  it('agrees with brute force when there are jokers on the table and the rack', () => {
    const rng = createRng(2024);
    let withJokers = 0;
    for (let trial = 0; trial < 1500; trial++) {
      const { forced, optional } = randomDeal(rng, { colors: 1 + randomInt(4, rng), top: 4 + randomInt(6, rng), sets: 1 + randomInt(3, rng), rack: randomInt(6, rng), jokerChance: 0.35 });
      if (forced[JOKER_INDEX] + optional[JOKER_INDEX] > 0) withJokers++;
      const expected = bruteForceMax(forced, optional);
      const input = { forced, optional };
      const result = arrange(input);
      expect(result?.placedCount, `trial ${trial}`).toBe(expected);
      checkArrangement(input, result!);
    }
    expect(withJokers).toBeGreaterThan(1000);
  }, 60_000);

  it('drops only states that can’t win: the same answers as keeping them all', () => {
    const rng = createRng(31);
    for (let trial = 0; trial < 300; trial++) {
      const { forced, optional } = randomDeal(rng, { colors: 4, top: 9, sets: 2 + randomInt(5, rng), rack: randomInt(10, rng), jokerChance: 0.15 });
      for (const jokerWeight of [1, -1.5]) {
        const input = { forced, optional, jokerWeight };
        const pruned = arrange(input);
        const full = arrange({ ...input, noPruning: true });
        expect(pruned?.score, `trial ${trial}`).toBe(full?.score);
        expect(pruned?.placedCount, `trial ${trial}`).toBe(full?.placedCount);
        if (pruned) checkArrangement(input, pruned);
      }
    }
  }, 60_000);

  it('finds room for jokers a full table has no spare place for', () => {
    // Black 1 to 13 twice and both jokers: the jokers have to sit inside runs, e.g. 1-2-J and 3-…-13.
    const run = 'K1 K2 K3 K4 K5 K6 K7 K8 K9 K10 K11 K12 K13';
    for (const text of [`${run} J`, `${run} ${run} J`, `${run} ${run} J J`]) {
      const input = { forced: counts(text), optional: none() };
      const result = arrange(input);
      expect(result, text).not.toBeNull();
      checkArrangement(input, result!);
    }
  }, 60_000);
});

interface DealShape {
  /** Colors used (1–4) and the highest number used. */
  readonly colors: number;
  readonly top: number;
  /** Sets to try to put on the table, and tiles on the rack. */
  readonly sets: number;
  readonly rack: number;
  /** Chance that each tile is a joker instead (while there are jokers left). */
  readonly jokerChance: number;
}

/** A random valid table (built from runs and groups) and a random rack, in a small corner of the tiles. */
function randomDeal(rng: () => number, shape: DealShape): { forced: Counts; optional: Counts } {
  const { colors, top } = shape;
  const forced = none();
  const optional = none();
  const total = none();
  const take = (target: Counts, k: number) => {
    if (rng() < shape.jokerChance && total[JOKER_INDEX] < 2) k = JOKER_INDEX;
    else if (total[k] >= 2) return;
    target[k]++;
    total[k]++;
  };
  for (let s = shape.sets; s > 0; s--) {
    if (rng() < 0.6 || colors < 3) {
      const color = randomInt(colors, rng);
      const length = Math.min(top, 3 + randomInt(3, rng));
      const start = 1 + randomInt(top - length + 1, rng);
      const kinds = Array.from({ length }, (_, i) => color * 13 + start + i - 1);
      if (kinds.every((k) => total[k] < 2)) kinds.forEach((k) => take(forced, k));
    } else {
      const number = 1 + randomInt(top, rng);
      const kinds = [0, 1, 2, 3].slice(0, colors).map((c) => c * 13 + number - 1);
      if (kinds.every((k) => total[k] < 2)) kinds.slice(0, 3 + randomInt(colors - 2, rng)).forEach((k) => take(forced, k));
    }
  }
  for (let i = shape.rack; i > 0; i--) take(optional, randomInt(colors, rng) * 13 + randomInt(top, rng));
  return { forced, optional };
}
