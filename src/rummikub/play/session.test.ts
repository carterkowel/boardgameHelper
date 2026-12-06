import { describe, expect, it } from 'vitest';
import { chooseMove } from '../ai/bots.ts';
import { type GameState, DEFAULT_RULES, applyMove, newGame, playProblem } from '../core/game.ts';
import { isValidSet } from '../core/sets.ts';
import { type Tile, TILE_COUNT, TILES, parseTiles } from '../core/tiles.ts';
import {
  HUMAN, type Session, actionOf, bestStrategy, hintFor, humanPlay, moveOf, positionOf, replay, strategyFor, strategyPlay,
} from './session.ts';

/** A 2-player game with your rack and the table set up by hand. */
function position(rackText: string, tableText: string[], melded = true): GameState {
  const base = newGame({ ...DEFAULT_RULES, players: 2 }, 11);
  const taken = new Set<Tile>();
  const table = tableText.map((text) => parseTiles(text, taken));
  const rack = parseTiles(rackText, taken);
  const theirs = base.racks[1].filter((t) => !taken.has(t));
  const pool = TILES.filter((t) => !taken.has(t) && !theirs.includes(t));
  return { ...base, racks: [rack, theirs], table, melded: [melded, true], pool };
}

const tiles = (state: GameState, text: string) => {
  const wanted = parseTiles(text);
  const rack = state.racks[HUMAN].slice();
  return wanted.map((w) => rack.splice(rack.findIndex((t) => t.joker === w.joker && t.kind === w.kind), 1)[0]);
};

describe('your move', () => {
  it('needs an initial meld worth 30 from the selected tiles', () => {
    const state = position('K1 K2 K3 R10 R11 R12 B5', [], false);
    const low = humanPlay(state, tiles(state, 'K1 K2 K3'));
    expect(low.ok).toBe(false);
    expect(!low.ok && low.problem).toMatch(/best these tiles make is 6/);
    const none = humanPlay(state, tiles(state, 'K1 B5'));
    expect(!none.ok && none.problem).toMatch(/don’t make a set/);
    const good = humanPlay(state, tiles(state, 'R10 R11 R12 K1 K2 K3'));
    expect(good.ok).toBe(true);
    if (!good.ok) return;
    expect(good.move.meld?.flat()).toHaveLength(6);
    expect(playProblem(state, good.move)).toBeNull();
  });

  it('lets the rest of the selection join the table once the meld is down', () => {
    const state = position('R10 R11 R12 B4', ['B1 B2 B3'], false);
    const play = humanPlay(state, tiles(state, 'R10 R11 R12 B4'));
    expect(play.ok).toBe(true);
    if (!play.ok) return;
    expect(play.explanation.steps.map((s) => s.type)).toEqual(['meld', 'add']);
    const after = applyMove(state, play.move);
    expect(after.racks[HUMAN]).toHaveLength(0);
    expect(after.result?.winners).toEqual([HUMAN]);
  });

  it('rearranges the table to fit the selected tiles', () => {
    const state = position('R5 K9', ['R3 R4 R5 R6 R7']);
    const play = humanPlay(state, tiles(state, 'R5'));
    expect(play.ok).toBe(true);
    if (!play.ok) return;
    const after = applyMove(state, play.move);
    expect(after.table).toHaveLength(2);
    for (const set of after.table) expect(isValidSet(set)).toBe(true);
    expect(play.explanation.steps[0].type).toBe('rearrange');
  });

  it('says which tiles don’t fit', () => {
    const state = position('R8 K9 B1', ['R3 R4 R5 R6 R7']);
    const play = humanPlay(state, tiles(state, 'R8 K9'));
    expect(play.ok).toBe(false);
    expect(!play.ok && play.problem).toMatch(/black 9 doesn’t fit/);
    expect(humanPlay(state, []).ok).toBe(false);
  });

  it('can always make the play the hint suggests', () => {
    // Every turn of some computer games: the hint's tiles, selected, are a legal play.
    let checked = 0;
    for (const players of [2, 3, 4]) {
      let state = newGame({ ...DEFAULT_RULES, players }, 300 + players);
      for (let turn = 0; turn < 120 && !state.result; turn++) {
        const hint = hintFor(state);
        if (hint.explanation) {
          const play = humanPlay(state, hint.explanation.played);
          expect(play.ok).toBe(true);
          if (play.ok) {
            expect(playProblem(state, play.move)).toBeNull();
            checked++;
          }
        }
        state = applyMove(state, chooseMove(state, 'most'));
      }
    }
    expect(checked).toBeGreaterThan(20);
  }, 60_000);
});

