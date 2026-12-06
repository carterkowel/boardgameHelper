// Scores every possible hand (4 cards + starter = 12,994,800 deals) and compares the
// distribution with the published cribbage hand-score table. Slow, so it only runs
// with `npm run test:exhaustive`.
import { expect, it } from 'vitest';
import { combinations } from '../../shared/combinations.ts';
import { fullDeck, sameCard } from './cards.ts';
import { scoreShow } from './scoring.ts';

const PUBLISHED_COUNTS: Record<number, number> = {
  0: 1_009_008, 1: 99_792, 2: 2_813_796, 3: 505_008, 4: 2_855_676, 5: 697_508,
  6: 1_800_268, 7: 751_324, 8: 1_137_236, 9: 361_224, 10: 388_740, 11: 51_680,
  12: 317_340, 13: 19_656, 14: 90_100, 15: 9_168, 16: 58_248, 17: 11_196,
  18: 2_708, 20: 8_068, 21: 2_496, 22: 444, 23: 356, 24: 3_680, 28: 76, 29: 4,
};

it('matches the published distribution of hand scores', () => {
  const deck = fullDeck();
  const counts: Record<number, number> = {};
  for (const hand of combinations(deck, 4)) {
    for (const starter of deck) {
      if (hand.some((c) => sameCard(c, starter))) continue;
      const { total } = scoreShow(hand, starter);
      counts[total] = (counts[total] ?? 0) + 1;
    }
  }
  expect(counts).toEqual(PUBLISHED_COUNTS);
}, 600_000);
