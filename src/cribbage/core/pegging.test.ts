import { describe, expect, it } from 'vitest';
import { type Card, parseCard, parseCards } from './cards.ts';
import { type PegState, legalPlays, pegPlayReasons, playCard, startPegging, sumPoints } from './pegging.ts';
import { createRng, pickOne, sample } from './rng.ts';
import { DECK } from './cards.ts';

const seq = (text: string) => parseCards(text);
const points = (sequence: string, card: string) => sumPoints(pegPlayReasons(seq(sequence), parseCard(card)));
const kinds = (sequence: string, card: string) => pegPlayReasons(seq(sequence), parseCard(card)).map((r) => r.kind);

describe('pegPlayReasons', () => {
  it('scores 15 and 31', () => {
    expect(points('10S', '5H')).toBe(2);
    expect(points('10S JD 6C', '5H')).toBe(2); // 31
    expect(kinds('10S JD 6C', '5H')).toEqual(['thirtyOne']);
  });

  it('scores pairs, three and four of a kind by rank, not value', () => {
    expect(points('7S', '7H')).toBe(2);
    expect(points('7S 7H', '7D')).toBe(6);
    expect(points('7S 7H 7D', '7C')).toBe(12);
    expect(points('JS', 'QH')).toBe(0);
    expect(points('7S 3H', '7D')).toBe(0); // the 3 breaks it
  });

  it('scores runs in any order, using only the most recent cards', () => {
    expect(points('2S 4H', '3D')).toBe(3);
    expect(points('4S 6H 5D', '3C')).toBe(4);
    expect(points('4S 6H 5D', '7C')).toBe(4);
    expect(points('4S 5H 5D', '6C')).toBe(0); // the pair breaks the run
    expect(points('9S 2H 4D 3C', 'AC')).toBe(4); // 2-4-3-A
    expect(points('AS 2H 3D', 'KC')).toBe(0); // no wrap-around
  });

  it('stacks points from one card', () => {
    expect(points('4S 6H', '5D')).toBe(5); // 15 for 2 + run of 3
    expect(points('10S 10H', 'JD')).toBe(0);
    expect(points('5S 5H 10D 6C', '5D')).toBe(2); // 5+5+10+6+5 = 31 for 2 (the 6 breaks the pair)
  });

  it('refuses a card that goes over 31', () => {
    expect(() => points('10S 10H 10D', '2C')).toThrow(/over 31/);
  });
});

/** Play a fixed script of cards, checking each is legal. */
function playAll(state: PegState, cards: string[]): PegState {
  for (const text of cards) {
    const card = parseCard(text);
    expect(legalPlays(state)).toContain(card);
    state = playCard(state, card);
  }
  return state;
}

describe('pegging state machine (2 players)', () => {
  it('gives the go to the last player and lets the other player lead next', () => {
    let s = startPegging([seq('10S 10H 5C 9D'), seq('JS QH KD 4C')], 0);
    s = playAll(s, ['10S', 'JS', '10H']); // count 30
    expect(s.events.slice(-3).map((e) => e.type)).toEqual(['go', 'goPoint', 'reset']);
    expect(s.points).toEqual([1, 0]);
    expect(s.toPlay).toBe(1);

    s = playAll(s, ['QH', '5C']); // 15 for 2
    expect(s.points).toEqual([3, 0]);
    s = playAll(s, ['KD']); // 25: player 0 can't play the 9, says go
    expect(s.toPlay).toBe(1);
    s = playAll(s, ['4C']); // 29, go to player 1
    expect(s.points).toEqual([3, 1]);
    expect(s.toPlay).toBe(0);
    s = playAll(s, ['9D']); // last card
    expect(s.points).toEqual([4, 1]);
    expect(s.toPlay).toBe(-1);
    expect(s.events.at(-1)).toMatchObject({ type: 'goPoint', player: 0, reason: { kind: 'lastCard' } });
  });

  it('31 scores 2, resets the count, and the next player leads', () => {
    let s = startPegging([seq('10S 10H AC AD'), seq('6S 5D 2C 3H')], 0);
    s = playAll(s, ['10S', '6S', '10H', '5D']);
    expect(s.points).toEqual([0, 2]);
    expect(s.count).toBe(0);
    expect(s.toPlay).toBe(0);
    s = playAll(s, ['AC', '2C', 'AD', '3H']); // 2-A-3 run of 3, then last card
    expect(s.points).toEqual([0, 6]);
    expect(s.toPlay).toBe(-1);
  });

  it('no extra point when the last card makes exactly 31', () => {
    let s = startPegging([seq('10S 10H'), seq('JS AD')], 0);
    s = playAll(s, ['10S', 'JS', '10H', 'AD']); // 31 with the last card
    expect(s.points).toEqual([0, 2]);
    expect(s.events.filter((e) => e.type === 'goPoint')).toHaveLength(0);
  });
});

describe('pegging state machine (3 players)', () => {
  it('everyone who cannot play says go, and the last player scores', () => {
    let s = startPegging([seq('KS 9H'), seq('QS 8D'), seq('JS 2C')], 0);
    s = playAll(s, ['KS', 'QS', 'JS']); // run of 3 for player 2, count 30
    expect(s.events.filter((e) => e.type === 'go').map((e) => (e as { player: number }).player)).toEqual([0, 1]);
    expect(s.points).toEqual([0, 0, 4]);
    expect(s.toPlay).toBe(0);
    s = playAll(s, ['9H', '8D', '2C']);
    expect(s.points).toEqual([0, 0, 5]);
  });

  it('after a go, the remaining players keep playing in turn', () => {
    let s = startPegging([seq('10S 5C'), seq('10H AS'), seq('9D 2S')], 0);
    s = playAll(s, ['10S', '10H', '9D']); // pair for player 1; count 29, player 0 says go
    expect(s.toPlay).toBe(1);
    s = playAll(s, ['AS']); // 30: player 2 says go, player 1 is out of cards, so go to player 1
    expect(s.points).toEqual([0, 3, 0]);
    expect(s.toPlay).toBe(2);
    s = playAll(s, ['2S', '5C']);
    expect(s.points).toEqual([1, 3, 0]);
  });
});

describe('pegging invariants on random deals', () => {
  it('every card gets played, the count never passes 31, and points add up', () => {
    const rng = createRng(3);
    for (let n = 0; n < 2000; n++) {
      const players = 2 + (n % 3);
      const cards = sample(DECK, players * 4, rng);
      const hands: Card[][] = [];
      for (let p = 0; p < players; p++) hands.push(cards.slice(p * 4, p * 4 + 4));
      let s = startPegging(hands, n % players);
      while (s.toPlay !== -1) {
        s = playCard(s, pickOne(legalPlays(s), rng));
        expect(s.count).toBeLessThanOrEqual(31);
      }
      expect(s.played).toHaveLength(players * 4);
      const fromEvents = new Array<number>(players).fill(0);
      for (const e of s.events) {
        if (e.type === 'play') fromEvents[e.player] += e.points;
        if (e.type === 'goPoint') fromEvents[e.player] += e.reason.points;
      }
      expect(fromEvents).toEqual(s.points);
      // Exactly one of: the last card made 31, or someone got the last-card point.
      const last = s.events.filter((e) => e.type === 'goPoint' && e.reason.kind === 'lastCard');
      expect(last.length).toBeLessThanOrEqual(1);
    }
  });
});
