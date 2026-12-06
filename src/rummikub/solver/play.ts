// The best play from a rack, given the table: by default, the one that gets the most tiles down.
import { type Counts, JOKER_INDEX, KINDS } from '../core/tiles.ts';
import { type Arrangement, arrange } from './arrange.ts';
import { MELD_POINTS, type Meld, bestMeldPoints, findMeld, smallestMelds } from './meld.ts';

export interface PlayOptions {
  /** Whether the player has made their initial meld. */
  readonly melded: boolean;
  /** Points an initial meld needs (30). */
  readonly meldPoints?: number;
  /** Score for playing each tile, by kind (default 1 each), and for playing a joker (default 1). */
  readonly weights?: ArrayLike<number>;
  readonly jokerWeight?: number;
}

export interface Play {
  /** For a player who hadn't melded: the sets put down first, from their rack alone. */
  readonly meld: Meld | null;
  /** The whole table after the play. */
  readonly table: Arrangement;
  /** Rack tiles played (the meld's included), by kind (index 52: jokers). */
  readonly played: Counts;
  readonly playedCount: number;
  /** Score by the weights given: by default, the number of tiles played. */
  readonly score: number;
}

const add = (a: Counts, b: Counts) => a.map((n, k) => n + b[k]);
const subtract = (a: Counts, b: Counts) => a.map((n, k) => n - b[k]);
const total = (c: Counts) => c.reduce((sum, n) => sum + n, 0);

/**
 * The best play, or null if there's nothing worth playing (by the weights) and the player should draw.
 * Also null if the table tiles can't all be put in valid sets.
 */
export function bestPlay(table: Counts, rack: Counts, options: PlayOptions): Play | null {
  const { weights, jokerWeight } = options;
  const free = arrange({ forced: table, optional: rack, weights, jokerWeight });
  if (!free || free.placedCount === 0 || free.score <= 0) return null;
  if (options.melded) return { meld: null, table: free, played: free.placed, playedCount: free.placedCount, score: free.score };

  const meldPoints = options.meldPoints ?? MELD_POINTS;
  if (bestMeldPoints(rack) < meldPoints) return null;
  // If the tiles of the best play include a meld, put that down first and the rest follows.
  if (bestMeldPoints(free.placed) >= meldPoints) {
    const meld = findMeld(free.placed, 'most', meldPoints)!;
    return { meld, table: free, played: free.placed, playedCount: free.placedCount, score: free.score };
  }
  // Otherwise try melds that can't lose a set (any bigger meld is one of these plus sets that could be
  // played after it anyway), each followed by the best play on the table.
  const worth = (tiles: Counts) => {
    let score = 0;
    for (let k = 0; k < KINDS; k++) score += tiles[k] * (weights ? weights[k] : 1);
    return score + tiles[JOKER_INDEX] * (jokerWeight ?? 1);
  };
  const candidates = new Map<string, Counts>();
  for (const aim of ['fewest', 'most'] as const) {
    const meld = findMeld(rack, aim, meldPoints);
    if (meld) candidates.set(meld.arrangement.placed.join(','), meld.arrangement.placed);
  }
  for (const tiles of smallestMelds(rack, meldPoints)) candidates.set(tiles.join(','), tiles);
  let best: { meldTiles: Counts; after: Arrangement; score: number } | null = null;
  for (const meldTiles of candidates.values()) {
    const after = arrange({ forced: add(table, meldTiles), optional: subtract(rack, meldTiles), weights, jokerWeight });
    if (!after) continue;
    const score = worth(meldTiles) + after.score;
    if (!best || score > best.score) best = { meldTiles, after, score };
    // Nothing beats the best play without the meld rule.
    if (score >= free.score) break;
  }
  if (!best || best.score <= 0) return null;
  const meld = findMeld(best.meldTiles, 'most', meldPoints)!;
  const played = add(best.meldTiles, best.after.placed);
  return { meld, table: best.after, played, playedCount: total(played), score: best.score };
}
