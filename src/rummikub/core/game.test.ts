import { describe, expect, it } from 'vitest';
import { type StrategyKey, STRATEGIES, chooseMove } from '../ai/bots.ts';
import { type GameState, DEFAULT_RULES, applyMove, newGame, playProblem } from './game.ts';
import { isValidSet } from './sets.ts';
import { type Tile, TILE_COUNT, parseTiles } from './tiles.ts';

/** Every tile is somewhere, exactly once, and the table is valid. */
function checkState(state: GameState): void {
  const all = [...state.pool, ...state.table.flat(), ...state.racks.flat()];
  expect(all).toHaveLength(TILE_COUNT);
  expect(new Set(all).size).toBe(TILE_COUNT);
  for (const set of state.table) expect(isValidSet(set)).toBe(true);
}

function playOut(state: GameState, strategies: readonly StrategyKey[]): GameState {
  for (let turn = 0; !state.result; turn++) {
    if (turn > 2000) throw new Error('Game did not end');
    state = applyMove(state, chooseMove(state, strategies[state.turn]));
  }
  return state;
}

describe('a game of Rummikub', () => {
  it('deals 14 tiles each and leaves the rest in the pool', () => {
    const state = newGame({ ...DEFAULT_RULES, players: 3 }, 1);
    expect(state.racks.map((r) => r.length)).toEqual([14, 14, 14]);
    expect(state.pool).toHaveLength(106 - 42);
    checkState(state);
  });

  it('draws a tile, and passes once the pool is empty', () => {
    let state = newGame({ ...DEFAULT_RULES, players: 2 }, 2);
    state = applyMove(state, { type: 'draw' });
    expect(state.racks[0]).toHaveLength(15);
    expect(state.turn).toBe(1);
    state = { ...state, pool: [] };
    state = applyMove(state, { type: 'draw' });
    expect(state.log.at(-1)?.action).toBe('pass');
    expect(state.result).toBeNull();
    state = applyMove(state, { type: 'draw' });
    // Everyone has passed: the smallest rack wins.
    expect(state.result?.reason).toBe('blocked');
  });

  it('checks the initial meld', () => {
    const base = newGame({ ...DEFAULT_RULES, players: 2 }, 3);
    const taken = new Set<Tile>();
    const low = parseTiles('K1 K2 K3', taken);
    const high = parseTiles('R10 R11 R12', taken);
    const other = base.racks[0].filter((t) => !taken.has(t)).slice(0, 8);
    const state: GameState = { ...base, racks: [[...low, ...high, ...other], base.racks[1]], pool: base.pool.filter((t) => !taken.has(t)) };
    expect(playProblem(state, { type: 'play', table: [low], meld: [low] })).toMatch(/30 points/);
    expect(playProblem(state, { type: 'play', table: [high] })).toMatch(/initial meld/);
    expect(playProblem(state, { type: 'play', table: [high], meld: [high] })).toBeNull();
    const after = applyMove(state, { type: 'play', table: [high, low], meld: [high, low] });
    expect(after.melded).toEqual([true, false]);
    expect(after.racks[0]).toHaveLength(8);
  });

  it('won’t take tiles off the table or make invalid sets', () => {
    const base = newGame({ ...DEFAULT_RULES, players: 2 }, 4);
    const taken = new Set<Tile>();
    const set = parseTiles('B4 B5 B6', taken);
    const [b7, k9] = parseTiles('B7 K9', taken);
    const state: GameState = { ...base, table: [set], melded: [true, true], racks: [[b7, k9], base.racks[1]], pool: base.pool.filter((t) => !taken.has(t)) };
    expect(playProblem(state, { type: 'play', table: [[set[0], set[1], k9]] })).toBeTruthy();
    expect(playProblem(state, { type: 'play', table: [[...set, k9]] })).toMatch(/valid/);
    expect(playProblem(state, { type: 'play', table: [set] })).toMatch(/at least one/);
    const after = applyMove(state, { type: 'play', table: [[...set, b7]] });
    expect(after.racks[0]).toEqual([k9]);
  });

  it('ends when a player empties their rack, and keeps score if asked', () => {
    const base = newGame({ ...DEFAULT_RULES, players: 2, scoring: true }, 5);
    const taken = new Set<Tile>();
    const set = parseTiles('B4 B5 B6', taken);
    const [b7] = parseTiles('B7', taken);
    const theirs = base.racks[1].filter((t) => !taken.has(t));
    const state: GameState = { ...base, table: [set], melded: [true, true], racks: [[b7], theirs], pool: base.pool.filter((t) => !taken.has(t)) };
    const after = applyMove(state, { type: 'play', table: [[...set, b7]] });
    expect(after.result?.winners).toEqual([0]);
    expect(after.result?.reason).toBe('out');
    const lost = theirs.reduce((sum, t) => sum + (t.joker ? 30 : t.number), 0);
    expect(after.result?.scores).toEqual([lost, -lost]);
  });

  for (const players of [2, 3, 4]) {
    it(`plays whole ${players}-player games between all the strategies`, () => {
      for (let g = 0; g < STRATEGIES.length; g++) {
        const strategies = Array.from({ length: players }, (_, p) => STRATEGIES[(g + p) % STRATEGIES.length].key);
        let state = newGame({ ...DEFAULT_RULES, players }, 100 + g * 7 + players);
        for (let turn = 0; !state.result; turn++) {
          if (turn > 2000) throw new Error('Game did not end');
          state = applyMove(state, chooseMove(state, strategies[state.turn]));
          if (turn % 10 === 0) checkState(state);
        }
        checkState(state);
        expect(state.result!.winners.length).toBeGreaterThan(0);
      }
    }, 60_000);
  }

  it('plays the same game again from the same seed', () => {
    const a = playOut(newGame(DEFAULT_RULES, 77), ['most', 'most', 'most', 'most']);
    const b = playOut(newGame(DEFAULT_RULES, 77), ['most', 'most', 'most', 'most']);
    expect(a.log).toEqual(b.log);
  });
});
