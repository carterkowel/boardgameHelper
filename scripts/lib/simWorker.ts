// Worker thread for the data scripts. Each message is one job; the reply is its result.
import { parentPort } from 'node:worker_threads';
import { type BotSpec, createSpecBot } from '../../src/cribbage/ai/bots.ts';
import { type DiscardModel, HAND_ONLY_MODEL, analyzeDiscards } from '../../src/cribbage/ai/discard.ts';
import { KEEP_RANKS } from '../../src/cribbage/ai/keepIndex.ts';
import { solvePegging } from '../../src/cribbage/ai/pegSearch.ts';
import { playDeal, playGame } from '../../src/cribbage/ai/simulate.ts';
import { pegViewOf } from '../../src/cribbage/ai/views.ts';
import { type Card, DECK, SUITS, cardOf } from '../../src/cribbage/core/cards.ts';
import { showPoints } from '../../src/cribbage/core/fastScore.ts';
import { discard, newGame, pegCard } from '../../src/cribbage/core/game.ts';
import { createRng, randomInt, sample, shuffled } from '../../src/cribbage/core/rng.ts';
import { rulesFor } from '../../src/cribbage/core/rules.ts';

export type Role = 'dealer' | 'pone';
export const MAX_PEG = 40;

export type Job =
  | { type: 'crib'; role: Role; r1: number; r2: number; samples: number; seed: number; dealerCrib: number[] | null; poneCrib: number[] | null }
  | { type: 'peg'; role: Role; keepIndices: number[]; samples: number; seed: number; dealerCrib: number[]; poneCrib: number[] }
  | { type: 'deals'; specs: [BotSpec, BotSpec]; count: number; seed: number }
  | { type: 'games'; specs: [BotSpec, BotSpec]; count: number; seed: number }
  | { type: 'leads'; count: number; seed: number; pegSamples: number };

export interface DealsResult {
  deals: number;
  sums: Record<'poneHand' | 'dealerHand' | 'crib' | 'ponePeg' | 'dealerPeg' | 'heels', number>;
  squares: Record<'poneHand' | 'dealerHand' | 'crib' | 'ponePeg' | 'dealerPeg' | 'heels', number>;
  pegJoint: number[];
  poneHandHist: number[];
  dealerShowHist: number[];
}

export interface GamesResult {
  games: number;
  wins: [number, number];
  skunks: [number, number];
  doubleSkunks: [number, number];
  firstDealerWins: number;
  deals: number;
}

export interface LeadsResult {
  /** By lead rank (index 1–13): sum of (non-dealer − dealer) pegging points, and how many times it was tried. */
  sum: number[];
  count: number[];
}

function modelOf(dealerCrib: number[] | null, poneCrib: number[] | null): DiscardModel {
  return dealerCrib && poneCrib ? { ...HAND_ONLY_MODEL, dealerCrib, poneCrib } : HAND_ONLY_MODEL;
}

/** Expected crib points when `role` throws ranks r1, r2 and the opponent discards using `oppModel`. */
function cribJob(job: Extract<Job, { type: 'crib' }>): number {
  const rng = createRng(job.seed);
  const oppModel = modelOf(job.dealerCrib, job.poneCrib);
  const oppIsDealer = job.role === 'pone';
  let total = 0;
  for (let m = 0; m < job.samples; m++) {
    const s1 = randomInt(4, rng);
    let s2 = randomInt(4, rng);
    if (job.r1 === job.r2) while (s2 === s1) s2 = randomInt(4, rng);
    const d1 = cardOf(job.r1, SUITS[s1]);
    const d2 = cardOf(job.r2, SUITS[s2]);
    const rest = DECK.filter((c) => c !== d1 && c !== d2);
    const drawn = sample(rest, 10, rng); // my other 4 cards, then the opponent's 6
    const opp6 = drawn.slice(4);
    const oppDiscard = analyzeDiscards(opp6, oppIsDealer, oppModel)[0].discard;
    const crib = [d1, d2, ...oppDiscard];
    const blocked = new Uint8Array(52);
    for (const c of [d1, d2, ...drawn]) blocked[c.id] = 1;
    let sum = 0;
    let n = 0;
    for (const starter of DECK) {
      if (blocked[starter.id]) continue;
      sum += showPoints(crib[0], crib[1], crib[2], crib[3], starter, true);
      n++;
    }
    total += sum / n;
  }
  return total / job.samples;
}

/** Perfect-information pegging edge (mine − opponent's) for each keep, against sensible opponent keeps. */
function pegJob(job: Extract<Job, { type: 'peg' }>): number[] {
  const rng = createRng(job.seed);
  const oppModel = modelOf(job.dealerCrib, job.poneCrib);
  const oppIsDealer = job.role === 'pone';
  const first = job.role === 'dealer' ? 1 : 0; // the non-dealer leads; I am player 0
  return job.keepIndices.map((index) => {
    const ranks = KEEP_RANKS[index];
    let total = 0;
    for (let m = 0; m < job.samples; m++) {
      const keep = suitsFor(ranks, rng);
      const rest = DECK.filter((c) => !keep.includes(c));
      const opp6 = sample(rest, 6, rng);
      const oppKeep = analyzeDiscards(opp6, oppIsDealer, oppModel)[0].keep;
      total += solvePegging(ranks, oppKeep.map((c) => c.rank), first);
    }
    return total / job.samples;
  });
}

