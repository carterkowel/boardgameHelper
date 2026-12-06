// Choosing a card to peg (2 players). Suits never matter while pegging, so everything here works on ranks.
//
// The strongest method ("full") guesses the opponent's hidden cards many times (only hands consistent with
// what has been seen, including when they said Go), solves the rest of the pegging exactly for each guess
// with minimax, and picks the card that does best on average. Near the end of the game it maximizes the
// chance of winning instead of points: pegging out wins immediately, and otherwise the hands are counted
// in order and the win-probability table judges the position.
import { type Card, DECK } from '../core/cards.ts';
import { showPoints } from '../core/fastScore.ts';
import { type Rng, sample } from '../core/rng.ts';
import type { PegView } from './views.ts';
import { winProbabilityAsPone } from './winProb.ts';

/**
 * Points for adding rank `r` to the current count's ranks `seq[start..end)`, making the count `count`.
 */
export function pegGainRanks(seq: ArrayLike<number>, end: number, r: number, count: number, start = 0): number {
  let points = count === 15 || count === 31 ? 2 : 0;
  let same = 1;
  for (let i = end - 1; i >= start && seq[i] === r; i--) same++;
  if (same >= 2) return points + same * (same - 1); // a pair rules out a run
  let best = 0;
  let min = r;
  let max = r;
  let seen = 1 << r;
  for (let i = end - 1; i >= start; i--) {
    const x = seq[i];
    const bit = 1 << x;
    if (seen & bit) break; // a repeated rank: no longer window can be a run
    seen |= bit;
    if (x < min) min = x;
    if (x > max) max = x;
    const k = end - i + 1;
    if (k >= 3 && max - min === k - 1) best = k;
  }
  return points + best;
}

const valueOf = (rank: number) => (rank > 10 ? 10 : rank);

interface Search {
  h0: number[];
  h1: number[];
  seq: Int8Array;
  need0: number;
  need1: number;
  winValue: number;
  loseValue: number;
  endEval: (p0: number, p1: number) => number;
}

/**
 * Value (player 0's view) of `turn` playing hand card `i`. Player 0 maximizes, player 1 minimizes.
 * The current count's ranks are `seq[start..end)`. A new count starts at the next free slot rather than
 * at 0, so deeper branches never overwrite cards that shallower branches still need.
 */
function playValue(s: Search, turn: number, i: number, m0: number, m1: number, count: number, start: number, end: number, p0: number, p1: number): number {
  const r = turn === 0 ? s.h0[i] : s.h1[i];
  const nc = count + valueOf(r);
  const nm0 = turn === 0 ? m0 & ~(1 << i) : m0;
  const nm1 = turn === 1 ? m1 & ~(1 << i) : m1;
  s.seq[end] = r;
  let gain = pegGainRanks(s.seq, end, r, nc, start);
  const lastCard = nm0 === 0 && nm1 === 0;
  if (lastCard && nc !== 31) gain += 1;
  const q0 = turn === 0 ? p0 + gain : p0;
  const q1 = turn === 1 ? p1 + gain : p1;
  if (q0 >= s.need0) return s.winValue;
  if (q1 >= s.need1) return s.loseValue;
  if (lastCard) return s.endEval(q0, q1);
  if (nc === 31) {
    const otherHas = (turn === 0 ? nm1 : nm0) !== 0;
    return search(s, otherHas ? 1 - turn : turn, nm0, nm1, 0, end + 1, end + 1, turn, q0, q1);
  }
  return search(s, 1 - turn, nm0, nm1, nc, start, end + 1, turn, q0, q1);
}

function search(s: Search, turn: number, m0: number, m1: number, count: number, start: number, end: number, last: number, p0: number, p1: number): number {
  const hand = turn === 0 ? s.h0 : s.h1;
  const mask = turn === 0 ? m0 : m1;
  let best = turn === 0 ? -Infinity : Infinity;
  let tried = 0;
  for (let i = 0; i < hand.length; i++) {
    if (!(mask & (1 << i))) continue;
    const r = hand[i];
    if (count + valueOf(r) > 31 || tried & (1 << r)) continue;
    tried |= 1 << r;
    const v = playValue(s, turn, i, m0, m1, count, start, end, p0, p1);
    if (turn === 0 ? v > best : v < best) best = v;
  }
  if (tried !== 0) return best;

  // This player can't play. If the other can, they continue.
  const other = 1 - turn;
  const otherHand = other === 0 ? s.h0 : s.h1;
  const otherMask = other === 0 ? m0 : m1;
  for (let i = 0; i < otherHand.length; i++) {
    if (otherMask & (1 << i) && count + valueOf(otherHand[i]) <= 31) {
      return search(s, other, m0, m1, count, start, end, last, p0, p1);
    }
  }
  // Nobody can play: 1 for the go to whoever laid the last card, then a new count.
  const q0 = last === 0 ? p0 + 1 : p0;
  const q1 = last === 1 ? p1 + 1 : p1;
  if (q0 >= s.need0) return s.winValue;
  if (q1 >= s.need1) return s.loseValue;
  const nextHas = (last === 0 ? m1 : m0) !== 0;
  return search(s, nextHas ? 1 - last : last, m0, m1, 0, end, end, last, q0, q1);
}

