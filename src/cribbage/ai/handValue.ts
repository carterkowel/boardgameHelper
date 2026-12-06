// Exact statistics for a kept hand: averaged over every card that could be cut as the starter.
import { type Card, DECK } from '../core/cards.ts';
import { showPoints } from '../core/fastScore.ts';

export interface HandStats {
  /** Expected show points. */
  readonly mean: number;
  /** probability[points] for points 0–29. */
  readonly distribution: readonly number[];
  readonly min: number;
  readonly max: number;
}

/**
 * Show points of `keep` (4 cards) over every possible starter.
 * `unavailable` are cards that can't be the starter (normally your whole dealt hand).
 */
export function handStats(keep: readonly Card[], unavailable: readonly Card[], isCrib = false): HandStats {
  const blocked = new Uint8Array(52);
  for (const c of unavailable) blocked[c.id] = 1;
  for (const c of keep) blocked[c.id] = 1;
  const counts = new Array<number>(30).fill(0);
  let total = 0;
  let n = 0;
  let min = 99;
  let max = 0;
  const [a, b, c, d] = keep;
  for (const starter of DECK) {
    if (blocked[starter.id]) continue;
    const pts = showPoints(a, b, c, d, starter, isCrib);
    counts[pts]++;
    total += pts;
    n++;
    if (pts < min) min = pts;
    if (pts > max) max = pts;
  }
  return { mean: total / n, distribution: counts.map((k) => k / n), min, max };
}

/** Expected show points only (faster than handStats when the distribution isn't needed). */
export function handMean(keep: readonly Card[], blocked: Uint8Array): number {
  const [a, b, c, d] = keep;
  let total = 0;
  let n = 0;
  for (let id = 0; id < 52; id++) {
    if (blocked[id]) continue;
    total += showPoints(a, b, c, d, DECK[id], false);
    n++;
  }
  return total / n;
}
