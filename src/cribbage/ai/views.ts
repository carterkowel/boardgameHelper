// What a player is allowed to know when making a decision. Bots only ever see these,
// so they can't peek at an opponent's hand. 2-player only for now.
import type { Card } from '../core/cards.ts';
import type { GameState } from '../core/game.ts';
import { sideOf } from '../core/rules.ts';

export interface DiscardView {
  readonly isDealer: boolean;
  /** The 6 dealt cards. */
  readonly hand: readonly Card[];
  readonly myScore: number;
  readonly oppScore: number;
  readonly target: number;
}

export interface PegView {
  readonly isDealer: boolean;
  /** Cards still in my hand. */
  readonly hand: readonly Card[];
  /** The 4 cards I kept (played or not). */
  readonly kept: readonly Card[];
  /** The cards I threw in the crib. */
  readonly discards: readonly Card[];
  readonly starter: Card;
  readonly count: number;
  /** Cards played since the count last reset. */
  readonly sequence: readonly Card[];
  /** Every card played so far this hand, oldest first. */
  readonly played: readonly { readonly mine: boolean; readonly card: Card }[];
  /** Counts at which the opponent said Go this hand (they had no card that fit). */
  readonly oppGoCounts: readonly number[];
  readonly oppCardsLeft: number;
  /** Whether I laid the most recent card in the current count (false if the count is empty). */
  readonly iPlayedLast: boolean;
  /** Current game scores, including pegging points so far. */
  readonly myScore: number;
  readonly oppScore: number;
  readonly target: number;
}

export function discardViewOf(game: GameState, player: number): DiscardView {
  const me = sideOf(game.rules, player);
  return {
    isDealer: game.dealer === player,
    hand: game.hands[player],
    myScore: game.scores[me],
    oppScore: game.scores[1 - me],
    target: game.rules.target,
  };
}

export function pegViewOf(game: GameState, player: number): PegView {
  const peg = game.peg;
  if (!peg || !game.starter) throw new Error('Not pegging');
  const me = sideOf(game.rules, player);
  const opp = 1 - player;
  const discards = game.discarded[player] ?? [];
  const myPlayed = peg.played.filter((p) => p.player === player).map((p) => p.card);
  const last = peg.played.at(-1);
  return {
    isDealer: game.dealer === player,
    hand: peg.hands[player],
    kept: [...myPlayed, ...peg.hands[player]],
    discards,
    starter: game.starter,
    count: peg.count,
    sequence: peg.sequence,
    played: peg.played.map((p) => ({ mine: p.player === player, card: p.card })),
    oppGoCounts: peg.events.flatMap((e) => (e.type === 'go' && e.player === opp ? [e.count] : [])),
    oppCardsLeft: peg.hands[opp].length,
    iPlayedLast: peg.sequence.length > 0 && last?.player === player,
    myScore: game.scores[me],
    oppScore: game.scores[1 - me],
    target: game.rules.target,
  };
}
