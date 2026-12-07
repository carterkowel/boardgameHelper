// Worker thread for the "Play it slow?" drill. Each job plays a game between computer players that play the
// most, stops at a position where playing it slow would put down fewer tiles than playing the most, and then
// plays the rest of the game out many times both ways.
import { parentPort } from 'node:worker_threads';
import { createRng, randomInt, shuffled } from '../../src/cribbage/core/rng.ts';
import { type StrategyKey, chooseMove } from '../../src/rummikub/ai/bots.ts';
import { DEFAULT_RULES, type GameState, type Move, applyMove, newGame } from '../../src/rummikub/core/game.ts';
import type { Tile } from '../../src/rummikub/core/tiles.ts';

export interface SlowJob {
  readonly players: number;
  /** The slow strategy: the best one for this many players. */
  readonly slow: StrategyKey;
  readonly seed: number;
  /** At most this many pairs of playouts. */
  readonly maxPairs: number;
  /** Only this answer is still wanted: stop early when the other one is clearly winning. */
  readonly wanted?: 'slow' | 'most';
}

export interface SlowResult {
  readonly players: number;
  readonly slow: StrategyKey;
  readonly seed: number;
  readonly table: number[][];
  readonly rack: number[];
  /** The other players' rack sizes and whether they've melded, in turn order after you. */
  readonly others: number[];
  readonly othersMelded: boolean[];
  readonly pool: number;
  /** Tiles each way puts down (none: it draws). */
  readonly mostPlayed: number[];
  readonly slowPlayed: number[];
  readonly pairs: number;
  /** Your wins (ties split) when playing the most now, and when playing it slow now. */
  readonly mostWins: number;
  readonly slowWins: number;
  /** Sum of the squared per-pair differences, for the standard error. */
  readonly diffSquares: number;
}

const playedBy = (state: GameState, move: Move): Tile[] => {
  if (move.type !== 'play') return [];
  const before = new Set(state.table.flat());
  return move.table.flat().filter((t) => !before.has(t));
};

/** A position from a game between players that play the most, where the slow strategy plays at least 2 fewer tiles. */
function findPosition(job: SlowJob): { state: GameState; most: Move; slow: Move } | null {
  const rng = createRng(job.seed);
  const { players } = job;
  let state = newGame({ ...DEFAULT_RULES, players }, job.seed, randomInt(players, rng));
  const from = 2 * players + randomInt(6 * players, rng);
  for (let turn = 0; turn < 400 && !state.result; turn++) {
    const most = chooseMove(state, 'most');
    if (turn >= from && state.melded[state.turn] && most.type === 'play') {
      const all = playedBy(state, most).length;
      if (all >= 2 && all < state.racks[state.turn].length) {
        const slow = chooseMove(state, job.slow);
        if (playedBy(state, slow).length <= all - 2) return { state, most, slow };
      }
    }
    state = applyMove(state, most);
  }
  return null;
}

/** The same position with the tiles you can't see (the other racks and the pool) shuffled. */
function reshuffled(state: GameState, rng: () => number): GameState {
  const me = state.turn;
  const unseen = shuffled([...state.pool, ...state.racks.filter((_, p) => p !== me).flat()], rng);
  let next = 0;
  const racks = state.racks.map((rack, p) => {
    if (p === me) return rack;
    const dealt = unseen.slice(next, next + rack.length);
    next += rack.length;
    return dealt;
  });
  return { ...state, racks, pool: unseen.slice(next) };
}

/** Your share of the win when you make `first` now, then play `slow`, and everyone else plays the most. */
function playOut(start: GameState, first: Move, slow: StrategyKey): number {
  const me = start.turn;
  let state = applyMove(start, first);
  for (let turn = 0; turn < 2000 && !state.result; turn++) state = applyMove(state, chooseMove(state, state.turn === me ? slow : 'most'));
  const winners = state.result?.winners ?? [];
  return winners.includes(me) ? 1 / winners.length : 0;
}

function evaluate(job: SlowJob): SlowResult | null {
  const found = findPosition(job);
  if (!found) return null;
  const { state, most, slow } = found;
  let pairs = 0;
  let mostWins = 0;
  let slowWins = 0;
  let diffSquares = 0;
  while (pairs < job.maxPairs) {
    for (let i = 0; i < 100; i++, pairs++) {
      // Both ways see the same shuffle, so the difference between them isn't down to the tiles.
      const world = reshuffled(state, createRng((job.seed ^ Math.imul(pairs + 1, 0x9e3779b1)) >>> 0));
      const a = playOut(world, most, job.slow);
      const b = playOut(world, slow, job.slow);
      mostWins += a;
      slowWins += b;
      diffSquares += (b - a) ** 2;
    }
    if (pairs < 400) continue;
    const diff = (slowWins - mostWins) / pairs;
    const se = Math.sqrt(Math.max(0, diffSquares / pairs - diff ** 2) / pairs);
    // Clearly one way, or clearly too close to call: no need to play on.
    if (Math.abs(diff) > 4.5 * se || Math.abs(diff) + 2 * se < 0.02) break;
    if ((job.wanted === 'most' && diff > 2 * se) || (job.wanted === 'slow' && diff < -2 * se)) break;
  }
  const me = state.turn;
  const order = Array.from({ length: job.players - 1 }, (_, i) => (me + 1 + i) % job.players);
  return {
    players: job.players,
    slow: job.slow,
    seed: job.seed,
    table: state.table.map((set) => set.map((t) => t.id)),
    rack: state.racks[me].map((t) => t.id),
    others: order.map((p) => state.racks[p].length),
    othersMelded: order.map((p) => state.melded[p]),
    pool: state.pool.length,
    mostPlayed: playedBy(state, most).map((t) => t.id),
    slowPlayed: playedBy(state, slow).map((t) => t.id),
    pairs,
    mostWins,
    slowWins,
    diffSquares,
  };
}

parentPort?.on('message', (job: SlowJob) => {
  parentPort!.postMessage(evaluate(job));
});
