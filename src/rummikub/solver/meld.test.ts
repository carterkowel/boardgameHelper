import { describe, expect, it } from 'vitest';
import { countsOf, parseTiles } from '../core/tiles.ts';
import { bestMeldPoints, findMeld, meldOptions, rackSets, smallestMelds } from './meld.ts';

const rack = (text: string) => countsOf(parseTiles(text));
const size = (counts: Uint8Array) => counts.reduce((sum, n) => sum + n, 0);

describe('the initial meld', () => {
  it('adds up the most points the rack’s own sets can make', () => {
    expect(bestMeldPoints(rack('R10 R11 R12'))).toBe(33);
    expect(bestMeldPoints(rack('K1 K2 K3 B9'))).toBe(6);
    expect(bestMeldPoints(rack('K5 R5 B5 O7 O8 O9'))).toBe(39);
    expect(bestMeldPoints(rack('R1 R5 K9'))).toBe(0);
    expect(bestMeldPoints(rack(''))).toBe(0);
  });

  it('counts a joker as the tile it stands for, at its best', () => {
    expect(bestMeldPoints(rack('R10 R11 J'))).toBe(33); // joker as red 12
    expect(bestMeldPoints(rack('R12 R13 J'))).toBe(36); // joker as red 11
    expect(bestMeldPoints(rack('K1 J J'))).toBe(6); // 1-2-3 beats a group of 1s
    expect(bestMeldPoints(rack('K9 K10 J'))).toBe(30);
  });

  it('finds the meld keeping the most tiles back, and the one putting down the most', () => {
    const r = rack('R10 R11 R12 K1 K2 K3 B5 B6 B7 O13');
    const fewest = findMeld(r, 'fewest')!;
    expect(fewest.tiles).toBe(3);
    expect(fewest.points).toBe(33);
    const most = findMeld(r, 'most')!;
    expect(most.tiles).toBe(9);
    expect(most.points).toBe(33 + 6 + 18);
  });

  it('needs two sets when no one set is worth 30', () => {
    const fewest = findMeld(rack('K5 R5 B5 O7 O8 O9 K1'), 'fewest')!;
    expect(fewest.tiles).toBe(6);
    expect(fewest.points).toBe(39);
  });

  it('says so when the rack can’t meld', () => {
    const options = meldOptions(rack('K1 K2 K3 B4 B5 B6 O11'));
    expect(options.bestPoints).toBe(21);
    expect(options.canMeld).toBe(false);
    expect(options.fewest).toBeNull();
    expect(findMeld(rack('K1 K2 K3'), 'most')).toBeNull();
  });

  it('lists the sets a rack can make', () => {
    // Red 4-5-6-7: three runs of 3, two of 4... 4-5-6, 5-6-7, 4-5-6-7. Plus the group of 7s.
    const sets = rackSets(rack('R4 R5 R6 R7 K7 B7'));
    const names = sets.map((s) => s.tiles).sort();
    expect(names).toEqual([3, 3, 3, 4]);
  });

  it('finds the smallest melds, fewest tiles first', () => {
    const r = rack('R10 R11 R12 R13 K10 B10 O10 K2 K3 K4');
    const melds = smallestMelds(r);
    expect(melds.length).toBeGreaterThan(3);
    expect(size(melds[0])).toBe(3);
    for (const m of melds) {
      // Every one really is a meld of 30 or more, and none can do without a set.
      expect(bestMeldPoints(m)).toBeGreaterThanOrEqual(30);
      for (let k = 0; k < m.length; k++) expect(m[k]).toBeLessThanOrEqual(r[k]);
    }
    // 4-5-6 isn't needed alongside red 10-11-12, so no meld has both.
    expect(melds.some((m) => m[0 * 13 + 1] > 0 && m[1 * 13 + 9] > 0)).toBe(false);
  });
});
