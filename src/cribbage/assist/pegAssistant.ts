// Keeping track of pegging in a real game, where you know your own cards but only learn the
// opponent's as they're played. Same rules as the engine (core/pegging.ts): your own "Go" is
// automatic, and the opponent's "Go" is entered when they say it.
import type { PegView } from '../ai/views.ts';
import type { Card } from '../core/cards.ts';
import { type PegReason, pegPlayReasons, sumPoints } from '../core/pegging.ts';

export type Who = 'me' | 'opp';

export type AssistEvent =
  | { readonly type: 'play'; readonly who: Who; readonly card: Card; readonly count: number; readonly reasons: readonly PegReason[]; readonly points: number }
  | { readonly type: 'go'; readonly who: Who; readonly count: number }
  | { readonly type: 'goPoint'; readonly who: Who; readonly reason: PegReason }
  | { readonly type: 'reset' };

export interface PegAssistState {
  /** The four cards I kept. */
  readonly myCards: readonly Card[];
  /** Cards I still hold. */
  readonly myHand: readonly Card[];
  /** What I threw in the crib (optional, helps guess the opponent's cards). */
  readonly discards: readonly Card[];
  readonly starter: Card;
  readonly iAmDealer: boolean;
  /** Cards the opponent still holds. */
  readonly oppLeft: number;
  readonly count: number;
  readonly sequence: readonly Card[];
  readonly played: readonly { readonly who: Who; readonly card: Card }[];
  /** Whose turn it is, or null once every card is played. */
  readonly toPlay: Who | null;
  readonly saidGo: Readonly<Record<Who, boolean>>;
  /** Who laid the most recent card of the current count. */
  readonly lastPlayer: Who | null;
  readonly points: Readonly<Record<Who, number>>;
  readonly events: readonly AssistEvent[];
}

const other = (w: Who): Who => (w === 'me' ? 'opp' : 'me');

export interface AssistSetup {
  readonly myCards: readonly Card[];
  readonly discards?: readonly Card[];
  readonly starter: Card;
  readonly iAmDealer: boolean;
  /** Cards each player pegs with (4 in two-player). */
  readonly handSize?: number;
}

export function startAssist({ myCards, discards = [], starter, iAmDealer, handSize = 4 }: AssistSetup): PegAssistState {
  if (myCards.length !== handSize) throw new Error(`Enter your ${handSize} cards`);
  return {
    myCards: [...myCards], myHand: [...myCards], discards: [...discards], starter, iAmDealer,
    oppLeft: handSize, count: 0, sequence: [], played: [],
    toPlay: iAmDealer ? 'opp' : 'me', // the non-dealer leads
    saidGo: { me: false, opp: false }, lastPlayer: null, points: { me: 0, opp: 0 }, events: [],
  };
}

/** Cards nobody has seen yet: what the opponent's unplayed cards could be. */
export function unseenCards(s: PegAssistState, deck: readonly Card[]): Card[] {
  const seen = new Set<Card>([...s.myCards, ...s.discards, s.starter, ...s.played.map((p) => p.card)]);
  return deck.filter((c) => !seen.has(c));
}

export function myLegalCards(s: PegAssistState): Card[] {
  return s.myHand.filter((c) => s.count + c.value <= 31);
}

/** The opponent can only say Go when no card could fit, so the count must be at least 22. */
export function oppCanSayGo(s: PegAssistState): boolean {
  return s.toPlay === 'opp' && s.count >= 22;
}

interface Draft {
  myHand: Card[];
  oppLeft: number;
  count: number;
  sequence: Card[];
  played: { who: Who; card: Card }[];
  toPlay: Who | null;
  saidGo: Record<Who, boolean>;
  lastPlayer: Who | null;
  points: Record<Who, number>;
  events: AssistEvent[];
}

function draft(s: PegAssistState): Draft {
  return {
    myHand: [...s.myHand], oppLeft: s.oppLeft, count: s.count, sequence: [...s.sequence], played: [...s.played],
    toPlay: s.toPlay, saidGo: { ...s.saidGo }, lastPlayer: s.lastPlayer, points: { ...s.points }, events: [...s.events],
  };
}

function finish(s: PegAssistState, d: Draft): PegAssistState {
  return { ...s, ...d };
}

const hasCards = (d: Draft, w: Who) => (w === 'me' ? d.myHand.length > 0 : d.oppLeft > 0);
const meCanPlay = (d: Draft) => d.myHand.some((c) => d.count + c.value <= 31);

