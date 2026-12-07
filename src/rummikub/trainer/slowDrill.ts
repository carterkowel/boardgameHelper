// "Play it slow?": positions where playing it slow puts down fewer tiles than playing the most, each played out
// many times both ways by scripts/build-slow-drill.ts. The positions are in data/slowPositions.ts, loaded only
// when the drill opens.
import { type Rng, randomInt } from '../../cribbage/core/rng.ts';
import type { StrategyKey } from '../ai/bots.ts';
import { type GameState, HOUSE_RULES } from '../core/game.ts';
import { TILES, type Tile } from '../core/tiles.ts';
import { humanPlay, positionOf } from '../play/session.ts';
import type { Explanation } from '../solver/explain.ts';

export interface SlowPosition {
  readonly players: number;
  /** The slow strategy: the one that won most often with this many players. */
  readonly slow: StrategyKey;
  /** Tile ids. */
  readonly table: readonly (readonly number[])[];
  readonly rack: readonly number[];
  /** The other players' rack sizes and whether they've melded, in turn order after you. */
  readonly others: readonly number[];
  readonly othersMelded: readonly boolean[];
  /** Tiles left in the pool. */
  readonly pool: number;
  /** What playing the most and playing it slow put down (none: draw). */
  readonly mostPlayed: readonly number[];
  readonly slowPlayed: readonly number[];
  /** How many times the rest of the game was played out each way, and your share of wins each way. */
  readonly playouts: number;
  readonly mostWinRate: number;
  readonly slowWinRate: number;
}

export interface SlowChallenge {
  readonly kind: 'slow';
  readonly position: SlowPosition;
  /** The position as a game state where it's your turn (the other racks are stand-ins of the right size). */
  readonly state: GameState;
  readonly most: Explanation;
  /** Null: playing it slow means drawing a tile. */
  readonly slow: Explanation | null;
}

export type SlowAnswer = 'most' | 'slow';

const tileOf = (id: number): Tile => TILES[id];

function explain(state: GameState, ids: readonly number[]): Explanation {
  const play = humanPlay(state, ids.map(tileOf));
  if (!play.ok) throw new Error(`A drill position's play doesn't work: ${play.problem}`);
  return play.explanation;
}

export function slowChallengeFrom(position: SlowPosition): SlowChallenge {
  const rack = position.rack.map(tileOf);
  const table = position.table.map((set) => set.map(tileOf));
  const state = positionOf(rack, table, true, position.players, HOUSE_RULES, Math.min(...position.others));
  return {
    kind: 'slow',
    position,
    state,
    most: explain(state, position.mostPlayed),
    slow: position.slowPlayed.length ? explain(state, position.slowPlayed) : null,
  };
}

/** A random position, preferring your usual number of players when there are positions for it. */
export function slowChallenge(rng: Rng, positions: readonly SlowPosition[], players?: number): SlowChallenge {
  const yours = positions.filter((p) => p.players === players);
  const from = yours.length ? yours : positions;
  return slowChallengeFrom(from[randomInt(from.length, rng)]);
}

/** The answer that won more often when the game was played out. */
export const bestAnswer = (p: SlowPosition): SlowAnswer => (p.slowWinRate > p.mostWinRate ? 'slow' : 'most');
