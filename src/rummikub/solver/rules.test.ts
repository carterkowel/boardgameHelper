import { describe, expect, it } from 'vitest';
import { STRATEGIES, chooseMove } from '../ai/bots.ts';
import { type GameState, DEFAULT_RULES, HOUSE_RULES, type TableRules, applyMove, newGame, playProblem } from '../core/game.ts';
import { jokerReadings } from '../core/sets.ts';
import { type Tile, TILES, countsOf, kindName, parseTiles } from '../core/tiles.ts';
import { HUMAN, humanPlay } from '../play/session.ts';
import { bestPlay } from './play.ts';
import { bestPlayUnder, realizeUnder } from './rules.ts';

const OFFICIAL_JOKERS: TableRules = { ...HOUSE_RULES, freeJokers: false };
const MELD_ONLY: TableRules = { ...HOUSE_RULES, playAfterMeld: false };

/** A 2-player position: your rack and the table set up by hand. */
function position(rackText: string, tableText: string[], rules: TableRules, melded = true): GameState {
  const base = newGame({ ...DEFAULT_RULES, ...rules, players: 2 }, 11);
  const taken = new Set<Tile>();
  const table = tableText.map((text) => parseTiles(text, taken));
  const rack = parseTiles(rackText, taken);
  const theirs = base.racks[1].filter((t) => !taken.has(t));
  const pool = TILES.filter((t) => !taken.has(t) && !theirs.includes(t));
  return { ...base, racks: [rack, theirs], table, melded: [melded, true], pool };
}

const pick = (state: GameState, text: string) => {
  const rack = state.racks[HUMAN].slice();
  return parseTiles(text).map((w) => rack.splice(rack.findIndex((t) => t.joker === w.joker && t.kind === w.kind), 1)[0]);
};
const names = (readings: number[][]) => readings.map((r) => r.map(kindName).join(' ')).sort();

describe('what a joker can stand for', () => {
  it('reads runs and groups every way they work', () => {
    expect(names(jokerReadings(parseTiles('R3 R4 J')))).toEqual(['red 2', 'red 5'].sort());
    expect(names(jokerReadings(parseTiles('R3 J R5')))).toEqual(['red 4']);
    expect(names(jokerReadings(parseTiles('R7 B7 J')))).toEqual(['black 7', 'orange 7'].sort());
    expect(names(jokerReadings(parseTiles('R7 B7 K7 J')))).toEqual(['orange 7']);
    // One real tile and two jokers: three runs and three groups.
    expect(jokerReadings(parseTiles('R5 J J'))).toHaveLength(6);
    expect(jokerReadings(parseTiles('R5 B6 J'))).toEqual([]);
    expect(jokerReadings(parseTiles('R5 R6 R7'))).toEqual([[]]);
  });
});