function lay(d: Draft, who: Who, card: Card): void {
  const reasons = pegPlayReasons(d.sequence, card);
  const gained = sumPoints(reasons);
  d.count += card.value;
  d.sequence.push(card);
  d.played.push({ who, card });
  d.points[who] += gained;
  d.lastPlayer = who;
  d.events.push({ type: 'play', who, card, count: d.count, reasons, points: gained });
  if (d.count === 31) resetCount(d, who);
  else advance(d, who);
}

/** After `player` laid a card (count below 31): who plays next? */
function advance(d: Draft, player: Who): void {
  const q = other(player);
  if (hasCards(d, q) && !d.saidGo[q]) {
    if (q === 'opp') {
      d.toPlay = 'opp'; // we find out whether they can play when they play or say Go
      return;
    }
    if (meCanPlay(d)) {
      d.toPlay = 'me';
      return;
    }
    d.saidGo.me = true;
    d.events.push({ type: 'go', who: 'me', count: d.count });
  }
  // The other player is out of cards or has said Go: the same player keeps going if they can.
  if (player === 'me' ? meCanPlay(d) : d.oppLeft > 0) {
    d.toPlay = player;
    return;
  }
  awardGo(d, player);
}

function awardGo(d: Draft, player: Who): void {
  const allPlayed = d.myHand.length === 0 && d.oppLeft === 0;
  const reason: PegReason = { kind: allPlayed ? 'lastCard' : 'go', points: 1 };
  d.points[player] += 1;
  d.events.push({ type: 'goPoint', who: player, reason });
  resetCount(d, player);
}

function resetCount(d: Draft, lastPlayer: Who): void {
  const next = hasCards(d, other(lastPlayer)) ? other(lastPlayer) : hasCards(d, lastPlayer) ? lastPlayer : null;
  d.toPlay = next;
  if (next === null) return; // all cards played; leave the final count showing
  d.count = 0;
  d.sequence = [];
  d.saidGo = { me: false, opp: false };
  d.lastPlayer = null;
  d.events.push({ type: 'reset' });
}

/** I lay one of my cards. */
export function myPlay(s: PegAssistState, card: Card): PegAssistState {
  if (s.toPlay !== 'me') throw new Error('It isn’t your turn');
  if (!s.myHand.includes(card)) throw new Error('That card isn’t in your hand');
  if (s.count + card.value > 31) throw new Error('That card would take the count over 31');
  const d = draft(s);
  d.myHand = d.myHand.filter((c) => c !== card);
  lay(d, 'me', card);
  return finish(s, d);
}

/** The opponent lays a card. */
export function oppPlay(s: PegAssistState, card: Card): PegAssistState {
  if (s.toPlay !== 'opp' || s.oppLeft <= 0) throw new Error('It isn’t your opponent’s turn');
  if (s.count + card.value > 31) throw new Error('That card would take the count over 31');
  if (s.myCards.includes(card) || s.discards.includes(card) || card === s.starter || s.played.some((p) => p.card === card)) {
    throw new Error('That card has already been seen');
  }
  const d = draft(s);
  d.oppLeft -= 1;
  lay(d, 'opp', card);
  return finish(s, d);
}

/** The opponent says "Go": none of their cards fit under 31. */
export function oppGo(s: PegAssistState): PegAssistState {
  if (!oppCanSayGo(s)) throw new Error('Your opponent can still play at this count');
  const d = draft(s);
  d.saidGo.opp = true;
  d.events.push({ type: 'go', who: 'opp', count: d.count });
  const last = d.lastPlayer ?? 'me';
  if (last === 'me' && !d.saidGo.me && meCanPlay(d)) {
    d.toPlay = 'me';
  } else {
    awardGo(d, last);
  }
  return finish(s, d);
}

/** What I know, in the form the pegging AI expects. */
export function assistView(s: PegAssistState, myScore = 0, oppScore = 0): PegView {
  return {
    isDealer: s.iAmDealer,
    hand: s.myHand,
    kept: s.myCards,
    discards: s.discards,
    starter: s.starter,
    count: s.count,
    sequence: s.sequence,
    played: s.played.map((p) => ({ mine: p.who === 'me', card: p.card })),
    oppGoCounts: s.events.flatMap((e) => (e.type === 'go' && e.who === 'opp' ? [e.count] : [])),
    oppCardsLeft: s.oppLeft,
    iPlayedLast: s.lastPlayer === 'me' && s.sequence.length > 0,
    myScore,
    oppScore,
    target: 121,
  };
}
