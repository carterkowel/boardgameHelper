// Bot-versus-bot games and deals, for statistics and testing.
import { type GameState, countNext, discard, nextDeal, newGame, pegCard } from '../core/game.ts';
import { createRng } from '../core/rng.ts';
import { type CribbageRules, rulesFor } from '../core/rules.ts';
import type { Bot } from './bots.ts';
import { discardViewOf, pegViewOf } from './views.ts';

export interface DealBreakdown {
  readonly dealer: number;
  /** Pegging points (his heels counted separately). */
  readonly peg: readonly [number, number];
  readonly heels: number;
  readonly hand: readonly [number, number];
  readonly crib: number;
}

/** Play one step for whichever bot has to act. */
export function botStep(game: GameState, bots: readonly Bot[], rngs: readonly (() => number)[]): GameState {
  switch (game.phase) {
    case 'discard': {
      const p = game.discarded.findIndex((d) => d === null);
      return discard(game, p, bots[p].chooseDiscard(discardViewOf(game, p), rngs[p]));
    }
    case 'pegging': {
      const p = game.peg!.toPlay;
      return pegCard(game, bots[p].choosePlay(pegViewOf(game, p), rngs[p]));
    }
    case 'show':
      return countNext(game);
    case 'dealOver':
      return nextDeal(game);
    case 'gameOver':
      return game;
  }
}

export interface GameRecord {
  readonly final: GameState;
  readonly firstDealer: number;
  /** Deals that finished before the game ended. */
  readonly deals: readonly DealBreakdown[];
}

export function playGame(bots: readonly [Bot, Bot], seed: number, firstDealer: number): GameRecord {
  const rngs = [createRng(seed * 2 + 1), createRng(seed * 2 + 2)];
  let g = newGame({ rules: rulesFor(2), firstDealer, seed });
  let guard = 0;
  while (g.phase !== 'gameOver') {
    g = botStep(g, bots, rngs);
    if (++guard > 5000) throw new Error('Game did not finish');
  }
  const deals: DealBreakdown[] = [];
  for (let d = 1; d < g.dealNumber; d++) deals.push(breakdown(g, d, (firstDealer + d - 1) % 2));
  return { final: g, firstDealer, deals };
}

/** One deal with no target, so nothing is cut short. */
export function playDeal(bots: readonly [Bot, Bot], seed: number, dealer: number): DealBreakdown {
  const rules: CribbageRules = { ...rulesFor(2), target: 1_000_000 };
  const rngs = [createRng(seed * 2 + 1), createRng(seed * 2 + 2)];
  let g = newGame({ rules, firstDealer: dealer, seed });
  while (g.phase !== 'dealOver') g = botStep(g, bots, rngs);
  return breakdown(g, 1, dealer);
}

function breakdown(g: GameState, dealNumber: number, dealer: number): DealBreakdown {
  const peg: [number, number] = [0, 0];
  const hand: [number, number] = [0, 0];
  let heels = 0;
  let crib = 0;
  for (const line of g.log) {
    if (line.dealNumber !== dealNumber) continue;
    if (line.source === 'peg') peg[line.player] += line.points;
    else if (line.source === 'heels') heels += line.points;
    else if (line.source === 'hand') hand[line.player] += line.points;
    else if (line.source === 'crib') crib += line.points;
  }
  return { dealer, peg, heels, hand, crib };
}
