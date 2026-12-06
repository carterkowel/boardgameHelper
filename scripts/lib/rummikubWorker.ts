// Worker thread for the Rummikub statistics. Each message is one job; the reply is its result.
import { parentPort } from 'node:worker_threads';
import { createRng, shuffled } from '../../src/cribbage/core/rng.ts';
import { type StrategyKey, chooseMove } from '../../src/rummikub/ai/bots.ts';
import { DEFAULT_RULES, applyMove, newGame } from '../../src/rummikub/core/game.ts';
import { RACK_SIZE, TILES, countsOf } from '../../src/rummikub/core/tiles.ts';
import { bestMeldPoints } from '../../src/rummikub/solver/meld.ts';

export const MAX_ROUNDS = 40;
export const POINT_BUCKETS = 21; // 0–4, 5–9, ..., 100 and up

export type Job =
  | { type: 'games'; players: number; hero: StrategyKey; count: number; seed: number }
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
}

export interface OpeningsResult {
  racks: number;
  canMeld: number;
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
  };
  for (let g = 0; g < count; g++) {
    const heroSeat = g % players;
    const strategies = Array.from({ length: players }, (_, p): StrategyKey => (p === heroSeat ? hero : 'most'));
    let state = newGame({ ...DEFAULT_RULES, players }, (job.seed + g * 7919) >>> 0, 0);
    const jokers = state.racks.map((rack) => rack.filter((t) => t.joker).length);
    while (!state.result) state = applyMove(state, chooseMove(state, strategies[state.turn]));
    const { winners, reason } = state.result;
    const share = 1 / winners.length;
    out.games++;
    if (winners.includes(heroSeat)) out.heroWins += share;
    if (winners.includes(0)) out.firstWins += share;
    if (reason === 'blocked') out.blocked++;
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

function openings(job: Extract<Job, { type: 'openings' }>): OpeningsResult {
  const rng = createRng(job.seed);
  const out: OpeningsResult = { racks: 0, canMeld: 0, points: new Array<number>(POINT_BUCKETS).fill(0) };
  for (let i = 0; i < job.count; i++) {
    const rack = shuffled(TILES, rng).slice(0, RACK_SIZE);
    const points = bestMeldPoints(countsOf(rack));
    out.racks++;
    if (points >= DEFAULT_RULES.meldPoints) out.canMeld++;
    out.points[Math.min(POINT_BUCKETS - 1, Math.floor(points / 5))]++;
  }
  return out;
}

// (Only when running as a worker: the main script imports the constants above too.)
parentPort?.on('message', (job: Job) => {
  parentPort!.postMessage(job.type === 'games' ? playGames(job) : openings(job));
});
