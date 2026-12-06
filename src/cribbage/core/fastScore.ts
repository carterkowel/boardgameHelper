// Table-driven show scoring for the AI, which scores millions of hands.
// Fifteens, pairs and runs depend only on the five ranks, so they are looked up in a
// table built once from the reference scorer; flush and nobs are checked directly.
import { type Card, SUITS, cardOf } from './cards.ts';
import { rankPatternPoints } from './scoring.ts';

let table: Uint8Array | null = null;

/** Index of five ranks sorted ascending, each 1–13. */
function rankKey(r0: number, r1: number, r2: number, r3: number, r4: number): number {
  return (((r0 * 14 + r1) * 14 + r2) * 14 + r3) * 14 + r4;
}

function buildTable(): Uint8Array {
  const t = new Uint8Array(14 ** 5);
  const ranks = [0, 0, 0, 0, 0];
  const fill = (pos: number, min: number): void => {
    if (pos === 5) {
      // Give repeated ranks different suits so the cards are real; suits don't affect these points.
      const seen = new Map<number, number>();
      const cards = ranks.map((r) => {
        const n = seen.get(r) ?? 0;
        seen.set(r, n + 1);
        return cardOf(r, SUITS[n]);
      });
      t[rankKey(ranks[0], ranks[1], ranks[2], ranks[3], ranks[4])] = rankPatternPoints(cards);
      return;
    }
    for (let r = min; r <= 13; r++) {
      let copies = 0;
      for (let i = 0; i < pos; i++) if (ranks[i] === r) copies++;
      if (copies === 4) continue;
      ranks[pos] = r;
      fill(pos + 1, r);
    }
  };
  fill(0, 1);
  return t;
}

/** Points from fifteens, pairs and runs for five ranks in any order. */
export function rankPoints(a: number, b: number, c: number, d: number, e: number): number {
  const t = table ?? (table = buildTable());
  let x: number;
  // Sorting network for five values.
  if (a > b) { x = a; a = b; b = x; }
  if (d > e) { x = d; d = e; e = x; }
  if (c > e) { x = c; c = e; e = x; }
  if (c > d) { x = c; c = d; d = x; }
  if (b > e) { x = b; b = e; e = x; }
  if (a > d) { x = a; a = d; d = x; }
  if (a > c) { x = a; a = c; c = x; }
  if (b > d) { x = b; b = d; d = x; }
  if (b > c) { x = b; b = c; c = x; }
  return t[rankKey(a, b, c, d, e)];
}

/** Show score of four cards plus the starter. Same result as scoreShow(...).total, much faster. */
export function showPoints(a: Card, b: Card, c: Card, d: Card, starter: Card, isCrib: boolean): number {
  let points = rankPoints(a.rank, b.rank, c.rank, d.rank, starter.rank);
  const suit = a.suit;
  if (b.suit === suit && c.suit === suit && d.suit === suit) {
    points += starter.suit === suit ? 5 : isCrib ? 0 : 4;
  }
  const s = starter.suit;
  if ((a.rank === 11 && a.suit === s) || (b.rank === 11 && b.suit === s)
    || (c.rank === 11 && c.suit === s) || (d.rank === 11 && d.suit === s)) {
    points += 1;
  }
  return points;
}

/** Convenience wrapper taking an array of 4 cards. */
export function showPointsOf(hand: readonly Card[], starter: Card, isCrib = false): number {
  return showPoints(hand[0], hand[1], hand[2], hand[3], starter, isCrib);
}
