// A fast pegging playout on ranks, used to simulate the rest of a deal (endgame discards, statistics).
// Both players take the most points available each turn (ties broken at random).
import type { Rng } from '../core/rng.ts';
import { pegGainRanks } from './pegSearch.ts';

export interface PlayoutResult {
  /** Pegging points scored, stopping as soon as someone reaches their `need`. */
  readonly p0: number;
  readonly p1: number;
  /** 0 or 1 if that player reached their `need`, otherwise −1. */
  readonly winner: number;
}

const valueOf = (rank: number) => (rank > 10 ? 10 : rank);

export function greedyPlayout(h0: readonly number[], h1: readonly number[], first: number, need0: number, need1: number, rng: Rng): PlayoutResult {
  const hands = [h0, h1];
  const masks = [(1 << h0.length) - 1, (1 << h1.length) - 1];
  const pts = [0, 0];
  const need = [need0, need1];
  const seq = new Int8Array(16);
  let len = 0;
  let count = 0;
  let turn = first;
  let last = -1;

  const legal = (p: number) => {
    for (let i = 0; i < hands[p].length; i++) if (masks[p] & (1 << i) && count + valueOf(hands[p][i]) <= 31) return true;
    return false;
  };

  while (masks[0] !== 0 || masks[1] !== 0) {
    if (!legal(turn)) {
      const other = 1 - turn;
      if (legal(other)) {
        turn = other;
        continue;
      }
      pts[last] += 1; // the go
      if (pts[last] >= need[last]) return { p0: pts[0], p1: pts[1], winner: last };
      count = 0;
      len = 0;
      turn = masks[1 - last] !== 0 ? 1 - last : last;
      continue;
    }
    const hand = hands[turn];
    let bestI = -1;
    let bestGain = -1;
    let ties = 0;
    for (let i = 0; i < hand.length; i++) {
      if (!(masks[turn] & (1 << i))) continue;
      const nc = count + valueOf(hand[i]);
      if (nc > 31) continue;
      const g = pegGainRanks(seq, len, hand[i], nc);
      if (g > bestGain) {
        bestGain = g;
        bestI = i;
        ties = 1;
      } else if (g === bestGain && rng() * ++ties < 1) {
        bestI = i;
      }
    }
    const r = hand[bestI];
    masks[turn] &= ~(1 << bestI);
    count += valueOf(r);
    seq[len++] = r;
    let gain = bestGain;
    const lastCard = masks[0] === 0 && masks[1] === 0;
    if (lastCard && count !== 31) gain += 1;
    pts[turn] += gain;
    if (pts[turn] >= need[turn]) return { p0: pts[0], p1: pts[1], winner: turn };
    last = turn;
    if (count === 31) {
      count = 0;
      len = 0;
      turn = masks[1 - turn] !== 0 ? 1 - turn : turn;
    } else {
      turn = 1 - turn;
    }
  }
  return { p0: pts[0], p1: pts[1], winner: -1 };
}
