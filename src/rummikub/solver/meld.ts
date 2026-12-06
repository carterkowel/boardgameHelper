// The initial meld: new sets made only from your own rack, worth at least 30 points together.
import { type Counts, JOKER_INDEX, KINDS, numberOfKind } from '../core/tiles.ts';
import { type Arrangement, arrange } from './arrange.ts';

export const MELD_POINTS = 30;

const NO_TILES = new Uint8Array(KINDS + 1);
/** Each tile scores its number; a joker the number it stands for. */
const POINTS = Array.from({ length: KINDS }, (_, k) => numberOfKind(k));
const JOKER_POINTS = Array.from({ length: 14 }, (_, n) => n);

export interface Meld {
  /** The sets to put down (every tile in them is from the rack). */
  readonly arrangement: Arrangement;
  readonly points: number;
  readonly tiles: number;
}

/** Points the sets of an arrangement are worth towards a meld. */
export function arrangementPoints(arrangement: Arrangement): number {
  let points = 0;
  for (const set of arrangement.sets) for (const cell of set.cells) points += numberOfKind(cell.kind);
  return points;
}

function meldOf(arrangement: Arrangement | null): Meld | null {
  if (!arrangement || arrangement.placedCount === 0) return null;
  return { arrangement, points: arrangementPoints(arrangement), tiles: arrangement.placedCount };
}

/** The most points the rack's tiles can make in sets on their own (0 if they make no set). */
export function bestMeldPoints(rack: Counts): number {
  return arrange({ forced: NO_TILES, optional: rack, weights: POINTS, jokerByNumber: JOKER_POINTS })?.score ?? 0;
}

/**
 * The meld with the fewest tiles (`fewest`) or the most tiles (`most`) worth at least `minPoints`, with the
 * most points among those, or null if the rack can't meld.
 */
export function findMeld(rack: Counts, aim: 'fewest' | 'most', minPoints = MELD_POINTS): Meld | null {
  // A tile counts 1 (more or fewer is better); a thousandth of a point per number breaks ties by points.
  const sign = aim === 'most' ? 1 : -1;
  const weights = POINTS.map((p) => sign + p / 1000);
  const jokerByNumber = JOKER_POINTS.map((p) => sign + p / 1000);
  return meldOf(arrange({ forced: NO_TILES, optional: rack, weights, jokerByNumber, minPoints }));
}

export interface MeldOptions {
  /** The most points the rack's sets can be worth. */
  readonly bestPoints: number;
  readonly canMeld: boolean;
  /** The meld keeping the most tiles back, and the one putting the most down. */
  readonly fewest: Meld | null;
  readonly most: Meld | null;
}

