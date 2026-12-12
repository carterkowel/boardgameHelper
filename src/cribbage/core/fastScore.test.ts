import { describe, expect, it } from 'vitest';
import { DECK, SUITS, cardOf } from './cards.ts';
import { rankPoints, showPoints } from './fastScore.ts';
import { createRng, sample } from './rng.ts';
import { rankPatternPoints, scoreShow } from './scoring.ts';

/** Published count of 4-card hands + starter at each score (12,994,800 deals in all). */
const PUBLISHED_COUNTS: Record<number, number> = {
  0: 1_009_008, 1: 99_792, 2: 2_813_796, 3: 505_008, 4: 2_855_676, 5: 697_508,
  6: 1_800_268, 7: 751_324, 8: 1_137_236, 9: 361_224, 10: 388_740, 11: 51_680,
  12: 317_340, 13: 19_656, 14: 90_100, 15: 9_168, 16: 58_248, 17: 11_196,
  18: 2_708, 20: 8_068, 21: 2_496, 22: 444, 23: 356, 24: 3_680, 28: 76, 29: 4,
};

describe('fast show scoring', () => {
  it('matches the published distribution over every possible deal', () => {
    const counts: Record<number, number> = {};
    for (let a = 0; a < 52; a++) {
      for (let b = a + 1; b < 52; b++) {
        for (let c = b + 1; c < 52; c++) {
          for (let d = c + 1; d < 52; d++) {
            for (let s = 0; s < 52; s++) {
              if (s === a || s === b || s === c || s === d) continue;
              const total = showPoints(DECK[a], DECK[b], DECK[c], DECK[d], DECK[s], false);
              counts[total] = (counts[total] ?? 0) + 1;
            }
          }
        }
      }
    }
    expect(counts).toEqual(PUBLISHED_COUNTS);
  }, 60_000); // 13 million hands: a few seconds, longer on a slow or busy machine

  it('agrees with the reference scorer on random hands and cribs', () => {
    const rng = createRng(7);
    for (let n = 0; n < 20_000; n++) {
      const [a, b, c, d, s] = sample(DECK, 5, rng);
      const isCrib = n % 3 === 0;
      expect(showPoints(a, b, c, d, s, isCrib)).toBe(scoreShow([a, b, c, d], s, { isCrib }).total);
    }
  });

  it('gives the same rank points for every ordering of the cards', () => {
    const rng = createRng(11);
    for (let n = 0; n < 300; n++) {
      // Allow repeated ranks (up to 4 of a kind).
      const ranks = sample([...Array(52).keys()].map((i) => (i >> 2) + 1), 5, rng);
      const expected = rankPatternPoints(ranks.map((r, i) => cardOf(r, SUITS[i % 4])));
      for (const p of permutations(ranks)) {
        expect(rankPoints(p[0], p[1], p[2], p[3], p[4])).toBe(expected);
      }
    }
  });
});

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}
