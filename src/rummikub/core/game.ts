// A game of Rummikub as pure state transitions: 14 tiles each, then on each turn a player either plays
// tiles to the table (their initial meld first) or draws one. The first to empty their rack wins. If the
// pool runs out, players who can't play pass, and once everyone has passed in a row the smallest rack wins.
import { createRng, shuffled } from '../../cribbage/core/rng.ts';
import { type TableSet, isValidSet, jokerReadings, meldValue } from './sets.ts';
import { RACK_SIZE, type Tile, TILES, rackTotal, tileCode } from './tiles.ts';

export interface RummikubRules {
  /** 2 to 4. */
  readonly players: number;
  /** Points the initial meld needs. */
  readonly meldPoints: number;
  /** Keep score: losers lose what's left on their racks, and the winner gains it. */
  readonly scoring: boolean;
  /** Whether a player may go on playing (adding to and rearranging the table) on the turn of their initial meld. */
  readonly playAfterMeld: boolean;
  /**
   * Whether jokers already on the table can be moved anywhere when rearranging. If not (the official rule), a
   * joker stays the tile it stands for until someone swaps that tile in from their rack; then it must be played
   * again that turn.
   */
  readonly freeJokers: boolean;
}

/** Your house rules: a 30-point meld, then play on that same turn, and jokers on the table move freely. */
export const DEFAULT_RULES: RummikubRules = { players: 4, meldPoints: 30, scoring: false, playAfterMeld: true, freeJokers: true };

/** The rules that change what may be played (not the number of players or scoring). */
export type TableRules = Pick<RummikubRules, 'meldPoints' | 'playAfterMeld' | 'freeJokers'>;

/** Your house rules for what may be played. */
export const HOUSE_RULES: TableRules = { meldPoints: 30, playAfterMeld: true, freeJokers: true };

export type PlayMove = {
  readonly type: 'play';
  /** The whole table after the play. */
  readonly table: readonly TableSet[];
  /** For a player who hasn't melded: the sets of their initial meld (also on the new table, or rearranged into it). */
  readonly meld?: readonly TableSet[];
};

/** A draw is a pass once the pool is empty. */
export type Move = { readonly type: 'draw' } | PlayMove;

export interface TurnRecord {
  readonly player: number;
  readonly action: 'play' | 'draw' | 'pass';
  /** Tiles played from the rack (0 for a draw or a pass). */
  readonly played: number;
  /** Whether this play was the player's initial meld. */
  readonly meld: boolean;
}

export interface GameResult {
  /** Usually one player; more only if the pool ran out and racks tied exactly. */
  readonly winners: readonly number[];
  /** 'out': a player emptied their rack. 'blocked': the pool ran out and everyone passed. */
  readonly reason: 'out' | 'blocked';
  /** What's left on each rack, added up (a joker counts 30). */
  readonly rackTotals: readonly number[];
  /** Points each player wins (+) or loses (−) for the game, when keeping score. */
  readonly scores: readonly number[];
}

export interface GameState {
  readonly rules: RummikubRules;
  readonly seed: number;
  readonly racks: readonly (readonly Tile[])[];
  readonly melded: readonly boolean[];
  readonly table: readonly TableSet[];
  /** Face-down tiles. Draws come off the end. */
  readonly pool: readonly Tile[];
  /** Whose turn it is (after the game ends: the last player to move). */
  readonly turn: number;
  /** Players who have passed in a row since the pool ran out. */
  readonly passes: number;
  readonly log: readonly TurnRecord[];
  readonly result: GameResult | null;
}

export function newGame(rules: RummikubRules, seed: number, firstPlayer = 0): GameState {
  if (rules.players < 2 || rules.players > 4) throw new Error('Rummikub is for 2 to 4 players');
  const tiles = shuffled(TILES, createRng(seed));
  const racks = Array.from({ length: rules.players }, (_, p) => tiles.slice(p * RACK_SIZE, (p + 1) * RACK_SIZE));
  return {
    rules,
    seed,
    racks,
    melded: racks.map(() => false),
    table: [],
    pool: tiles.slice(rules.players * RACK_SIZE),
    turn: firstPlayer,
    passes: 0,
    log: [],
    result: null,
  };
}

const names = (set: TableSet) => set.map(tileCode).join(' ');

/** Why a play isn't allowed, or null if it is. */
export function playProblem(state: GameState, move: PlayMove): string | null {
  if (state.result) return 'The game is over.';
  const player = state.turn;
  const before = new Set(state.table.flat());
  const after = move.table.flat();
  const afterSet = new Set(after);
  if (afterSet.size !== after.length) return 'A tile is on the table twice.';
  for (const tile of before) if (!afterSet.has(tile)) return 'Tiles on the table have to stay on the table.';
  const rack = new Set(state.racks[player]);
  const played = after.filter((t) => !before.has(t));
  if (played.some((t) => !rack.has(t))) return 'That tile isn’t on the rack.';
  if (played.length === 0) return 'Play at least one tile from the rack.';
  for (const set of move.table) if (!isValidSet(set)) return `${names(set)} isn’t a valid set.`;
  if (!state.melded[player]) {
    const meld = move.meld ?? [];
    const meldTiles = meld.flat();
    const playedSet = new Set(played);
    if (meldTiles.length === 0) return 'The first play has to start with an initial meld.';
    if (new Set(meldTiles).size !== meldTiles.length || meldTiles.some((t) => !playedSet.has(t))) {
      return 'The initial meld has to be made of tiles from the rack.';
    }
    const points = meldValue(meld);
    if (points === null) return 'The initial meld has to be valid sets.';
    if (points < state.rules.meldPoints) return `The initial meld needs ${state.rules.meldPoints} points; this is ${points}.`;
    if (!state.rules.playAfterMeld) {
      if (meldTiles.length !== played.length) return 'On the turn of your initial meld, you can only put down sets of your own.';
      const key = (set: TableSet) => set.map((t) => t.id).sort((a, b) => a - b).join(',');
      const after = new Set(move.table.map(key));
      if (state.table.some((set) => !after.has(key(set)))) return 'On the turn of your initial meld, the sets on the table stay as they are.';
    }
  }
  if (!state.rules.freeJokers) return jokerProblem(state.table, move.table, played);
  return null;
}

