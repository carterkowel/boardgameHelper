import { describe, expect, it } from 'vitest';
import { type Card, JACK } from './cards.ts';
import { type GameState, countNext, discard, gameResult, newGame, nextDeal, pegCard, showOrder } from './game.ts';
import { legalPlays } from './pegging.ts';
import { type Rng, createRng, pickOne, sample } from './rng.ts';
import { rulesFor } from './rules.ts';

const two = rulesFor(2);

/** Play one random legal step. */
function randomStep(state: GameState, rng: Rng): GameState {
  switch (state.phase) {
    case 'discard': {
      const player = state.discarded.findIndex((d) => d === null);
      return discard(state, player, sample(state.hands[player], state.rules.discardsEach, rng));
    }
    case 'pegging':
      return pegCard(state, pickOne(legalPlays(state.peg!), rng));
    case 'show':
      return countNext(state);
    case 'dealOver':
      return nextDeal(state);
    case 'gameOver':
      return state;
  }
}

describe('a new game', () => {
  it('deals 6 cards each in 2-player and leaves 40 in the deck', () => {
    const g = newGame({ rules: two, firstDealer: 0, seed: 1 });
    expect(g.phase).toBe('discard');
    expect(g.hands.map((h) => h.length)).toEqual([6, 6]);
    expect(g.deck).toHaveLength(40);
    expect(new Set([...g.hands.flat(), ...g.deck]).size).toBe(52);
  });

  it('deals the same cards for the same seed', () => {
    const a = newGame({ rules: two, firstDealer: 0, seed: 42 });
    const b = newGame({ rules: two, firstDealer: 0, seed: 42 });
    expect(a.hands).toEqual(b.hands);
  });

  it('3-player: 5 cards each, 1 card from the deck into the crib, 1 discard each', () => {
    let g = newGame({ rules: rulesFor(3), firstDealer: 2, seed: 5 });
    expect(g.hands.map((h) => h.length)).toEqual([5, 5, 5]);
    expect(g.crib).toHaveLength(1);
    for (let p = 0; p < 3; p++) g = discard(g, p, [g.hands[p][0]]);
    expect(g.crib).toHaveLength(4);
    expect(g.hands.map((h) => h.length)).toEqual([4, 4, 4]);
    expect(g.phase === 'pegging' || g.phase === 'gameOver').toBe(true);
    expect(g.peg?.toPlay).toBe(0); // left of the dealer (player 2)
  });
});

describe('discarding and the cut', () => {
  it('cuts the starter once both players discard, and the non-dealer plays first', () => {
    let g = newGame({ rules: two, firstDealer: 0, seed: 9 });
    g = discard(g, 1, g.hands[1].slice(0, 2));
    expect(g.starter).toBeNull();
    g = discard(g, 0, g.hands[0].slice(0, 2));
    expect(g.starter).not.toBeNull();
    expect(g.crib).toHaveLength(4);
    expect(g.peg?.toPlay).toBe(1);
  });

  it('rejects discarding the wrong number of cards or cards not held', () => {
    const g = newGame({ rules: two, firstDealer: 0, seed: 9 });
    expect(() => discard(g, 0, g.hands[0].slice(0, 1))).toThrow(/2 card/);
    expect(() => discard(g, 0, g.hands[1].slice(0, 2))).toThrow(/not in/);
  });

  it('gives the dealer 2 for his heels when the starter is a Jack', () => {
    for (let seed = 0; seed < 400; seed++) {
      let g = newGame({ rules: two, firstDealer: 0, seed });
      g = discard(g, 0, g.hands[0].slice(0, 2));
      g = discard(g, 1, g.hands[1].slice(0, 2));
      if (g.starter?.rank === JACK) {
        expect(g.scores).toEqual([2, 0]);
        expect(g.log[0]).toMatchObject({ source: 'heels', points: 2, player: 0 });
        return;
      }
    }
    throw new Error('No Jack was cut in 400 deals');
  });
});

describe('the show', () => {
  it('counts the non-dealer, then the dealer, then the crib', () => {
    expect(showOrder({ rules: two, dealer: 0 })).toEqual([
      { player: 1, kind: 'hand' }, { player: 0, kind: 'hand' }, { player: 0, kind: 'crib' },
    ]);
  });

  it('muggins gives missed points to the opponent', () => {
    const rng = createRng(1);
    for (let seed = 0; seed < 200; seed++) {
      let g = newGame({ rules: two, firstDealer: 0, seed });
      while (g.phase !== 'show' && g.phase !== 'gameOver') g = randomStep(g, rng);
      if (g.phase !== 'show') continue;
      const before = g.scores;
      const counted = countNext(g); // non-dealer's hand, counted correctly
      const handPoints = counted.scores[1] - before[1];
      if (handPoints < 2) continue;
      const mugged = countNext(g, { claimed: handPoints - 2, muggins: true });
      expect(mugged.scores[1] - before[1]).toBe(handPoints - 2);
      expect(mugged.scores[0] - before[0]).toBe(2);
      const noMuggins = countNext(g, { claimed: handPoints - 2, muggins: false });
      expect(noMuggins.scores).toEqual(counted.scores);
      return;
    }
    throw new Error('No suitable hand found');
  });
});

describe('whole games with random moves', () => {
  it('always finish with one side on 121, and the log adds up', () => {
    for (let seed = 0; seed < 150; seed++) {
      const rng = createRng(seed);
      let g = newGame({ rules: two, firstDealer: seed % 2, seed });
      let steps = 0;
      while (g.phase !== 'gameOver') {
        g = randomStep(g, rng);
        if (++steps > 10_000) throw new Error('Game did not finish');
      }
      expect(g.winner).not.toBeNull();
      expect(g.scores[g.winner!]).toBe(121);
      const loser = 1 - g.winner!;
      expect(g.scores[loser]).toBeLessThan(121);
      const fromLog = [0, 0];
      for (const line of g.log) fromLog[line.side] += line.points;
      expect(fromLog[loser]).toBe(g.scores[loser]);
      expect(fromLog[g.winner!]).toBeGreaterThanOrEqual(121);
      expect(gameResult(g)?.winner).toBe(g.winner);
    }
  });

  it('stops the moment someone reaches 121 during pegging', () => {
    const rng = createRng(99);
    for (let seed = 0; seed < 100; seed++) {
      let g = newGame({ rules: two, firstDealer: 0, seed });
      g = { ...g, scores: [120, 0], backPegs: [119, 0] };
      while (g.phase === 'discard') g = randomStep(g, rng);
      if (g.phase === 'gameOver') continue; // his heels won it
      while (g.phase === 'pegging') g = randomStep(g, rng);
      if (g.phase === 'gameOver' && g.winner === 0) {
        expect(g.scores[0]).toBe(121);
        expect(g.peg && g.peg.toPlay).not.toBe(undefined);
        expect(gameResult(g)).toMatchObject({ winner: 0, kind: 'doubleSkunk' });
        return;
      }
    }
    throw new Error('Player 0 never pegged out');
  });

  it('records which cards were played so nothing is lost', () => {
    const rng = createRng(4);
    let g = newGame({ rules: two, firstDealer: 1, seed: 4 });
    while (g.phase !== 'show') g = randomStep(g, rng);
    const all: Card[] = [...g.hands.flat(), ...g.crib, g.starter!, ...g.deck];
    expect(new Set(all).size).toBe(52);
  });
});
