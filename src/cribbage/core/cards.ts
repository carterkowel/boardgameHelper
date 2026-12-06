export type Suit = 'S' | 'H' | 'D' | 'C';

/**
 * A playing card. Every card is one of the 52 shared objects in DECK,
 * so two cards are the same card exactly when `a === b`.
 */
export interface Card {
  /** 0–51, equal to (rank − 1) × 4 + suit index. */
  readonly id: number;
  /** 1 (Ace) to 13 (King). Jack = 11, Queen = 12. */
  readonly rank: number;
  readonly suit: Suit;
  /** Value for adding to 15 and 31: Ace = 1, face cards = 10. */
  readonly value: number;
}

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
export const JACK = 11;

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const RANK_LABELS: readonly string[] = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_NAMES: readonly string[] = ['', 'Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
const SUIT_INDEX: Record<Suit, number> = { S: 0, H: 1, D: 2, C: 3 };

/** The 52 cards, indexed by id. */
export const DECK: readonly Card[] = Object.freeze(
  Array.from({ length: 52 }, (_, id) => {
    const rank = (id >> 2) + 1;
    return Object.freeze({ id, rank, suit: SUITS[id & 3], value: Math.min(rank, 10) });
  }),
);

export function cardOf(rank: number, suit: Suit): Card {
  if (!Number.isInteger(rank) || rank < 1 || rank > 13) throw new Error(`Bad rank ${rank}`);
  return DECK[(rank - 1) * 4 + SUIT_INDEX[suit]];
}

/** Value used when adding to 15 or 31: A = 1, face cards = 10. */
export function cardValue(card: Card): number {
  return card.value;
}

export function isRedSuit(suit: Suit): boolean {
  return suit === 'H' || suit === 'D';
}

export function sameCard(a: Card, b: Card): boolean {
  return a.id === b.id;
}

/** Short label, e.g. "10♥". */
export function cardLabel(card: Card): string {
  return RANK_LABELS[card.rank] + SUIT_SYMBOL[card.suit];
}

/** Spoken name, e.g. "Jack of diamonds". */
export function cardName(card: Card): string {
  return `${RANK_NAMES[card.rank]} of ${SUIT_NAME[card.suit]}`;
}

export function rankName(rank: number): string {
  return RANK_NAMES[rank];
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
  return cardOf(rank, SUIT_FROM_CHAR[match[2]]);
}

/** Parse a space- or comma-separated list of cards, e.g. "5h 5c 5s jd". */
export function parseCards(text: string): Card[] {
  return text.split(/[\s,]+/).filter(Boolean).map(parseCard);
}

export function fullDeck(): Card[] {
  return DECK.slice();
}

/** Cards sorted low to high by rank, then suit. */
export function sortCards(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => a.id - b.id);
}

/** All cards not in `exclude`. */
export function remainingCards(exclude: readonly Card[]): Card[] {
  const out: Card[] = [];
  const taken = new Uint8Array(52);
  for (const c of exclude) taken[c.id] = 1;
  for (const c of DECK) if (!taken[c.id]) out.push(c);
  return out;
}

export function assertNoDuplicates(cards: readonly Card[]): void {
  const seen = new Uint8Array(52);
  for (const card of cards) {
    if (seen[card.id]) throw new Error(`${cardLabel(card)} appears twice`);
    seen[card.id] = 1;
  }
}
