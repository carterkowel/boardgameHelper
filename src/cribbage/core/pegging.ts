// Pegging (the play). Rules: docs/cribbage-rules.md, section 4.
// Works for any number of players; "Go" is resolved automatically, so after every
// play the state either names the next player who can legally play, or is finished.
import { type Card, cardLabel } from './cards.ts';

export type PegReasonKind = 'fifteen' | 'thirtyOne' | 'pair' | 'run' | 'go' | 'lastCard';

export interface PegReason {
  readonly kind: PegReasonKind;
  readonly points: number;
  /** Cards involved: 2–4 for pairs, the run length for runs. */
  readonly size?: number;
}

export type PegEvent =
  | { readonly type: 'play'; readonly player: number; readonly card: Card; readonly count: number; readonly reasons: readonly PegReason[]; readonly points: number }
  /** The player had cards but none could be played without going over 31. */
  | { readonly type: 'go'; readonly player: number; readonly count: number }
  /** 1 point for the go, or for the last card of the hand. */
  | { readonly type: 'goPoint'; readonly player: number; readonly reason: PegReason }
  /** The count went back to 0. */
  | { readonly type: 'reset' };

export interface PegState {
  /** Cards each player still holds. */
  readonly hands: readonly (readonly Card[])[];
  /** Running total of the current count. */
  readonly count: number;
  /** Cards played since the last reset. */
  readonly sequence: readonly Card[];
  /** Whose turn it is, or −1 once every card has been played. */
  readonly toPlay: number;
  /** Players who have said "Go" during the current count. */
  readonly saidGo: readonly boolean[];
  /** Pegging points scored so far this hand, per player. */
  readonly points: readonly number[];
  /** Every card played this hand, in order, with who played it. */
  readonly played: readonly { readonly player: number; readonly card: Card }[];
  readonly events: readonly PegEvent[];
}

/** Points for laying `card` on top of `sequence` (the cards since the last reset). Go and last card are separate. */
export function pegPlayReasons(sequence: readonly Card[], card: Card): PegReason[] {
  let count = card.value;
  for (const c of sequence) count += c.value;
  if (count > 31) throw new Error(`${cardLabel(card)} would take the count over 31`);

  const reasons: PegReason[] = [];
  if (count === 15) reasons.push({ kind: 'fifteen', points: 2 });
  if (count === 31) reasons.push({ kind: 'thirtyOne', points: 2 });

  let same = 1;
  for (let i = sequence.length - 1; i >= 0 && sequence[i].rank === card.rank; i--) same++;
  if (same >= 2) reasons.push({ kind: 'pair', points: same * (same - 1), size: same });

  const run = longestRunAtEnd(sequence, card);
  if (run >= 3) reasons.push({ kind: 'run', points: run, size: run });

  return reasons;
}

/** Length of the longest run formed by `card` and the cards just before it (0 if none). */
function longestRunAtEnd(sequence: readonly Card[], card: Card): number {
  const total = sequence.length + 1;
  const rankAt = (i: number) => (i === sequence.length ? card.rank : sequence[i].rank);
  for (let length = total; length >= 3; length--) {
    let min = 14;
    let max = 0;
    let seen = 0;
    let ok = true;
    for (let i = total - length; i < total; i++) {
      const r = rankAt(i);
      const bit = 1 << r;
      if (seen & bit) { ok = false; break; }
      seen |= bit;
      if (r < min) min = r;
      if (r > max) max = r;
    }
    if (ok && max - min === length - 1) return length;
  }
  return 0;
}

export function sumPoints(reasons: readonly PegReason[]): number {
  return reasons.reduce((sum, r) => sum + r.points, 0);
}

/** Start pegging. `firstPlayer` is the player to the dealer's left (the non-dealer in 2-player). */
export function startPegging(hands: readonly (readonly Card[])[], firstPlayer: number): PegState {
  const n = hands.length;
  return {
    hands: hands.map((h) => [...h]),
    count: 0,
    sequence: [],
    toPlay: hands[firstPlayer].length > 0 ? firstPlayer : -1,
    saidGo: new Array<boolean>(n).fill(false),
    points: new Array<number>(n).fill(0),
    played: [],
    events: [],
  };
}

