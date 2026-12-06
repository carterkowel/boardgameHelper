// A full game of cribbage as a series of pure state transitions:
// deal → discard → cut → pegging → show → next deal, until someone reaches 121.
// Points are applied one at a time and the game stops the instant a side reaches the target.
import { type Card, DECK, JACK, cardLabel } from './cards.ts';
import { type PegState, isPeggingOver, playCard, startPegging } from './pegging.ts';
import { type Rng, createRng, randomInt, shuffled } from './rng.ts';
import { type CribbageRules, type GameResultKind, resultKind, sideCount, sideOf } from './rules.ts';
import { scoreShow } from './scoring.ts';

export type GamePhase = 'discard' | 'pegging' | 'show' | 'dealOver' | 'gameOver';

export type ShowKind = 'hand' | 'crib';
export interface ShowEntry {
  readonly player: number;
  readonly kind: ShowKind;
}

export type ScoreSource = 'heels' | 'peg' | 'hand' | 'crib' | 'muggins';

export interface ScoreLine {
  readonly dealNumber: number;
  readonly player: number;
  readonly side: number;
  readonly points: number;
  readonly source: ScoreSource;
  readonly detail: string;
}

export interface GameState {
  readonly rules: CribbageRules;
  readonly seed: number;
  /** 1 for the first deal. */
  readonly dealNumber: number;
  readonly dealer: number;
  /** Score per side (per player, or per team in 4-player). */
  readonly scores: readonly number[];
  /** Each side's score before its latest points: where the back peg sits. */
  readonly backPegs: readonly number[];
  readonly phase: GamePhase;
  /** Cards each player holds: the dealt hand while discarding, the kept hand afterwards. */
  readonly hands: readonly (readonly Card[])[];
  /** What each player threw into the crib this deal, or null if they haven't yet. */
  readonly discarded: readonly (readonly Card[] | null)[];
  readonly crib: readonly Card[];
  readonly starter: Card | null;
  /** Undealt cards. The starter is cut from these. */
  readonly deck: readonly Card[];
  readonly peg: PegState | null;
  /** Index into showOrder() of the next hand to count. */
  readonly showIndex: number;
  /** Winning side once the game is over. */
  readonly winner: number | null;
  /** Every score in the game, in the order it happened. */
  readonly log: readonly ScoreLine[];
}

export interface NewGameOptions {
  readonly rules: CribbageRules;
  readonly firstDealer: number;
  readonly seed: number;
}

export function newGame({ rules, firstDealer, seed }: NewGameOptions): GameState {
  const sides = sideCount(rules);
  const blank: GameState = {
    rules, seed, dealNumber: 0, dealer: firstDealer,
    scores: new Array<number>(sides).fill(0), backPegs: new Array<number>(sides).fill(0),
    phase: 'dealOver', hands: [], discarded: [], crib: [], starter: null, deck: [],
    peg: null, showIndex: 0, winner: null, log: [],
  };
  return deal(blank, firstDealer);
}

/** Start the next deal. The deal passes to the left (the other player, in 2-player). */
export function nextDeal(state: GameState): GameState {
  if (state.phase !== 'dealOver') throw new Error(`Can't deal during ${state.phase}`);
  return deal(state, (state.dealer + 1) % state.rules.players);
}

function dealRng(seed: number, dealNumber: number): Rng {
  return createRng((seed + Math.imul(dealNumber, 0x9e3779b9)) >>> 0);
}

function deal(state: GameState, dealer: number): GameState {
  const { rules } = state;
  const dealNumber = state.dealNumber + 1;
  const deck = shuffled(DECK, dealRng(state.seed, dealNumber));
  const hands: Card[][] = [];
  let next = 0;
  for (let p = 0; p < rules.players; p++) {
    hands.push(deck.slice(next, next + rules.handSize));
    next += rules.handSize;
  }
  const crib = deck.slice(next, next + rules.cribFromDeck);
  next += rules.cribFromDeck;
  return {
    ...state,
    dealNumber, dealer, phase: 'discard', hands,
    discarded: new Array<Card[] | null>(rules.players).fill(null),
    crib, starter: null, deck: deck.slice(next), peg: null, showIndex: 0,
  };
}

/** A player throws their cards into the crib. Once everyone has, the starter is cut and pegging begins. */
export function discard(state: GameState, player: number, cards: readonly Card[]): GameState {
  if (state.phase !== 'discard') throw new Error(`Can't discard during ${state.phase}`);
  if (state.discarded[player]) throw new Error(`Player ${player + 1} has already discarded`);
  if (cards.length !== state.rules.discardsEach) {
    throw new Error(`Discard ${state.rules.discardsEach} card(s), not ${cards.length}`);
  }
  if (new Set(cards).size !== cards.length) throw new Error('Discard different cards');
  const hand = state.hands[player];
  for (const c of cards) {
    if (!hand.includes(c)) throw new Error(`${cardLabel(c)} is not in player ${player + 1}'s hand`);
  }

  const hands = state.hands.map((h, i) => (i === player ? h.filter((c) => !cards.includes(c)) : h));
  const discarded = state.discarded.map((d, i) => (i === player ? [...cards] : d));
  const crib = [...state.crib, ...cards];
  const updated: GameState = { ...state, hands, discarded, crib };
  return discarded.every((d) => d !== null) ? cut(updated) : updated;
}