/**
 * Perfect-information value of the rest of a pegging round: player 0's points minus player 1's,
 * with both playing perfectly and seeing every card. `turn` is who plays next; `last` is who laid
 * the most recent card of the current count (−1 if none).
 */
export function solvePegging(h0: readonly number[], h1: readonly number[], turn: number, seq: readonly number[] = [], count = 0, last = -1): number {
  if (h0.length === 0 && h1.length === 0) return 0;
  const buffer = new Int8Array(16);
  seq.forEach((r, i) => { buffer[i] = r; });
  const s: Search = {
    h0: [...h0], h1: [...h1], seq: buffer,
    need0: Infinity, need1: Infinity, winValue: 1, loseValue: 0,
    endEval: (p0, p1) => p0 - p1,
  };
  return search(s, turn, (1 << h0.length) - 1, (1 << h1.length) - 1, count, 0, seq.length, last, 0, 0);
}

export interface PlayChoice {
  readonly card: Card;
  /** Points the card scores as it is laid. */
  readonly immediate: number;
  /**
   * In 'points' mode: expected pegging points for you minus your opponent from now to the end of the hand.
   * In 'win' mode: your chance of winning the game (0–1).
   */
  readonly value: number;
}

export interface PegAnalysis {
  /** Best first. */
  readonly choices: readonly PlayChoice[];
  readonly mode: 'points' | 'win';
}

export type PegMethod = 'greedy' | 'reply' | 'full';

export interface PegOptions {
  readonly rng: Rng;
  /** greedy: points now. reply: points now minus the opponent's best reply. full: search to the end of the hand. */
  readonly method?: PegMethod;
  /** Opponent hands to try (reply and full). */
  readonly samples?: number;
  /** Play for the win near the end of the game (full only). */
  readonly endgame?: boolean;
}

export function legalCards(view: Pick<PegView, 'hand' | 'count'>): Card[] {
  return view.hand.filter((c) => view.count + c.value <= 31);
}

export function immediatePoints(view: Pick<PegView, 'sequence' | 'count'>, card: Card): number {
  const seq = view.sequence.map((c) => c.rank);
  return pegGainRanks(seq, seq.length, card.rank, view.count + card.value);
}

/** Should this decision be made for the win rather than for points? */
export function isEndgame(myScore: number, oppScore: number, target = 121): boolean {
  return Math.max(myScore, oppScore) >= target - 36;
}

/** Score every legal card. Cards of the same rank are equivalent, so only one of each rank is returned. */
export function analyzePlays(view: PegView, options: PegOptions): PegAnalysis {
  const method = options.method ?? 'full';
  const legal = legalCards(view);
  if (legal.length === 0) throw new Error('No legal card to play');
  const byRank = new Map<number, Card>();
  for (const c of legal) if (!byRank.has(c.rank)) byRank.set(c.rank, c);
  const candidates = [...byRank.values()];
  const immediate = candidates.map((c) => immediatePoints(view, c));

  if (method === 'greedy' || view.oppCardsLeft === 0 && method === 'reply') {
    const choices = candidates.map((card, k) => ({ card, immediate: immediate[k], value: immediate[k] }));
    return { choices: choices.sort((a, b) => b.value - a.value), mode: 'points' };
  }

  const samples = Math.max(1, options.samples ?? (method === 'full' ? 150 : 40));
  const endgame = method === 'full' && (options.endgame ?? false);
  const pool = unseenCards(view);
  const minGo = Math.min(31, ...view.oppGoCounts);
  const oppPool = view.oppGoCounts.length > 0 ? pool.filter((c) => c.value > 31 - minGo) : pool;
  const usablePool = oppPool.length >= view.oppCardsLeft ? oppPool : pool;
  const totals = new Array<number>(candidates.length).fill(0);
  const seqRanks = view.sequence.map((c) => c.rank);

  for (let n = 0; n < samples; n++) {
    const oppHand = sample(usablePool, view.oppCardsLeft, options.rng);
    if (method === 'reply') {
      candidates.forEach((card, k) => {
        totals[k] += immediate[k] - bestReply(seqRanks, view.count + card.value, card.rank, oppHand);
      });
      continue;
    }
    const s = buildSearch(view, oppHand, seqRanks, endgame ? endgameEval(view, oppHand, pool, options.rng) : null);
    const m0 = (1 << s.h0.length) - 1;
    const m1 = (1 << s.h1.length) - 1;
    candidates.forEach((card, k) => {
      const i = s.h0.indexOf(card.rank);
      totals[k] += playValue(s, 0, i, m0, m1, view.count, 0, seqRanks.length, 0, 0);
    });
  }

  const choices = candidates.map((card, k) => ({ card, immediate: immediate[k], value: totals[k] / samples }));
  choices.sort((a, b) => b.value - a.value || b.immediate - a.immediate);
  return { choices, mode: endgame ? 'win' : 'points' };
}

