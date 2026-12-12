import { describe, expect, it } from 'vitest';
import { type BotLevel, createBot } from '../ai/bots.ts';
import { discardViewOf, pegViewOf } from '../ai/views.ts';
import { showOrder } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { reviewGame, summarize } from './review.ts';
import { COMPUTER, HUMAN, type PlayAction, type Session, applyAction, computerAction, startState, whoseTurn } from './session.ts';

/** A finished game against the expert, with "you" played by a bot of the given level (and saying `claim` for your own hands). */
function playedGame(you: BotLevel, seed: number, claim?: number): Session {
  const config = {
    seed, firstDealer: seed % 2, cut: [0, 1] as const, level: 'expert' as const, muggins: true, countOwnHands: claim !== undefined,
    hints: false, theme: 'classic' as const, startedAt: 0,
  };
  const me = createBot(you);
  const computer = createBot('expert');
  const rng = createRng(seed * 7 + 1);
  const actions: PlayAction[] = [];
  let state = startState(config);
  for (let i = 0; i < 3000 && state.phase !== 'gameOver'; i++) {
    const turn = whoseTurn(state);
    let action: PlayAction;
    if (turn.who === 'computer') action = computerAction(state, computer, rng);
    else if (turn.kind === 'discard') action = { t: 'discard', p: HUMAN, ids: me.chooseDiscard(discardViewOf(state, HUMAN), rng).map((c) => c.id) };
    else if (turn.kind === 'peg') action = { t: 'peg', id: me.choosePlay(pegViewOf(state, HUMAN), rng).id };
    else if (turn.kind === 'count') {
      const mine = showOrder(state)[state.showIndex].player === HUMAN;
      action = claim !== undefined && mine ? { t: 'count', claimed: claim } : { t: 'count' };
    } else action = { t: 'next' };
    actions.push(action);
    state = applyAction(state, action, config.muggins);
  }
  expect(state.phase).toBe('gameOver');
  return { version: 1, config, actions };
}

describe('the review of a finished game', () => {
  it('finds no mistakes worth mentioning when you play like the expert', () => {
    const s = summarize(reviewGame(playedGame('expert', 11)));
    expect(s.throws.made).toBeGreaterThan(3);
    expect(s.throws.best).toBe(s.throws.made);
    expect(s.plays.made).toBeGreaterThan(10);
    expect(s.mistakes).toEqual([]);
  });

  it('finds the costliest mistakes when you play at random, worst first', () => {
    const review = reviewGame(playedGame('beginner', 12));
    const s = summarize(review);
    expect(s.mistakes.length).toBe(3);
    expect(s.throws.cost).toBeGreaterThan(5);
    const costs = s.mistakes.map((c) => c.cost);
    expect(costs).toEqual([...costs].sort((a, b) => b - a));
    for (const c of s.mistakes) {
      expect(c.chosen).not.toEqual(c.best);
      expect(c.chosen.length).toBe(c.kind === 'throw' ? 2 : 1);
    }
    // Best moves are ones you got right, where the next best choice was clearly worse.
    for (const c of s.finds) {
      expect(c.cost).toBeLessThanOrEqual(0.1);
      expect(c.margin).toBeGreaterThanOrEqual(0.5);
    }
    expect(review.bestShow?.points).toBeGreaterThan(0);
  });

  it('gives the same review every time', () => {
    const game = playedGame('casual', 13);
    expect(reviewGame(game)).toEqual(reviewGame(game));
  });

  it('checks the hands and cribs you counted yourself', () => {
    const review = reviewGame(playedGame('strong', 14, 0));
    const s = summarize(review);
    expect(review.counts.length).toBeGreaterThan(3);
    expect(review.counts.every((c) => c.claimed === 0)).toBe(true);
    expect(s.counting?.counted).toBe(review.counts.length);
    expect(s.counting?.missed).toBe(review.counts.reduce((sum, c) => sum + c.actual, 0));
  });

  it('only reviews your own moves, and stops at a move that doesn’t fit', () => {
    const game = playedGame('strong', 15);
    const throws = game.actions.filter((a) => a.t === 'discard' && a.p === HUMAN).length;
    expect(reviewGame(game).choices.filter((c) => c.kind === 'throw')).toHaveLength(throws);
    expect(game.actions.some((a) => a.t === 'discard' && a.p === COMPUTER)).toBe(true);
    const broken: Session = { ...game, actions: [...game.actions.slice(0, 5), { t: 'next' }, ...game.actions.slice(5)] };
    expect(() => reviewGame(broken)).not.toThrow();
  });
});