export function isPeggingOver(state: PegState): boolean {
  return state.toPlay === -1;
}

export function canPlay(state: PegState, player: number): boolean {
  return state.hands[player].some((c) => state.count + c.value <= 31);
}

/** Cards the player whose turn it is may play. */
export function legalPlays(state: PegState): Card[] {
  if (state.toPlay < 0) return [];
  return state.hands[state.toPlay].filter((c) => state.count + c.value <= 31);
}

/** The current player lays `card`. Scores it, then resolves any Go / reset until someone can play. */
export function playCard(state: PegState, card: Card): PegState {
  const player = state.toPlay;
  if (player < 0) throw new Error('Pegging is over');
  const hand = state.hands[player];
  if (!hand.includes(card)) throw new Error(`${cardLabel(card)} is not in player ${player + 1}'s hand`);
  if (state.count + card.value > 31) throw new Error(`${cardLabel(card)} would take the count over 31`);

  const reasons = pegPlayReasons(state.sequence, card);
  const gained = sumPoints(reasons);
  const count = state.count + card.value;

  const hands = state.hands.map((h, i) => (i === player ? h.filter((c) => c !== card) : h));
  const points = state.points.map((p, i) => (i === player ? p + gained : p));
  const events: PegEvent[] = [...state.events, { type: 'play', player, card, count, reasons, points: gained }];
  const played = [...state.played, { player, card }];

  const next: Draft = {
    hands, count, sequence: [...state.sequence, card], toPlay: player,
    saidGo: [...state.saidGo], points, played, events,
  };

  if (count === 31) {
    resetCount(next, player);
  } else {
    advance(next, player);
  }
  return next;
}

/** A PegState under construction. */
interface Draft {
  hands: (readonly Card[])[];
  count: number;
  sequence: Card[];
  toPlay: number;
  saidGo: boolean[];
  points: number[];
  played: { player: number; card: Card }[];
  events: PegEvent[];
}

/** After `player` played (count below 31): find who plays next, saying Go for anyone who can't. */
function advance(s: Draft, player: number): void {
  const n = s.hands.length;
  for (let k = 1; k < n; k++) {
    const q = (player + k) % n;
    if (s.hands[q].length === 0 || s.saidGo[q]) continue;
    if (s.hands[q].some((c) => s.count + c.value <= 31)) {
      s.toPlay = q;
      return;
    }
    s.saidGo[q] = true;
    s.events.push({ type: 'go', player: q, count: s.count });
  }
  // Everyone else is out or has said Go: the same player keeps going if they can.
  if (s.hands[player].some((c) => s.count + c.value <= 31)) {
    s.toPlay = player;
    return;
  }
  // Nobody can play. The last player to lay a card scores 1 for the go (or for the last card).
  const handsEmpty = s.hands.every((h) => h.length === 0);
  const reason: PegReason = { kind: handsEmpty ? 'lastCard' : 'go', points: 1 };
  s.points[player] += 1;
  s.events.push({ type: 'goPoint', player, reason });
  resetCount(s, player);
}

/** Start a new count (the next player after whoever laid the last card leads), or finish if all cards are played. */
function resetCount(s: Draft, lastPlayer: number): void {
  const n = s.hands.length;
  s.toPlay = -1;
  for (let k = 1; k <= n; k++) {
    const q = (lastPlayer + k) % n;
    if (s.hands[q].length > 0) {
      s.toPlay = q;
      break;
    }
  }
  if (s.toPlay === -1) return; // pegging is over; leave the final count on show
  s.count = 0;
  s.sequence = [];
  s.saidGo = new Array<boolean>(n).fill(false);
  s.events.push({ type: 'reset' });
}

/** Plain-English description of a pegging score, e.g. "15 for 2" or "run of 3 for 3". */
export function describeReason(reason: PegReason): string {
  switch (reason.kind) {
    case 'fifteen': return `15 for 2`;
    case 'thirtyOne': return `31 for 2`;
    case 'pair':
      return reason.size === 2 ? 'pair for 2' : reason.size === 3 ? 'three of a kind for 6' : 'four of a kind for 12';
    case 'run': return `run of ${reason.size} for ${reason.points}`;
    case 'go': return 'go for 1';
    case 'lastCard': return 'last card for 1';
  }
}
