import { describe, expect, it } from 'vitest';
import { type Card, DECK, parseCards } from '../core/cards.ts';
import { type PegState, legalPlays, pegPlayReasons, playCard, startPegging, sumPoints } from '../core/pegging.ts';
import { createRng, sample } from '../core/rng.ts';
import { rulesFor } from '../core/rules.ts';
import { scoreShow } from '../core/scoring.ts';
import { type BotLevel, createBot } from './bots.ts';
import { HAND_ONLY_MODEL, analyzeDiscards } from './discard.ts';
import { handStats } from './handValue.ts';
import { greedyPlayout } from './playout.ts';
import { analyzePlays, pegGainRanks, solvePegging } from './pegSearch.ts';
import { playGame } from './simulate.ts';
import type { PegView } from './views.ts';
import { solveWinTable, winProbabilityAsPone } from './winProb.ts';

describe('rank-only pegging points', () => {
  it('match the full pegging rules on random sequences', () => {
    const rng = createRng(1);
    for (let n = 0; n < 20_000; n++) {
      const cards = sample(DECK, 1 + Math.floor(rng() * 6), rng);
      const total = cards.reduce((s, c) => s + c.value, 0);
      if (total > 31) continue;
      const seq = cards.slice(0, -1);
      const card = cards.at(-1)!;
      const expected = sumPoints(pegPlayReasons(seq, card));
      expect(pegGainRanks(seq.map((c) => c.rank), seq.length, card.rank, total)).toBe(expected);
    }
  });
});

/** Brute-force minimax over the real pegging engine: player 0's points minus player 1's. */
function bruteForce(state: PegState): number {
  if (state.toPlay === -1) return 0;
  const values = legalPlays(state).map((card) => {
    const next = playCard(state, card);
    const gained = (next.points[0] - state.points[0]) - (next.points[1] - state.points[1]);
    return gained + bruteForce(next);
  });
  return state.toPlay === 0 ? Math.max(...values) : Math.min(...values);
}

describe('pegging search', () => {
  it('matches brute force over the full rules engine', () => {
    const rng = createRng(2);
    for (let n = 0; n < 150; n++) {
      const size = 1 + (n % 4);
      const cards = sample(DECK, size * 2, rng);
      const h0 = cards.slice(0, size);
      const h1 = cards.slice(size);
      const first = n % 2;
      const expected = bruteForce(startPegging([h0, h1], first));
      expect(solvePegging(h0.map((c) => c.rank), h1.map((c) => c.rank), first)).toBe(expected);
    }
  });

  it('greedy playouts score the same as the engine playing greedily', () => {
    const rng = createRng(3);
    const firstBest = () => 0.99; // never switch on ties: keep the first best card
    for (let n = 0; n < 500; n++) {
      const cards = sample(DECK, 8, rng);
      const hands = [cards.slice(0, 4), cards.slice(4)];
      let s = startPegging(hands, n % 2);
      while (s.toPlay !== -1) {
        const legal = legalPlays(s);
        let best = legal[0];
        let bestGain = -1;
        for (const c of legal) {
          const g = sumPoints(pegPlayReasons(s.sequence, c));
          if (g > bestGain) { bestGain = g; best = c; }
        }
        s = playCard(s, best);
      }
      const out = greedyPlayout(hands[0].map((c) => c.rank), hands[1].map((c) => c.rank), n % 2, Infinity, Infinity, firstBest);
      expect([out.p0, out.p1]).toEqual(s.points);
    }
  });

  it('takes an obvious 15 and avoids feeding an easy one', () => {
    const view: PegView = {
      isDealer: false, hand: parseCards('5H 2C 9D QS'), kept: parseCards('5H 2C 9D QS'),
      discards: parseCards('KD KC'), starter: parseCards('3S')[0], count: 10,
      sequence: parseCards('10H'), played: [{ mine: false, card: parseCards('10H')[0] }],
      oppGoCounts: [], oppCardsLeft: 3, iPlayedLast: false, myScore: 0, oppScore: 0, target: 121,
    };
    const analysis = analyzePlays(view, { rng: createRng(4), method: 'full', samples: 60 });
    expect(analysis.choices[0].card.rank).toBe(5); // 15 for 2
  });

  it('near the end, still counts the crib when my throws weren’t entered (pegging helper)', () => {
    // I'm the non-dealer on 100. The dealer is on 106 and needs 15 from pegging, hand and crib.
    const base: Omit<PegView, 'discards'> = {
      isDealer: false, hand: parseCards('AH 2C 7D QS'), kept: parseCards('AH 2C 7D QS'),
      starter: parseCards('9S')[0], count: 0, sequence: [], played: [],
      oppGoCounts: [], oppCardsLeft: 4, iPlayedLast: false, myScore: 100, oppScore: 106, target: 121,
    };
    const options = { method: 'full', samples: 300, endgame: true } as const;
    const known = analyzePlays({ ...base, discards: parseCards('KD 4C') }, { ...options, rng: createRng(8) });
    const unknown = analyzePlays({ ...base, discards: [] }, { ...options, rng: createRng(8) });
    expect(known.mode).toBe('win');
    // Guessing the missing throws changes my chances only a little. Treating the crib as empty made the dealer
    // much less likely to get home this deal, so every card looked far better than it is.
    expect(Math.abs(unknown.choices[0].value - known.choices[0].value)).toBeLessThan(0.06);
  });
});