/**
 * With the swap-only joker rule: whether every joker that was on the table still stands for a tile it stood
 * for, or was swapped for such a tile played from the rack this turn. Null if so; otherwise the problem.
 */
export function jokerProblem(before: readonly TableSet[], after: readonly TableSet[], played: readonly Tile[]): string | null {
  const pinned: { joker: Tile; kinds: number[] }[] = [];
  for (const set of before) {
    const kinds = [...new Set(jokerReadings(set).flat())];
    for (const joker of set.filter((t) => t.joker)) pinned.push({ joker, kinds });
  }
  if (pinned.length === 0) return null;
  const setOf = new Map<Tile, number>();
  after.forEach((set, i) => set.forEach((t) => setOf.set(t, i)));
  const standing = new Map<Tile, number>();
  const used = new Set<Tile>();
  const fits = (): boolean => {
    for (const i of new Set([...standing.keys()].map((j) => setOf.get(j)!))) {
      // The set must be valid with each joker that stayed read as the tile it stands for.
      if (!isValidSet(after[i].map((t) => (standing.has(t) ? TILES[standing.get(t)! * 2] : t)))) return false;
    }
    return true;
  };
  const assign = (i: number): boolean => {
    if (i === pinned.length) return fits();
    const { joker, kinds } = pinned[i];
    for (const kind of kinds) {
      standing.set(joker, kind);
      if (assign(i + 1)) return true;
      standing.delete(joker);
      const swap = played.find((t) => !t.joker && t.kind === kind && !used.has(t));
      if (swap) {
        used.add(swap);
        if (assign(i + 1)) return true;
        used.delete(swap);
      }
    }
    return false;
  };
  return assign(0) ? null : 'A joker on the table can only be taken by swapping in the tile it stands for from your rack.';
}

export function applyMove(state: GameState, move: Move): GameState {
  if (state.result) throw new Error('The game is over');
  const player = state.turn;
  const next = (player + 1) % state.rules.players;
  if (move.type === 'draw') {
    if (state.pool.length === 0) {
      const passes = state.passes + 1;
      const passed: GameState = { ...state, turn: next, passes, log: [...state.log, { player, action: 'pass', played: 0, meld: false }] };
      return passes >= state.rules.players ? finish({ ...passed, turn: player }, 'blocked') : passed;
    }
    const tile = state.pool[state.pool.length - 1];
    return {
      ...state,
      racks: state.racks.map((rack, p) => (p === player ? [...rack, tile] : rack)),
      pool: state.pool.slice(0, -1),
      turn: next,
      log: [...state.log, { player, action: 'draw', played: 0, meld: false }],
    };
  }
  const problem = playProblem(state, move);
  if (problem) throw new Error(problem);
  const onTable = new Set(move.table.flat());
  const rack = state.racks[player].filter((t) => !onTable.has(t));
  const played: GameState = {
    ...state,
    racks: state.racks.map((r, p) => (p === player ? rack : r)),
    melded: state.melded.map((m, p) => m || p === player),
    table: move.table.map((set) => set.slice()),
    turn: next,
    passes: 0,
    log: [...state.log, { player, action: 'play', played: state.racks[player].length - rack.length, meld: !state.melded[player] }],
  };
  return rack.length === 0 ? finish({ ...played, turn: player }, 'out') : played;
}

function finish(state: GameState, reason: 'out' | 'blocked'): GameState {
  const totals = state.racks.map(rackTotal);
  let winners: number[];
  if (reason === 'out') {
    winners = [state.turn];
  } else {
    // The smallest rack total wins; on a tie, the fewest tiles.
    const lowest = Math.min(...totals);
    winners = totals.flatMap((t, p) => (t === lowest ? [p] : []));
    const fewest = Math.min(...winners.map((p) => state.racks[p].length));
    winners = winners.filter((p) => state.racks[p].length === fewest);
  }
  // Each loser loses what their rack is worth more than the winner's (an empty rack is worth 0).
  const winnerTotal = totals[winners[0]];
  const losses = totals.map((t, p) => (winners.includes(p) ? 0 : t - winnerTotal));
  const pot = losses.reduce((sum, n) => sum + n, 0);
  const scores = losses.map((loss, p) => (winners.includes(p) ? pot / winners.length : -loss));
  return { ...state, result: { winners, reason, rackTotals: totals, scores } };
}

/** Turns each player has had, counting draws and passes. */
export function turnsTaken(state: GameState): number[] {
  const turns = state.racks.map(() => 0);
  for (const record of state.log) turns[record.player]++;
  return turns;
}
