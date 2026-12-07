// Worker thread for the Rummikub statistics. Each message is one job; the reply is its result.
import { parentPort } from 'node:worker_threads';
import { createRng, shuffled } from '../../src/cribbage/core/rng.ts';
import { type StrategyKey, chooseMove } from '../../src/rummikub/ai/bots.ts';
import { DEFAULT_RULES, applyMove, newGame } from '../../src/rummikub/core/game.ts';
import { KINDS, RACK_SIZE, TILES, type Tile, countsOf, numberOfKind } from '../../src/rummikub/core/tiles.ts';
import { arrange } from '../../src/rummikub/solver/arrange.ts';
import { bestMeldPoints, findMeld } from '../../src/rummikub/solver/meld.ts';

export const MAX_ROUNDS = 40;
export const POINT_BUCKETS = 21; // 0–4, 5–9, ..., 100 and up

export type Job =
  | { type: 'games'; players: number; hero: StrategyKey; count: number; seed: number; opponents?: StrategyKey; raceAt?: number }
  | { type: 'firstRounds'; players: number; count: number; seed: number }
  | { type: 'openings'; count: number; seed: number };

export interface GamesResult {
  games: number;
  /** Wins by the hero (who sits in a different seat each game), ties split. */
  heroWins: number;
  /** Games ending in each round (index = round, capped at MAX_ROUNDS). */
  rounds: number[];
  blocked: number;
  /** Wins by whoever went first (seat 0), ties split. */
  firstWins: number;
  /** Players dealt 0, 1, 2 jokers, and their wins. */
  jokerPlayers: number[];
  jokerWins: number[];
  /** Players making their initial meld in each round (index = round); the last entry is never. */
  meldRounds: number[];
  /** Games where the pool ran out before the game ended. */
  poolOut: number;
}

export interface FirstRoundsResult {
  deals: number;
  /** Deals where the player in each seat went out on their first turn (seat 0 goes first). */
  outBySeat: number[];
}

export interface OpeningsResult {
  racks: number;
  canMeld: number;
  /** Racks whose tiles all go down at once as an initial meld: out on the first turn. */
  canGoOut: number;
  points: number[];
}

function playGames(job: Extract<Job, { type: 'games' }>): GamesResult {
  const { players, hero, count } = job;
  const out: GamesResult = {
    games: 0,
    heroWins: 0,
    rounds: new Array<number>(MAX_ROUNDS + 1).fill(0),
    blocked: 0,
    firstWins: 0,
    jokerPlayers: [0, 0, 0],
    jokerWins: [0, 0, 0],
    meldRounds: new Array<number>(MAX_ROUNDS + 2).fill(0),
    poolOut: 0,
  };
  const tuning = { raceAt: job.raceAt };
  const opponents = job.opponents ?? 'most';
  for (let g = 0; g < count; g++) {
    const heroSeat = g % players;
    const strategies = Array.from({ length: players }, (_, p): StrategyKey => (p === heroSeat ? hero : opponents));
    let state = newGame({ ...DEFAULT_RULES, players }, (job.seed + g * 7919) >>> 0, 0);
    const jokers = state.racks.map((rack) => rack.filter((t) => t.joker).length);
    while (!state.result) state = applyMove(state, chooseMove(state, strategies[state.turn], tuning));
    const { winners, reason } = state.result;
    const share = 1 / winners.length;
    out.games++;
    if (winners.includes(heroSeat)) out.heroWins += share;
    if (winners.includes(0)) out.firstWins += share;
    if (reason === 'blocked') out.blocked++;
    // The last move is a play or a pass, never a draw, so an empty pool now ran out before the end.
    if (state.pool.length === 0) out.poolOut++;
    out.rounds[Math.min(MAX_ROUNDS, Math.ceil(state.log.length / players))]++;
    jokers.forEach((j, p) => {
      out.jokerPlayers[j]++;
      if (winners.includes(p)) out.jokerWins[j] += share;
    });
    const meldRound = new Array<number>(players).fill(MAX_ROUNDS + 1);
    state.log.forEach((record, i) => {
      if (record.meld) meldRound[record.player] = Math.min(MAX_ROUNDS, Math.floor(i / players) + 1);
    });
    for (const r of meldRound) out.meldRounds[r]++;
  }
  return out;
}

/** Only the first round of each deal, everyone playing the most: does anyone go out on their first turn? */
function firstRounds(job: Extract<Job, { type: 'firstRounds' }>): FirstRoundsResult {
  const out: FirstRoundsResult = { deals: 0, outBySeat: new Array<number>(job.players).fill(0) };
  for (let g = 0; g < job.count; g++) {
    let state = newGame({ ...DEFAULT_RULES, players: job.players }, (job.seed + g * 7919) >>> 0, 0);
    out.deals++;
    for (let turn = 0; turn < job.players; turn++) {
      const seat = state.turn;
      state = applyMove(state, chooseMove(state, 'most'));
      if (state.result) {
        out.outBySeat[seat]++;
        break;
      }
    }
  }
  return out;
}

const NO_TILES = new Uint8Array(KINDS + 1);

/** Whether every tile of a fresh rack goes down at once as a valid initial meld. */
function canGoOut(rack: readonly Tile[]): boolean {
  const counts = countsOf(rack);
  if (!arrange({ forced: counts, optional: NO_TILES })) return false;
  // Every tile fits into sets. Enough points without the jokers settles it; otherwise ask the meld search.
  let points = 0;
  for (let k = 0; k < KINDS; k++) points += counts[k] * numberOfKind(k);
  if (points >= DEFAULT_RULES.meldPoints) return true;
  return findMeld(counts, 'most', DEFAULT_RULES.meldPoints)?.tiles === rack.length;
}

function openings(job: Extract<Job, { type: 'openings' }>): OpeningsResult {
  const rng = createRng(job.seed);
  const out: OpeningsResult = { racks: 0, canMeld: 0, canGoOut: 0, points: new Array<number>(POINT_BUCKETS).fill(0) };
  for (let i = 0; i < job.count; i++) {
    const rack = shuffled(TILES, rng).slice(0, RACK_SIZE);
    const points = bestMeldPoints(countsOf(rack));
    out.racks++;
    if (points >= DEFAULT_RULES.meldPoints) {
      out.canMeld++;
      if (canGoOut(rack)) out.canGoOut++;
    }
    out.points[Math.min(POINT_BUCKETS - 1, Math.floor(points / 5))]++;
  }
  return out;
}

// (Only when running as a worker: the main script imports the constants above too.)
parentPort?.on('message', (job: Job) => {
  parentPort!.postMessage(job.type === 'games' ? playGames(job) : job.type === 'firstRounds' ? firstRounds(job) : openings(job));
});
