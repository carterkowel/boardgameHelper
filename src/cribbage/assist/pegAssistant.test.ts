import { describe, expect, it } from 'vitest';
import { DECK, parseCard, parseCards } from '../core/cards.ts';
import { legalPlays, playCard, startPegging } from '../core/pegging.ts';
import { createRng, pickOne, shuffled } from '../core/rng.ts';
import { assistView, myPlay, oppCanSayGo, oppGo, oppPlay, startAssist, unseenCards } from './pegAssistant.ts';

/** Play a random pegging round with the engine, mirroring it into the assistant as a player at the table would. */
function mirrorEngine(seed: number): void {
  const rng = createRng(seed);
  const deck = shuffled(DECK, rng);
  const hands = [deck.slice(0, 4), deck.slice(4, 8)];
  const starter = deck[8];
  const me = seed % 2;
  const dealer = (seed >> 1) % 2;
  let engine = startPegging(hands, 1 - dealer);
  let assist = startAssist({ myCards: hands[me], starter, iAmDealer: dealer === me });
  let seen = 0;
  while (engine.toPlay !== -1) {
    expect(assist.toPlay).toBe(engine.toPlay === me ? 'me' : 'opp');
    engine = playCard(engine, pickOne(legalPlays(engine), rng));
    for (const e of engine.events.slice(seen)) {
      if (e.type === 'play') assist = e.player === me ? myPlay(assist, e.card) : oppPlay(assist, e.card);
      else if (e.type === 'go' && e.player !== me) assist = oppGo(assist);
      // After I've said Go, an opponent who can't play on just takes the point: at the table they say so
      // ("Go" / "one for last"), which the assistant hears as oppGo.
      else if (e.type === 'goPoint' && e.player !== me && assist.toPlay === 'opp' && oppCanSayGo(assist)) assist = oppGo(assist);
    }
    seen = engine.events.length;
    expect(assist.count).toBe(engine.count);
    expect(assist.points.me).toBe(engine.points[me]);
    expect(assist.points.opp).toBe(engine.points[1 - me]);
  }
  expect(assist.toPlay).toBe(null);
  // My own Go is automatic: it must happen exactly when the engine says it.
  const myGoes = assist.events.flatMap((e) => (e.type === 'go' && e.who === 'me' ? [e.count] : []));
  expect(myGoes).toEqual(engine.events.flatMap((e) => (e.type === 'go' && e.player === me ? [e.count] : [])));
}

describe('pegging assistant', () => {
  it('matches the engine on 3,000 random rounds, from either seat', () => {
    for (let seed = 1; seed <= 3000; seed++) mirrorEngine(seed);
  });

  it('scores a simple round: fifteens, pairs, go and last card', () => {
    // I'm the non-dealer, so I lead.
    let s = startAssist({ myCards: parseCards('10S 5H 9C 2D'), starter: parseCard('KC'), iAmDealer: false });
    expect(s.toPlay).toBe('me');
    s = myPlay(s, parseCard('10S')); // 10
    s = oppPlay(s, parseCard('5D')); // 15 for 2 to them
    expect(s.points.opp).toBe(2);
    s = myPlay(s, parseCard('5H')); // 20, pair for 2
    expect(s.points.me).toBe(2);
    s = oppPlay(s, parseCard('QD')); // 30
    // I hold 9 and 2: neither fits, so I say Go automatically, and they may continue.
    expect(s.events.some((e) => e.type === 'go' && e.who === 'me')).toBe(true);
    expect(s.toPlay).toBe('opp');
    expect(oppCanSayGo(s)).toBe(true);
    s = oppGo(s); // they can't either: 1 for the go to them
    expect(s.points.opp).toBe(3);
    expect(s.count).toBe(0);
    expect(s.toPlay).toBe('me'); // the player after the last card leads the new count
    s = myPlay(s, parseCard('9C'));
    s = oppPlay(s, parseCard('6H')); // 15 for 2
    expect(s.points.opp).toBe(5);
    s = myPlay(s, parseCard('2D')); // 17
    s = oppPlay(s, parseCard('7S')); // 24, last card for 1
    expect(s.toPlay).toBe(null);
    expect(s.points).toEqual({ me: 2, opp: 6 });
  });

  it('only lets the opponent say Go when no card could fit', () => {
    const s = startAssist({ myCards: parseCards('AS 2S 3S 4S'), starter: parseCard('KC'), iAmDealer: true });
    expect(s.toPlay).toBe('opp');
    expect(oppCanSayGo(s)).toBe(false);
    expect(() => oppGo(s)).toThrow();
  });

  it('rejects cards that have already been seen', () => {
    const s = startAssist({ myCards: parseCards('AS 2S 3S 4S'), discards: parseCards('5S 6S'), starter: parseCard('KC'), iAmDealer: true });
    expect(() => oppPlay(s, parseCard('KC'))).toThrow();
    expect(() => oppPlay(s, parseCard('5S'))).toThrow();
    expect(() => oppPlay(s, parseCard('AS'))).toThrow();
    expect(unseenCards(s, DECK)).toHaveLength(52 - 7);
  });

  it('describes the position for the pegging AI', () => {
    let s = startAssist({ myCards: parseCards('10S 5H 9C 2D'), starter: parseCard('KC'), iAmDealer: false });
    s = myPlay(s, parseCard('10S'));
    s = oppPlay(s, parseCard('5D'));
    const view = assistView(s, 40, 50);
    expect(view.count).toBe(15);
    expect(view.oppCardsLeft).toBe(3);
    expect(view.hand).toHaveLength(3);
    expect(view.iPlayedLast).toBe(false);
    expect(view.played.map((p) => p.mine)).toEqual([true, false]);
  });
});