describe('hints', () => {
  it('offers a slower play when the best strategy would hold tiles back', () => {
    const taken = new Set<Tile>();
    const table = [parseTiles('R2 R3 R4', taken)];
    const rack = parseTiles('R5 B9 B10 B11 K13', taken);
    const state = positionOf(rack, table, true, 4);
    const hint = hintFor(state);
    expect(hint.explanation?.played).toHaveLength(4);
    // The patient strategies keep the red 5 (it fits as the table is); slow and steady plays only that.
    expect(strategyPlay(state, 'patient')?.played.map((t) => t.kind)).toEqual(parseTiles('B9 B10 B11').map((t) => t.kind));
    expect(strategyPlay(state, 'steady')?.played.map((t) => t.kind)).toEqual(parseTiles('R5').map((t) => t.kind));
    // The hint shows whatever the best strategy for 4 players does, if it holds something back.
    const key = bestStrategy(4);
    expect(strategyFor('expert', 4)).toBe(key);
    expect(strategyFor('beginner', 4)).toBe('simple');
    const slower = (strategyPlay(state, key)?.played.length ?? 0) < 4;
    expect(hint.slow?.key).toBe(slower ? key : undefined);
  });

  it('never holds back when you can go out', () => {
    const taken = new Set<Tile>();
    const table = [parseTiles('R2 R3 R4', taken)];
    const hint = hintFor(positionOf(parseTiles('R5 R6', taken), table, true, 4));
    expect(hint.explanation?.played).toHaveLength(2);
    expect(hint.slow).toBeNull();
  });

  it('says how close you are to an initial meld', () => {
    const hint = hintFor(positionOf(parseTiles('K1 K2 K3 B7'), [], false, 3));
    expect(hint.explanation).toBeNull();
    expect(hint.meldPoints).toBe(6);
  });
});

describe('a saved game', () => {
  it('replays to the same game, and knows what you drew and what’s new', () => {
    let state = newGame({ ...DEFAULT_RULES, players: 3 }, 21, 0);
    const config = { seed: 21, players: 3, level: 'standard' as const, scoring: false, hints: true, firstPlayer: 0, startedAt: 0 };
    const actions = [];
    for (let turn = 0; turn < 30 && !state.result; turn++) {
      const move = chooseMove(state, 'most');
      actions.push(actionOf(move));
      state = applyMove(state, move);
    }
    const session: Session = { version: 1, config, actions: JSON.parse(JSON.stringify(actions)) };
    const replayed = replay(session);
    expect(replayed.applied).toBe(actions.length);
    expect(replayed.state.table).toEqual(state.table);
    expect(replayed.state.racks).toEqual(state.racks);
    const all = [...replayed.state.pool, ...replayed.state.table.flat(), ...replayed.state.racks.flat()];
    expect(new Set(all).size).toBe(TILE_COUNT);

    // Your draw is remembered; tiles played after your turn are new to you.
    const draw = replay({ ...session, actions: [] });
    expect(draw.drawn).toBeNull();
    const afterDraw = replay({ ...session, actions: [{ t: 'draw' }] });
    expect(afterDraw.drawn).toBe(afterDraw.state.racks[HUMAN][14]);
    expect(moveOf({ t: 'draw' })).toEqual({ type: 'draw' });
  });

  it('stops replaying at a move that doesn’t fit', () => {
    const config = { seed: 5, players: 2, level: 'beginner' as const, scoring: false, hints: true, firstPlayer: 0, startedAt: 0 };
    const bad: Session = { version: 1, config, actions: [{ t: 'draw' }, { t: 'play', table: [[0, 2, 4]] }] };
    expect(replay(bad).applied).toBe(1);
  });
});
