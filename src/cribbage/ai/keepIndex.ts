// Index of every 4-card keep by its ranks alone (1,820 rank combinations), used by the pegging tables.
import type { Card } from '../core/cards.ts';

const lookup = new Int16Array(14 ** 4).fill(-1);
/** Ranks (sorted ascending) for each keep index. */
export const KEEP_RANKS: readonly (readonly number[])[] = (() => {
  const all: number[][] = [];
  for (let a = 1; a <= 13; a++)
    for (let b = a; b <= 13; b++)
      for (let c = b; c <= 13; c++)
        for (let d = c; d <= 13; d++) {
          lookup[((a * 14 + b) * 14 + c) * 14 + d] = all.length;
          all.push([a, b, c, d]);
        }
  return all;
})();

export function keepIndexOfRanks(ranks: readonly number[]): number {
  const [a, b, c, d] = [...ranks].sort((x, y) => x - y);
  return lookup[((a * 14 + b) * 14 + c) * 14 + d];
}

export function keepIndex(keep: readonly Card[]): number {
  return keepIndexOfRanks(keep.map((c) => c.rank));
}

/** Index into a 13×13 table of two discarded ranks (symmetric). */
export function pairIndex(a: Card, b: Card): number {
  return (a.rank - 1) * 13 + (b.rank - 1);
}