describe('jokers on the table', () => {
  it('a hanging joker is free to take under the house rules, but not under the official rule', () => {
    const free = position('O9 B9', ['K3 K4 K5 J'], HOUSE_RULES);
    expect(bestPlayUnder(free.table, free.racks[0], true, HOUSE_RULES)?.playedCount).toBe(2);
    const official = position('O9 B9', ['K3 K4 K5 J'], OFFICIAL_JOKERS);
    expect(bestPlayUnder(official.table, official.racks[0], true, OFFICIAL_JOKERS)).toBeNull();
    const tried = humanPlay(official, pick(official, 'O9 B9'));
    expect(tried.ok).toBe(false);
  });

  it('swapping in the tile a joker stands for frees it, and it has to go back on the table', () => {
    const state = position('K6 O9 B9', ['K3 K4 K5 J'], OFFICIAL_JOKERS);
    const best = bestPlayUnder(state.table, state.racks[0], true, OFFICIAL_JOKERS)!;
    expect(best.playedCount).toBe(3);
    expect(best.variant.swaps.map((s) => kindName(s.tile.kind))).toEqual(['black 6']);
    const after = realizeUnder(best, state.table);
    expect(playProblem(state, { type: 'play', table: after.table })).toBeNull();

    const mine = humanPlay(state, pick(state, 'K6 O9 B9'));
    expect(mine.ok).toBe(true);
    if (!mine.ok) return;
    expect(mine.explanation.steps[0].type).toBe('swap');
    expect(playProblem(state, mine.move)).toBeNull();
    // The joker didn't go to the rack: everything on the table before is still there.
    expect(mine.move.table.flat()).toEqual(expect.arrayContaining(state.table.flat()));
  });

  it('a swap on its own is a play', () => {
    const state = position('K2', ['K3 K4 K5 J', 'R8 R9 R10'], OFFICIAL_JOKERS);
    // The black 2 can just go on the end; swapping it for the joker also works but plays no more.
    const best = bestPlayUnder(state.table, state.racks[0], true, OFFICIAL_JOKERS)!;
    expect(best.playedCount).toBe(1);
    expect(best.variant.swaps).toHaveLength(0);
  });

  it('a joker that stays can still be built on', () => {
    const state = position('K7', ['K3 K4 K5 J'], OFFICIAL_JOKERS);
    // The joker stands for the black 6 (or 2): the black 7 goes on the end.
    expect(bestPlayUnder(state.table, state.racks[0], true, OFFICIAL_JOKERS)?.playedCount).toBe(1);
  });

  it('won’t read a joker as a third copy of a tile', () => {
    // Both black 6s are elsewhere, so the joker can only be the black 2.
    const state = position('K6', ['K3 K4 K5 J', 'K6 K7 K8'], OFFICIAL_JOKERS);
    const best = bestPlayUnder(state.table, state.racks[0], true, OFFICIAL_JOKERS);
    expect(best).not.toBeNull();
    const after = realizeUnder(best!, state.table);
    expect(playProblem(state, { type: 'play', table: after.table })).toBeNull();
  });

  it('rejects moving a joker without a swap', () => {
    const state = position('O9 B9', ['K3 K4 K5 J'], OFFICIAL_JOKERS);
    const [o9, b9] = state.racks[0];
    const [k3, k4, k5, joker] = state.table[0];
    const move = { type: 'play' as const, table: [[k3, k4, k5], [o9, b9, joker]] };
    expect(playProblem(state, move)).toMatch(/swapping/);
    const houseState = { ...state, rules: { ...state.rules, freeJokers: true } };
    expect(playProblem(houseState, move)).toBeNull();
  });
});

describe('the turn of your initial meld', () => {
  it('can be only the meld', () => {
    const state = position('R10 R11 R12 K9', ['K10 K11 K12'], MELD_ONLY, false);
    const meldOnly = bestPlayUnder(state.table, state.racks[0], false, MELD_ONLY)!;
    expect(meldOnly.playedCount).toBe(3);
    const house = bestPlayUnder(state.table, state.racks[0], false, HOUSE_RULES)!;
    expect(house.playedCount).toBe(4);

    const all = humanPlay(state, pick(state, 'R10 R11 R12 K9'));
    expect(all.ok).toBe(false);
    expect(!all.ok && all.problem).toMatch(/only put down sets of your own/);
    const meld = humanPlay(state, pick(state, 'R10 R11 R12'));
    expect(meld.ok).toBe(true);
    if (meld.ok) expect(playProblem(state, meld.move)).toBeNull();
  });
});

describe('the house rules', () => {
  it('give the same plays as the plain solver', () => {
    for (let g = 0; g < 6; g++) {
      let state = newGame({ ...DEFAULT_RULES, players: 3 }, 500 + g);
      for (let turn = 0; turn < 60 && !state.result; turn++) {
        const rack = state.racks[state.turn];
        const melded = state.melded[state.turn];
        const plain = bestPlay(countsOf(state.table.flat()), countsOf(rack), { melded, meldPoints: 30 });
        const under = bestPlayUnder(state.table, rack, melded, HOUSE_RULES);
        expect(under?.playedCount ?? 0).toBe(plain?.playedCount ?? 0);
        state = applyMove(state, chooseMove(state, 'most'));
      }
    }
  });
});

describe('every computer player follows the rules', () => {
  for (const [label, rules] of [['official jokers', OFFICIAL_JOKERS], ['meld turn only', MELD_ONLY], ['a 50-point meld', { ...HOUSE_RULES, meldPoints: 50 }]] as const) {
    it(`with ${label}`, () => {
      // applyMove checks every play, so an illegal move would throw.
      for (const [i, s] of STRATEGIES.entries()) {
        let state = newGame({ ...DEFAULT_RULES, ...rules, players: 3 }, 900 + i);
        for (let turn = 0; turn < 120 && !state.result; turn++) {
          state = applyMove(state, chooseMove(state, state.turn === 0 ? s.key : 'most'));
        }
      }
    }, 120_000);
  }
});
