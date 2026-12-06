// Counting a hand or crib in the show, with every scoring combination listed.
// Rules: docs/cribbage-rules.md, section 5. This is the reference implementation;
// fastScore.ts is a table-driven version for the AI that is tested against it.
import { combinations } from '../../shared/combinations.ts';
import { type Card, JACK, assertNoDuplicates } from './cards.ts';

export type ScoreKind = 'fifteen' | 'pair' | 'run' | 'flush' | 'nobs';

/** One scoring combination, e.g. a single fifteen or a single run. */
export interface ScoreItem {
  readonly kind: ScoreKind;
  readonly cards: readonly Card[];
  readonly points: number;
}

export interface ShowScore {
  readonly total: number;
  readonly items: readonly ScoreItem[];
  readonly subtotals: Readonly<Record<ScoreKind, number>>;
}

export interface ShowOptions {
  /** The crib only scores a flush when all 5 cards (including the starter) match. */
  readonly isCrib?: boolean;
}

export const SCORE_KINDS: readonly ScoreKind[] = ['fifteen', 'pair', 'run', 'flush', 'nobs'];

/** Score 4 hand (or crib) cards plus the starter. */
export function scoreShow(hand: readonly Card[], starter: Card, { isCrib = false }: ShowOptions = {}): ShowScore {
  if (hand.length !== 4) throw new Error(`A hand or crib has 4 cards, got ${hand.length}`);
  const all = [...hand, starter];
  assertNoDuplicates(all);

  // Sorting by rank makes every listed combination read low-to-high.
  const sorted = [...all].sort((a, b) => a.rank - b.rank);
  const items = [
    ...fifteens(sorted),
    ...pairs(sorted),
    ...runs(sorted),
    ...flush(hand, starter, isCrib),
    ...nobs(hand, starter),
  ];

  const subtotals: Record<ScoreKind, number> = { fifteen: 0, pair: 0, run: 0, flush: 0, nobs: 0 };
  for (const item of items) subtotals[item.kind] += item.points;
  const total = items.reduce((sum, item) => sum + item.points, 0);

  return { total, items, subtotals };
}

/** Points from fifteens, pairs and runs only. These depend on ranks alone, never suits. */
export function rankPatternPoints(cards: readonly Card[]): number {
  return [...fifteens(cards), ...pairs(cards), ...runs(cards)].reduce((sum, item) => sum + item.points, 0);
}

/** True when the cards are all different ranks that form an unbroken sequence (any order). */
export function isRun(cards: readonly Card[]): boolean {
  const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
  return ranks.every((rank, i) => i === 0 || rank === ranks[i - 1] + 1);
}

function fifteens(cards: readonly Card[]): ScoreItem[] {
  const items: ScoreItem[] = [];
  for (let size = 2; size <= cards.length; size++) {
    for (const combo of combinations(cards, size)) {
      if (combo.reduce((sum, c) => sum + c.value, 0) === 15) {
        items.push({ kind: 'fifteen', cards: combo, points: 2 });
      }
    }
  }
  return items;
}

function pairs(cards: readonly Card[]): ScoreItem[] {
  return combinations(cards, 2)
    .filter(([a, b]) => a.rank === b.rank)
    .map((combo) => ({ kind: 'pair', cards: combo, points: 2 }));
}

/** Only the longest runs count, but every distinct run of that length does (double runs). */
function runs(cards: readonly Card[]): ScoreItem[] {
  for (let length = cards.length; length >= 3; length--) {
    const found = combinations(cards, length).filter(isRun);
    if (found.length > 0) return found.map((combo) => ({ kind: 'run', cards: combo, points: length }));
  }
  return [];
}

function flush(hand: readonly Card[], starter: Card, isCrib: boolean): ScoreItem[] {
  const suit = hand[0].suit;
  if (!hand.every((c) => c.suit === suit)) return [];
  if (starter.suit === suit) return [{ kind: 'flush', cards: [...hand, starter], points: 5 }];
  return isCrib ? [] : [{ kind: 'flush', cards: [...hand], points: 4 }];
}

/** A Jack in the hand (not the starter) matching the starter's suit. */
function nobs(hand: readonly Card[], starter: Card): ScoreItem[] {
  const jack = hand.find((c) => c.rank === JACK && c.suit === starter.suit);
  return jack ? [{ kind: 'nobs', cards: [jack], points: 1 }] : [];
}