/** Real cards for the given ranks, with random suits (repeated ranks get different suits). */
function suitsFor(ranks: readonly number[], rng: () => number): Card[] {
  const used = new Map<number, number[]>();
  return ranks.map((r) => {
    const taken = used.get(r) ?? [];
    const free = SUITS.map((_, i) => i).filter((i) => !taken.includes(i));
    const s = free[randomInt(free.length, rng)];
    used.set(r, [...taken, s]);
    return cardOf(r, SUITS[s]);
  });
}

function dealsJob(job: Extract<Job, { type: 'deals' }>): DealsResult {
  const bots = [createSpecBot(job.specs[0]), createSpecBot(job.specs[1])] as const;
  const keys = ['poneHand', 'dealerHand', 'crib', 'ponePeg', 'dealerPeg', 'heels'] as const;
  const zero = () => Object.fromEntries(keys.map((k) => [k, 0])) as DealsResult['sums'];
  const result: DealsResult = {
    deals: 0, sums: zero(), squares: zero(),
    pegJoint: new Array<number>((MAX_PEG + 1) ** 2).fill(0),
    poneHandHist: new Array<number>(30).fill(0),
    dealerShowHist: new Array<number>(59).fill(0),
  };
  for (let n = 0; n < job.count; n++) {
    const dealer = n % 2;
    const pone = 1 - dealer;
    const d = playDeal(bots, job.seed + n, dealer);
    const values = {
      poneHand: d.hand[pone], dealerHand: d.hand[dealer], crib: d.crib,
      ponePeg: d.peg[pone], dealerPeg: d.peg[dealer], heels: d.heels,
    };
    for (const k of keys) {
      result.sums[k] += values[k];
      result.squares[k] += values[k] ** 2;
    }
    const pp = Math.min(MAX_PEG, d.peg[pone]);
    const dp = Math.min(MAX_PEG, d.peg[dealer] + d.heels);
    result.pegJoint[pp * (MAX_PEG + 1) + dp]++;
    result.poneHandHist[d.hand[pone]]++;
    result.dealerShowHist[d.hand[dealer] + d.crib]++;
    result.deals++;
  }
  return result;
}

function gamesJob(job: Extract<Job, { type: 'games' }>): GamesResult {
  const bots = [createSpecBot(job.specs[0]), createSpecBot(job.specs[1])] as const;
  const r: GamesResult = { games: 0, wins: [0, 0], skunks: [0, 0], doubleSkunks: [0, 0], firstDealerWins: 0, deals: 0 };
  for (let n = 0; n < job.count; n++) {
    const firstDealer = n % 2;
    const record = playGame(bots, job.seed + n, firstDealer);
    const g = record.final;
    const w = g.winner!;
    const loser = g.scores[1 - w];
    r.games++;
    r.wins[w]++;
    if (loser < 61) r.doubleSkunks[w]++;
    else if (loser < 91) r.skunks[w]++;
    if (w === firstDealer) r.firstDealerWins++;
    r.deals += g.dealNumber;
  }
  return r;
}

/**
 * Which opening lead is best? Deal, let both players discard well, then try each card the non-dealer could
 * lead and play the rest of the round out with the Expert pegging method on both sides.
 */
function leadsJob(job: Extract<Job, { type: 'leads' }>): LeadsResult {
  const rng = createRng(job.seed);
  const discarder = createSpecBot({ discard: 'crib', peg: 'reply' });
  const pegger = createSpecBot({ discard: 'crib', peg: 'full', pegSamples: job.pegSamples });
  const rules = { ...rulesFor(2), target: 1_000_000 };
  const out: LeadsResult = { sum: new Array<number>(14).fill(0), count: new Array<number>(14).fill(0) };
  for (let n = 0; n < job.count; n++) {
    let g = newGame({ rules, firstDealer: 0, seed: job.seed + n });
    for (const p of [1, 0]) {
      g = discard(g, p, discarder.chooseDiscard({ isDealer: p === 0, hand: g.hands[p], myScore: 0, oppScore: 0, target: rules.target }, rng));
    }
    if (g.phase !== 'pegging') continue;
    const tried = new Set<number>();
    for (const lead of shuffled(g.hands[1], rng)) {
      if (tried.has(lead.rank)) continue;
      tried.add(lead.rank);
      let h = pegCard(g, lead);
      while (h.phase === 'pegging') {
        const p = h.peg!.toPlay;
        h = pegCard(h, pegger.choosePlay(pegViewOf(h, p), rng));
      }
      const points = h.peg!.points;
      out.sum[lead.rank] += points[1] - points[0];
      out.count[lead.rank]++;
    }
  }
  return out;
}

parentPort?.on('message', (job: Job) => {
  switch (job.type) {
    case 'crib': parentPort!.postMessage(cribJob(job)); break;
    case 'peg': parentPort!.postMessage(pegJob(job)); break;
    case 'deals': parentPort!.postMessage(dealsJob(job)); break;
    case 'games': parentPort!.postMessage(gamesJob(job)); break;
    case 'leads': parentPort!.postMessage(leadsJob(job)); break;
  }
});