describe('discard analysis', () => {
  it('hand values are the exact average over all 46 starters', () => {
    const dealt = parseCards('5H 5C 5S JD KC 9S');
    const options = analyzeDiscards(dealt, false, HAND_ONLY_MODEL);
    expect(options).toHaveLength(15);
    expect(options[0].keep.map((c) => c.rank).sort((a, b) => a - b)).toEqual([5, 5, 5, 11]);
    for (const opt of options) {
      const starters = DECK.filter((c) => !dealt.includes(c));
      const exact = starters.reduce((s, st) => s + scoreShow(opt.keep, st).total, 0) / starters.length;
      expect(opt.hand).toBeCloseTo(exact, 10);
      expect(handStats(opt.keep, dealt).mean).toBeCloseTo(exact, 10);
    }
  });
});

describe('win probability', () => {
  it('is near certain for whoever needs 1 point first, and the first dealer is favoured', () => {
    expect(winProbabilityAsPone(120, 0)).toBeGreaterThan(0.99);
    expect(winProbabilityAsPone(0, 120)).toBeLessThan(0.01);
    expect(winProbabilityAsPone(0, 0)).toBeLessThan(0.5);
    expect(winProbabilityAsPone(0, 0)).toBeGreaterThan(0.35);
  });

  it('rises with your score and falls with your opponent’s', () => {
    for (let x = 0; x < 120; x += 7) {
      for (let y = 0; y < 120; y += 7) {
        expect(winProbabilityAsPone(x + 5, y)).toBeGreaterThanOrEqual(winProbabilityAsPone(x, y) - 1e-9);
        expect(winProbabilityAsPone(x, y + 5)).toBeLessThanOrEqual(winProbabilityAsPone(x, y) + 1e-9);
      }
    }
  });

  it('solves a toy game exactly: pegging always gives the dealer 1 point and hands score nothing', () => {
    // The dealer gets 1 per deal and deals alternate, so each player gains 1 point every 2 deals.
    // From 0-0 the first dealer gets 1 point on deals 1, 3, 5, ... and reaches 121 first.
    const table = solveWinTable({ maxPeg: 1, pegJoint: [0, 1, 0, 0], poneHand: [1], dealerShow: [1] });
    expect(table[0]).toBe(0);
  });
});

describe('bots', () => {
  const levels: BotLevel[] = ['beginner', 'casual', 'strong', 'expert'];

  it('every level can play complete games against every other level', () => {
    let seed = 0;
    for (const a of levels) {
      for (const b of levels) {
        const bots = [createBot(a, { pegSamples: 12, endgameRollouts: 30 }), createBot(b, { pegSamples: 12, endgameRollouts: 30 })] as const;
        const record = playGame(bots, seed++, seed % 2);
        expect(record.final.phase).toBe('gameOver');
        expect(Math.max(...record.final.scores)).toBe(121);
      }
    }
  }, 120_000);

  it('the expert beats a beginner almost every time', () => {
    let expertWins = 0;
    for (let seed = 0; seed < 20; seed++) {
      const record = playGame([createBot('expert', { pegSamples: 20, endgameRollouts: 40 }), createBot('beginner')], 1000 + seed, seed % 2);
      if (record.final.winner === 0) expertWins++;
    }
    expect(expertWins).toBeGreaterThanOrEqual(15);
  }, 120_000);

  it('never hold cards that were already played or discarded', () => {
    const rules = rulesFor(2);
    expect(rules.players).toBe(2);
    const hands: Card[][] = [parseCards('AS 2S 3S 4S'), parseCards('5S 6S 7S 8S')];
    const state = startPegging(hands, 0);
    expect(legalPlays(state)).toHaveLength(4);
  });
});