function cut(state: GameState): GameState {
  // The cut is random but repeatable for a given game seed and deal.
  const rng = dealRng(state.seed ^ 0x5bd1e995, state.dealNumber);
  const index = randomInt(state.deck.length, rng);
  const starter = state.deck[index];
  let next: GameState = { ...state, starter, deck: state.deck.filter((_, i) => i !== index) };
  if (starter.rank === JACK) {
    next = addScore(next, next.dealer, 2, 'heels', 'his heels (Jack cut)');
    if (next.phase === 'gameOver') return next;
  }
  return {
    ...next,
    phase: 'pegging',
    peg: startPegging(next.hands, (next.dealer + 1) % next.rules.players),
  };
}

/** The player whose turn it is during pegging lays a card. */
export function pegCard(state: GameState, card: Card): GameState {
  if (state.phase !== 'pegging' || !state.peg) throw new Error(`Can't peg during ${state.phase}`);
  const before = state.peg.events.length;
  const peg = playCard(state.peg, card);
  let next: GameState = { ...state, peg };
  for (const event of peg.events.slice(before)) {
    if (event.type === 'play' && event.points > 0) {
      const detail = event.reasons.map((r) => r.kind).join(', ');
      next = addScore(next, event.player, event.points, 'peg', detail);
    } else if (event.type === 'goPoint') {
      next = addScore(next, event.player, 1, 'peg', event.reason.kind);
    }
    if (next.phase === 'gameOver') return next;
  }
  return isPeggingOver(peg) ? { ...next, phase: 'show', showIndex: 0 } : next;
}

/** Who counts, in order: starting left of the dealer, then the dealer, then the dealer's crib. */
export function showOrder(state: Pick<GameState, 'rules' | 'dealer'>): ShowEntry[] {
  const n = state.rules.players;
  const order: ShowEntry[] = [];
  for (let k = 1; k <= n; k++) order.push({ player: (state.dealer + k) % n, kind: 'hand' });
  order.push({ player: state.dealer, kind: 'crib' });
  return order;
}

/** The cards counted for a show entry (without the starter). */
export function showCards(state: GameState, entry: ShowEntry): readonly Card[] {
  return entry.kind === 'crib' ? state.crib : state.hands[entry.player];
}

export interface CountOptions {
  /**
   * What the player claimed. Without muggins this is just feedback. With muggins on,
   * any points they missed go to the next player instead. Over-claims are corrected.
   */
  readonly claimed?: number;
  readonly muggins?: boolean;
}

/** Count the next hand (or the crib) in the show. */
export function countNext(state: GameState, { claimed, muggins = false }: CountOptions = {}): GameState {
  if (state.phase !== 'show' || !state.starter) throw new Error(`Can't count during ${state.phase}`);
  const order = showOrder(state);
  const entry = order[state.showIndex];
  const isCrib = entry.kind === 'crib';
  const actual = scoreShow(showCards(state, entry), state.starter, { isCrib }).total;

  let next = state;
  const missed = claimed !== undefined && muggins ? Math.max(0, actual - claimed) : 0;
  const credited = actual - missed;
  if (credited > 0) next = addScore(next, entry.player, credited, entry.kind, isCrib ? 'crib' : 'hand');
  if (next.phase === 'gameOver') return next;
  if (missed > 0) {
    const caller = nextOpponent(state.rules, entry.player);
    next = addScore(next, caller, missed, 'muggins', `muggins: missed ${missed}`);
    if (next.phase === 'gameOver') return next;
  }
  const showIndex = state.showIndex + 1;
  return { ...next, showIndex, phase: showIndex >= order.length ? 'dealOver' : 'show' };
}

function nextOpponent(rules: CribbageRules, player: number): number {
  for (let k = 1; k < rules.players; k++) {
    const q = (player + k) % rules.players;
    if (sideOf(rules, q) !== sideOf(rules, player)) return q;
  }
  return player;
}

/** Add points to a player's side, moving the back peg, and end the game at the target. */
export function addScore(state: GameState, player: number, points: number, source: ScoreSource, detail: string): GameState {
  if (state.phase === 'gameOver') throw new Error('The game is over');
  if (points <= 0) return state;
  const side = sideOf(state.rules, player);
  const total = Math.min(state.rules.target, state.scores[side] + points);
  const scores = state.scores.map((s, i) => (i === side ? total : s));
  const backPegs = state.backPegs.map((b, i) => (i === side ? state.scores[side] : b));
  const log = [...state.log, { dealNumber: state.dealNumber, player, side, points, source, detail }];
  const won = total >= state.rules.target;
  return { ...state, scores, backPegs, log, winner: won ? side : state.winner, phase: won ? 'gameOver' : state.phase };
}

export interface GameResult {
  readonly winner: number;
  readonly kind: GameResultKind;
  /** Lowest losing score, which decides skunks. */
  readonly loserScore: number;
}

export function gameResult(state: GameState): GameResult | null {
  if (state.winner === null) return null;
  const losers = state.scores.filter((_, side) => side !== state.winner);
  const loserScore = Math.min(...losers);
  return { winner: state.winner, kind: resultKind(state.rules, loserScore), loserScore };
}
