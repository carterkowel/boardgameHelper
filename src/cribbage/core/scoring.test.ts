import { describe, expect, it } from 'vitest';
import { fullDeck, parseCard, parseCards } from './cards.ts';
import { type ScoreKind, scoreShow } from './scoring.ts';

function score(hand: string, starter: string, isCrib = false) {
  return scoreShow(parseCards(hand), parseCard(starter), { isCrib });
}

interface KnownHand {
  name: string;
  hand: string;
  starter: string;
  crib?: boolean;
  total: number;
  subtotals: Partial<Record<ScoreKind, number>>;
}

const knownHands: KnownHand[] = [
  { name: 'the perfect 29', hand: '5H 5C 5S JD', starter: '5D', total: 29, subtotals: { fifteen: 16, pair: 12, nobs: 1 } },
  { name: 'four 5s, Jack starter (no nobs for the starter)', hand: '5H 5C 5S 5D', starter: 'JH', total: 28, subtotals: { fifteen: 16, pair: 12 } },
  { name: 'double run of 4', hand: '3H 4S 5D 5C', starter: '6H', total: 14, subtotals: { fifteen: 4, pair: 2, run: 8 } },
  { name: 'double-double run', hand: '4H 4S 5D 6C', starter: '6H', total: 24, subtotals: { fifteen: 8, pair: 4, run: 12 } },
  { name: 'run of 5', hand: 'AH 2S 3D 4C', starter: '5H', total: 7, subtotals: { fifteen: 2, run: 5 } },
  { name: 'face cards are different ranks: a run, not pairs', hand: '10H JH QS KD', starter: '5C', total: 12, subtotals: { fifteen: 8, run: 4 } },
  { name: 'nobs', hand: 'AS 3D 7C JH', starter: '2H', total: 6, subtotals: { fifteen: 2, run: 3, nobs: 1 } },
  { name: 'zero hand ("19")', hand: '2S 4H 6D 8C', starter: 'KS', total: 0, subtotals: {} },
  { name: '4-card flush in a hand', hand: '2H 4H 6H 8H', starter: 'KS', total: 4, subtotals: { flush: 4 } },
  { name: '5-card flush in a hand', hand: '2H 4H 6H 8H', starter: '10H', total: 5, subtotals: { flush: 5 } },
  { name: '4-card flush does not count in the crib', hand: '2H 4H 6H 8H', starter: 'KS', crib: true, total: 0, subtotals: {} },
  { name: '5-card flush counts in the crib', hand: '2H 4H 6H 8H', starter: '10H', crib: true, total: 5, subtotals: { flush: 5 } },
];

describe('scoreShow: known hands', () => {
  it.each(knownHands)('$name = $total', ({ hand, starter, crib, total, subtotals }) => {
    const result = score(hand, starter, crib);
    expect(result.total).toBe(total);
    expect(result.subtotals).toEqual({ fifteen: 0, pair: 0, run: 0, flush: 0, nobs: 0, ...subtotals });
  });

  it('lists each combination separately', () => {
    const result = score('5H 5C 5S JD', '5D');
    expect(result.items.filter((i) => i.kind === 'fifteen')).toHaveLength(8);
    expect(result.items.filter((i) => i.kind === 'pair')).toHaveLength(6);
  });
});

describe('scoreShow: input checks', () => {
  it('rejects the same card twice', () => {
    expect(() => score('5H 5H 6S 7D', '8C')).toThrow(/twice/);
    expect(() => score('5H 6S 7D 8C', '5H')).toThrow(/twice/);
  });

  it('rejects a hand that is not 4 cards', () => {
    expect(() => score('5H 6S 7D', '8C')).toThrow(/4 cards/);
  });
});

describe('scoreShow: random hands', () => {
  // Small deterministic PRNG so failures are reproducible.
  function mulberry32(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('never scores an impossible total, and items always add up', () => {
    const random = mulberry32(121);
    for (let n = 0; n < 5000; n++) {
      const deck = fullDeck();
      const cards = Array.from({ length: 5 }, () => deck.splice(Math.floor(random() * deck.length), 1)[0]);
      const result = scoreShow(cards.slice(0, 4), cards[4], { isCrib: n % 2 === 0 });
      expect(result.total).toBeGreaterThanOrEqual(0);
      expect(result.total).toBeLessThanOrEqual(29);
      expect([19, 25, 26, 27]).not.toContain(result.total);
      expect(result.items.reduce((sum, i) => sum + i.points, 0)).toBe(result.total);
    }
  });
});
