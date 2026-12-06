// Chance of winning from any score (2 players, to 121).
//
// One deal is modelled in the order points really arrive:
//   1. pegging: both players' pegging points (the dealer's his-heels 2 is lumped in here),
//   2. the non-dealer counts their hand,
//   3. the dealer counts their hand and crib.
// The game stops as soon as someone reaches 121. The per-deal point distributions come from
// simulated games between strong players (see scripts/build-tables.ts); the stages are treated as
// independent of each other. W(pone, dealer) is then solved exactly for every score pair, working
// back from the highest totals (every deal scores at least 1 point: the last card).
import { DEAL_DISTRIBUTIONS } from '../data/dealDistributions.ts';

export interface DealDistributions {
  /** Largest pegging total stored per player. */
  readonly maxPeg: number;
  /** Count of deals with pegging (non-dealer = i, dealer = j), at index i * (maxPeg + 1) + j. */
  readonly pegJoint: readonly number[];
  /** Count of deals by the non-dealer's hand score (0–29). */
  readonly poneHand: readonly number[];
  /** Count of deals by the dealer's hand + crib score. */
  readonly dealerShow: readonly number[];
}

const TARGET = 121;
let table: Float64Array | null = null;

/** Probability that the non-dealer of the coming deal wins, with these scores. */
export function winProbabilityAsPone(poneScore: number, dealerScore: number): number {
  if (poneScore >= TARGET) return 1;
  if (dealerScore >= TARGET) return 0;
  const t = table ?? (table = solve(DEAL_DISTRIBUTIONS ?? roughDistributions()));
  return t[poneScore * TARGET + dealerScore];
}

/** Probability that I win. `iDealNext`: whether I deal the coming hand. */
export function winProbability(myScore: number, oppScore: number, iDealNext: boolean): number {
  return iDealNext ? 1 - winProbabilityAsPone(oppScore, myScore) : winProbabilityAsPone(myScore, oppScore);
}

/** For tests: solve with specific distributions. */
export function solveWinTable(dist: DealDistributions): Float64Array {
  return solve(dist);
}

function normalize(counts: readonly number[]): Float64Array {
  const total = counts.reduce((a, b) => a + b, 0);
  return Float64Array.from(counts, (c) => c / total);
}

function solve(dist: DealDistributions): Float64Array {
  const T = TARGET;
  const size = dist.maxPeg + 1;
  const peg = normalize(dist.pegJoint);
  const ph = normalize(dist.poneHand);
  const dc = normalize(dist.dealerShow);
  const pegCells: { pp: number; dp: number; p: number }[] = [];
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      const p = peg[i * size + j];
      if (p > 0) pegCells.push({ pp: i, dp: j, p });
    }
  }
  if (peg[0] > 0) throw new Error('A deal always scores at least the last-card point');

  const W = new Float64Array(T * T); // non-dealer's win chance at the start of a deal
  const B = new Float64Array(T * T); // ... after pegging, before the non-dealer counts
  const C = new Float64Array(T * T); // ... after the non-dealer counts, before the dealer counts

  for (let total = 2 * (T - 1); total >= 0; total--) {
    const xFrom = Math.max(0, total - (T - 1));
    const xTo = Math.min(T - 1, total);
    for (let x = xFrom; x <= xTo; x++) {
      const y = total - x;
      let w = 0;
      for (const { pp, dp, p } of pegCells) {
        const nx = x + pp;
        const ny = y + dp;
        if (nx >= T && ny >= T) w += 0.5 * p; // both peg out this deal: call it even
        else if (nx >= T) w += p;
        else if (ny < T) w += p * B[nx * T + ny];
      }
      W[x * T + y] = w;
    }
    for (let x = xFrom; x <= xTo; x++) {
      const y = total - x;
      let c = 0;
      for (let k = 0; k < dc.length; k++) {
        if (dc[k] === 0) continue;
        const ny = y + k;
        if (ny < T) c += dc[k] * (1 - W[ny * T + x]); // next deal: the old dealer is the non-dealer
      }
      C[x * T + y] = c;
    }
    for (let x = xFrom; x <= xTo; x++) {
      const y = total - x;
      let b = 0;
      for (let k = 0; k < ph.length; k++) {
        if (ph[k] === 0) continue;
        const nx = x + k;
        b += ph[k] * (nx >= T ? 1 : C[nx * T + y]);
      }
      B[x * T + y] = b;
    }
  }
  return W;
}

/** Rough per-deal distributions, used only until real ones are generated. */
function roughDistributions(): DealDistributions {
  const maxPeg = 20;
  const pois = (mean: number, n: number) => {
    const out: number[] = [];
    let p = Math.exp(-mean);
    for (let k = 0; k < n; k++) {
      out.push(p);
      p *= mean / (k + 1);
    }
    return out;
  };
  const pone = pois(2.5, maxPeg + 1);
  const dealer = pois(4, maxPeg + 1);
  const pegJoint: number[] = [];
  for (let i = 0; i <= maxPeg; i++) for (let j = 0; j <= maxPeg; j++) pegJoint.push(i + j === 0 ? 0 : pone[i] * dealer[j]);
  return { maxPeg, pegJoint, poneHand: pois(8, 30), dealerShow: pois(12.5, 59) };
}
