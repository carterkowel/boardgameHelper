// Ranking the ways to throw cards into the crib.
// Each option = exact expected hand points (over every starter)
//             ± expected crib points (from simulation tables: + if it's your crib, − if not)
//             + expected pegging edge (from simulation tables).
import { combinations } from '../../shared/combinations.ts';
import type { Card } from '../core/cards.ts';
import { DEALER_CRIB, PEG_DEALER, PEG_PONE, PONE_CRIB } from '../data/discardTables.ts';
import { handMean } from './handValue.ts';
import { keepIndex, pairIndex } from './keepIndex.ts';

export interface DiscardModel {
  /** Expected crib points by the two ranks the dealer throws (13×13). */
  readonly dealerCrib: readonly number[] | null;
  /** Expected crib points by the two ranks the non-dealer throws (13×13). */
  readonly poneCrib: readonly number[] | null;
  /** Relative pegging edge by keep index, when you are the dealer / non-dealer. */
  readonly pegDealer: readonly number[] | null;
  readonly pegPone: readonly number[] | null;
}

/** Only your own hand counts. */
export const HAND_ONLY_MODEL: DiscardModel = { dealerCrib: null, poneCrib: null, pegDealer: null, pegPone: null };
/** Hand plus crib. */
export const CRIB_MODEL: DiscardModel = { dealerCrib: DEALER_CRIB, poneCrib: PONE_CRIB, pegDealer: null, pegPone: null };
/** Hand, crib and pegging. */
export const FULL_MODEL: DiscardModel = { dealerCrib: DEALER_CRIB, poneCrib: PONE_CRIB, pegDealer: PEG_DEALER, pegPone: PEG_PONE };

export interface DiscardOption {
  readonly keep: readonly Card[];
  readonly discard: readonly Card[];
  /** Expected points in your hand. */
  readonly hand: number;
  /** Expected points in the crib (positive). Added if it's your crib, subtracted if it isn't. */
  readonly crib: number;
  /** Expected pegging edge compared with an average hand (your points minus your opponent's). */
  readonly peg: number;
  /** What the option is worth to you overall. */
  readonly net: number;
}

/** Every way to discard from `dealt`, best first. Works for 6 cards (throw 2) or 5 (throw 1). */
export function analyzeDiscards(dealt: readonly Card[], isDealer: boolean, model: DiscardModel = FULL_MODEL): DiscardOption[] {
  const throwCount = dealt.length - 4;
  if (throwCount < 1 || throwCount > 2) throw new Error(`Expected 5 or 6 cards, got ${dealt.length}`);
  const blocked = new Uint8Array(52);
  for (const c of dealt) blocked[c.id] = 1;

  const cribTable = isDealer ? model.dealerCrib : model.poneCrib;
  const pegTable = isDealer ? model.pegDealer : model.pegPone;

  const options: DiscardOption[] = combinations(dealt, throwCount).map((thrown) => {
    const keep = dealt.filter((c) => !thrown.includes(c));
    const hand = handMean(keep, blocked);
    const crib = throwCount === 2 && cribTable ? cribTable[pairIndex(thrown[0], thrown[1])] : 0;
    const peg = pegTable ? pegTable[keepIndex(keep)] : 0;
    const net = hand + (isDealer ? crib : -crib) + peg;
    return { keep, discard: thrown, hand, crib, peg, net };
  });
  return options.sort((a, b) => b.net - a.net);
}

export function hasCribTables(model: DiscardModel = FULL_MODEL): boolean {
  return model.dealerCrib !== null && model.poneCrib !== null;
}