/** Cards the opponent could hold: not mine, not the starter, not already played. */
function unseenCards(view: PegView): Card[] {
  const seen = new Uint8Array(52);
  for (const c of view.kept) seen[c.id] = 1;
  for (const c of view.discards) seen[c.id] = 1;
  seen[view.starter.id] = 1;
  for (const p of view.played) seen[p.card.id] = 1;
  return DECK.filter((c) => !seen[c.id]);
}

/** The most the opponent can score with one card in reply. */
function bestReply(seqRanks: number[], count: number, myRank: number, oppHand: readonly Card[]): number {
  const seq = [...seqRanks, myRank];
  if (count === 31) return 0;
  let best = 0;
  for (const c of oppHand) {
    const nc = count + c.value;
    if (nc > 31) continue;
    const g = pegGainRanks(seq, seq.length, c.rank, nc);
    if (g > best) best = g;
  }
  return best;
}

interface EndgameEval {
  readonly need0: number;
  readonly need1: number;
  readonly endEval: (p0: number, p1: number) => number;
}

function buildSearch(view: PegView, oppHand: readonly Card[], seqRanks: number[], endgame: EndgameEval | null): Search {
  const seq = new Int8Array(16);
  seqRanks.forEach((r, i) => { seq[i] = r; });
  return {
    h0: view.hand.map((c) => c.rank),
    h1: oppHand.map((c) => c.rank),
    seq,
    need0: endgame ? endgame.need0 : Infinity,
    need1: endgame ? endgame.need1 : Infinity,
    winValue: 1,
    loseValue: 0,
    endEval: endgame ? endgame.endEval : (p0, p1) => p0 - p1,
  };
}

/**
 * For one guess of the hidden cards, how the game stands once pegging ends: count the hands in order
 * (non-dealer, dealer, crib), stopping at 121, otherwise use the win-probability table.
 */
function endgameEval(view: PegView, oppRemaining: readonly Card[], pool: readonly Card[], rng: Rng): EndgameEval {
  const oppPlayed = view.played.filter((p) => !p.mine).map((p) => p.card);
  const oppKept = [...oppPlayed, ...oppRemaining];
  const rest = pool.filter((c) => !oppRemaining.includes(c));
  // The crib's other cards are guesses: the opponent's two throws, plus any of mine that weren't entered
  // (the pegging helper doesn't require them). In a game against the computer it always knows its own two.
  const cribGuess = sample(rest, Math.max(0, 4 - view.discards.length), rng);
  const crib = [...view.discards, ...cribGuess];
  const myHand = showPoints(view.kept[0], view.kept[1], view.kept[2], view.kept[3], view.starter, false);
  const oppHand = oppKept.length === 4
    ? showPoints(oppKept[0], oppKept[1], oppKept[2], oppKept[3], view.starter, false)
    : 0;
  const cribPoints = crib.length === 4 ? showPoints(crib[0], crib[1], crib[2], crib[3], view.starter, true) : 0;
  const T = view.target;
  return {
    need0: T - view.myScore,
    need1: T - view.oppScore,
    endEval: (p0, p1) => {
      let me = view.myScore + p0;
      let opp = view.oppScore + p1;
      if (view.isDealer) {
        opp += oppHand;
        if (opp >= T) return 0;
        me += myHand;
        if (me >= T) return 1;
        me += cribPoints;
        if (me >= T) return 1;
        return winProbabilityAsPone(me, opp); // I'm the non-dealer next deal
      }
      me += myHand;
      if (me >= T) return 1;
      opp += oppHand + cribPoints;
      if (opp >= T) return 0;
      return 1 - winProbabilityAsPone(opp, me);
    },
  };
}
