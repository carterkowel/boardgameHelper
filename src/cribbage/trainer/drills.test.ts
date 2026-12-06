import { describe, expect, it } from 'vitest';
import { analyzeDiscards, FULL_MODEL } from '../ai/discard.ts';
import { legalCards } from '../ai/pegSearch.ts';
import { pegPlayReasons, sumPoints } from '../core/pegging.ts';
import { createRng } from '../core/rng.ts';
import { scoreShow } from '../core/scoring.ts';
import {
  emptyTrainerStats, gradeCount, gradeDiscard, gradePeg, gradePegPoints, makeCountChallenge, makeDiscardChallenge,
  makePegChallenge, makePegPointsChallenge, recordAttempt,
} from './drills.ts';

describe('count drill', () => {
  it('deals 4 cards and a starter, all different, with the right score', () => {
    const rng = createRng(11);
    let cribs = 0;
    for (let i = 0; i < 300; i++) {
      const ch = makeCountChallenge(rng);
      expect(ch.cards).toHaveLength(4);
      expect(new Set([...ch.cards, ch.starter]).size).toBe(5);
      expect(ch.score.total).toBe(scoreShow(ch.cards, ch.starter, { isCrib: ch.isCrib }).total);
      expect(gradeCount(ch, ch.score.total)).toBe('best');
      expect(gradeCount(ch, ch.score.total + 1)).toBe('miss');
      if (ch.isCrib) cribs++;
    }
    expect(cribs).toBeGreaterThan(40);
    expect(cribs).toBeLessThan(150);
  });
});

describe('discard drill', () => {
  it('grades the best throw as best and a bad throw as a miss', () => {
    const rng = createRng(5);
    for (let i = 0; i < 100; i++) {
      const ch = makeDiscardChallenge(rng);
      expect(ch.hand).toHaveLength(6);
      expect(ch.options).toHaveLength(15);
      const best = gradeDiscard(ch, ch.options[0].discard);
      expect(best.grade).toBe('best');
      expect(best.loss).toBe(0);
      expect(best.rank).toBe(1);
      const worst = ch.options[14];
      const g = gradeDiscard(ch, [...worst.discard].reverse());
      expect(g.option).toBe(worst);
      expect(g.loss).toBeCloseTo(ch.options[0].net - worst.net, 9);
      if (g.loss > 0.5) expect(g.grade).toBe('miss');
    }
  });

  it('matches the discard advisor', () => {
    const ch = makeDiscardChallenge(createRng(99));
    expect(ch.options[0].net).toBeCloseTo(analyzeDiscards(ch.hand, ch.isDealer, FULL_MODEL)[0].net, 9);
  });

  it('rejects a throw that is not two of the six cards', () => {
    const ch = makeDiscardChallenge(createRng(3));
    expect(() => gradeDiscard(ch, [ch.hand[0]])).toThrow();
  });
});

describe('pegging drill', () => {
  it('finds positions with a real choice, and grades the best card as best', () => {
    const rng = createRng(21);
    for (let i = 0; i < 8; i++) {
      const ch = makePegChallenge(rng, 120);
      const legalRanks = new Set(legalCards(ch.view).map((c) => c.rank));
      expect(legalRanks.size).toBeGreaterThanOrEqual(2);
      expect(ch.analysis.choices.length).toBe(legalRanks.size);
      expect(ch.analysis.mode).toBe('points');
      expect(gradePeg(ch, ch.analysis.choices[0].card).grade).toBe('best');
      const worst = ch.analysis.choices[ch.analysis.choices.length - 1];
      const g = gradePeg(ch, worst.card);
      expect(g.loss).toBeGreaterThan(0.29);
      expect(g.grade).not.toBe('best');
      // The position is consistent: the count is under 31 and matches the cards since the last reset.
      expect(ch.view.count).toBe(ch.view.sequence.reduce((s, c) => s + c.value, 0));
      expect(ch.view.count).toBeLessThan(31);
    }
  });
});

describe('pegging points drill', () => {
  it('builds legal counts and scores them with the pegging rules', () => {
    const rng = createRng(8);
    let scoring = 0;
    for (let i = 0; i < 500; i++) {
      const ch = makePegPointsChallenge(rng);
      const before = ch.sequence.reduce((s, c) => s + c.value, 0);
      expect(before).toBeLessThan(31);
      expect(ch.count).toBe(before + ch.card.value);
      expect(ch.count).toBeLessThanOrEqual(31);
      expect(new Set([...ch.sequence, ch.card]).size).toBe(ch.sequence.length + 1);
      expect(ch.answer).toBe(sumPoints(pegPlayReasons(ch.sequence, ch.card)));
      expect(gradePegPoints(ch, ch.answer)).toBe('best');
      if (ch.answer > 0) scoring++;
    }
    expect(scoring).toBeGreaterThan(300); // about 70% score something
  });
});

describe('trainer record', () => {
  it('counts streaks: best adds, close holds, a miss resets', () => {
    let s = emptyTrainerStats();
    s = recordAttempt(s, 'discard', 'best');
    s = recordAttempt(s, 'discard', 'best');
    s = recordAttempt(s, 'discard', 'close', 0.3);
    expect(s.discard.streak).toBe(2);
    s = recordAttempt(s, 'discard', 'best');
    expect(s.discard.streak).toBe(3);
    s = recordAttempt(s, 'discard', 'miss', 1.2);
    expect(s.discard).toEqual({ attempts: 5, best: 3, close: 1, streak: 0, bestStreak: 3, lossTotal: 1.5 });
    expect(s.count.attempts).toBe(0);
  });
});
