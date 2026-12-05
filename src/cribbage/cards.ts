export type Suit = 'S' | 'H' | 'D' | 'C';

/** A playing card. `rank` is 1 (Ace) to 13 (King); Jack = 11, Queen = 12. */
export interface Card {
  readonly rank: number;
  readonly suit: Suit;
}

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
export const JACK = 11;

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const RANK_LABELS: readonly string[] = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_NAMES: readonly string[] = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];

/** Value used when adding to 15 or 31: A = 1, face cards = 10. */
export function cardValue(card: Card): number {
  return Math.min(card.rank, 10);
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

export function sameCard(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

/** Short label, e.g. "10♥". */
export function cardLabel(card: Card): string {
  return RANK_LABELS[card.rank] + SUIT_SYMBOL[card.suit];
}

/** Spoken name, e.g. "Jack of diamonds". */
export function cardName(card: Card): string {
  return `${RANK_NAMES[card.rank]} of ${SUIT_NAME[card.suit]}`;
}

const SUIT_FROM_CHAR: Record<string, Suit> = {
  S: 'S', H: 'H', D: 'D', C: 'C',
  '♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C',
};

/** Parse text like "5h", "10S", "TS", "Jd" or "A♠" into a card. */
export function parseCard(text: string): Card {
  const match = text.trim().toUpperCase().match(/^(10|[2-9TAJQK])([SHDC♠♥♦♣])$/u);
  if (!match) throw new Error(`Can't read card "${text}"`);
  const rank = RANK_LABELS.indexOf(match[1] === 'T' ? '10' : match[1]);
  return { rank, suit: SUIT_FROM_CHAR[match[2]] };
}

/** Parse a space- or comma-separated list of cards, e.g. "5h 5c 5s jd". */
export function parseCards(text: string): Card[] {
  return text.split(/[\s,]+/).filter(Boolean).map(parseCard);
}

export function fullDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}