export function meldOptions(rack: Counts, minPoints = MELD_POINTS): MeldOptions {
  const bestPoints = bestMeldPoints(rack);
  const canMeld = bestPoints >= minPoints;
  return {
    bestPoints,
    canMeld,
    fewest: canMeld ? findMeld(rack, 'fewest', minPoints) : null,
    most: canMeld ? findMeld(rack, 'most', minPoints) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Every set the rack can make, and the smallest melds made from them.

export interface RackSet {
  /** The rack tiles it uses, by kind (index 52: jokers). */
  readonly counts: Counts;
  readonly tiles: number;
  /** The most points these tiles are worth as a set (jokers can stand for different tiles). */
  readonly points: number;
}

const signature = (counts: Counts) => counts.join(',');

/** Every different set of tiles from the rack that makes a valid set, worth the most it can be. */
export function rackSets(rack: Counts): RackSet[] {
  const jokers = rack[JOKER_INDEX];
  const found = new Map<string, RackSet>();
  const add = (counts: Counts, points: number) => {
    const key = signature(counts);
    const old = found.get(key);
    let tiles = 0;
    for (const n of counts) tiles += n;
    if (!old || points > old.points) found.set(key, { counts, tiles, points });
  };
  // Runs: each place is a real tile from the rack or a joker (a joker can stand in for a tile the rack has,
  // leaving that tile for another set).
  for (let color = 0; color < 4; color++) {
    for (let start = 1; start <= 11; start++) {
      for (let length = 3; start + length - 1 <= 13; length++) {
        const kinds = Array.from({ length }, (_, i) => color * 13 + start + i - 1);
        const points = length * start + (length * (length - 1)) / 2;
        const choose = (i: number, counts: Uint8Array, usedJokers: number, reals: number) => {
          if (i === length) {
            if (reals > 0) add(counts.slice(), points);
            return;
          }
          if (rack[kinds[i]] > 0) {
            counts[kinds[i]]++;
            choose(i + 1, counts, usedJokers, reals + 1);
            counts[kinds[i]]--;
          }
          if (usedJokers < jokers) {
            counts[JOKER_INDEX]++;
            choose(i + 1, counts, usedJokers + 1, reals);
            counts[JOKER_INDEX]--;
          }
        };
        choose(0, new Uint8Array(KINDS + 1), 0, 0);
      }
    }
  }
  // Groups: 3 or 4 different colors of a number, jokers standing for the missing colors.
  for (let number = 1; number <= 13; number++) {
    const present = [0, 1, 2, 3].filter((c) => rack[c * 13 + number - 1] > 0);
    for (let mask = 1; mask < 1 << present.length; mask++) {
      const chosen = present.filter((_, i) => mask & (1 << i));
      for (let j = 0; j <= jokers; j++) {
        const size = chosen.length + j;
        if (size < 3 || size > 4) continue;
        const counts = new Uint8Array(KINDS + 1);
        for (const c of chosen) counts[c * 13 + number - 1]++;
        counts[JOKER_INDEX] = j;
        add(counts, number * size);
      }
    }
  }
  return [...found.values()];
}

/**
 * The different melds that can't lose a set and still reach `minPoints`, as tile counts, fewest tiles first.
 * Every other meld is one of these plus more sets. The search stops after `limit` melds or `budget` steps,
 * so with a very big rack the list may not be complete.
 */
export function smallestMelds(rack: Counts, minPoints = MELD_POINTS, limit = 200, budget = 50_000): Counts[] {
  const sets = rackSets(rack).sort((a, b) => b.points - a.points);
  const found = new Map<string, Counts>();
  const used = new Uint8Array(KINDS + 1);
  const chosen: RackSet[] = [];
  // Points the tiles not yet used could add at most (a joker at most 13).
  let left = 0;
  for (let k = 0; k < KINDS; k++) left += rack[k] * numberOfKind(k);
  left += rack[JOKER_INDEX] * 13;
  let steps = 0;
  const search = (from: number, points: number, room: number) => {
    if (found.size >= limit || steps++ > budget) return;
    if (points >= minPoints) {
      // Smallest: dropping any one set falls short.
      if (chosen.every((s) => points - s.points < minPoints)) found.set(signature(used), used.slice());
      return;
    }
    if (points + room < minPoints) return;
    // A set may be used twice if the rack has two of each of its tiles.
    for (let i = from; i < sets.length; i++) {
      const set = sets[i];
      let fits = true;
      for (let k = 0; k <= KINDS && fits; k++) fits = used[k] + set.counts[k] <= rack[k];
      if (!fits) continue;
      let worth = 0;
      for (let k = 0; k < KINDS; k++) worth += set.counts[k] * numberOfKind(k);
      worth += set.counts[JOKER_INDEX] * 13;
      for (let k = 0; k <= KINDS; k++) used[k] += set.counts[k];
      chosen.push(set);
      search(i, points + set.points, room - worth);
      chosen.pop();
      for (let k = 0; k <= KINDS; k++) used[k] -= set.counts[k];
    }
  };
  search(0, 0, left);
  const count = (c: Counts) => c.reduce((sum, n) => sum + n, 0);
  return [...found.values()].sort((a, b) => count(a) - count(b));
}
