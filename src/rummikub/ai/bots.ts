// Computer players. Each strategy picks a move for the player whose turn it is.
//
// None of them keep score: with scoring off, all that matters is emptying your rack first. They differ in
// whether they ever hold tiles back when they could play them.
import type { GameState, Move } from '../core/game.ts';
import { type TableSet, displayOrder, shapeOf } from '../core/sets.ts';
import { type Color, type Tile, KINDS, colorOfKind, countsOf, numberOfKind } from '../core/tiles.ts';
import { arrange } from '../solver/arrange.ts';
import { findMeld } from '../solver/meld.ts';
import { type Play, bestPlay } from '../solver/play.ts';
import { playedTable } from '../solver/realize.ts';

export type StrategyKey = 'most' | 'keepJokers' | 'holdBack' | 'oneAtATime' | 'smallMeld' | 'simple' | 'patient' | 'steady';

export interface StrategyInfo {
  readonly key: StrategyKey;
  readonly name: string;
  readonly description: string;
}

export const STRATEGIES: readonly StrategyInfo[] = [
  { key: 'most', name: 'Play the most', description: 'Every turn, gets as many tiles down as it can, rearranging the table as needed.' },
  { key: 'keepJokers', name: 'Keep jokers', description: 'Plays the most, but only lets go of a joker when that gets at least two more tiles down.' },
  { key: 'holdBack', name: 'Hold back easy tiles', description: 'Keeps tiles that fit straight onto the table for later, playing one when it would otherwise have to draw.' },
  { key: 'oneAtATime', name: 'One easy tile a turn', description: 'Plays a single tile that fits straight onto the table whenever it has one; otherwise plays the most.' },
  { key: 'smallMeld', name: 'Small initial meld', description: 'Makes its initial meld with as few tiles as it can and plays nothing else that turn; then plays the most.' },
  { key: 'simple', name: 'No rearranging', description: 'Only puts down new sets from its rack and adds tiles to the ends of sets. Never rearranges.' },
  {
    key: 'patient',
    name: 'Patient',
    description: 'All of the holding back at once: a small initial meld, then keeps its jokers and the tiles that fit straight onto the table for later.',
  },
  {
    key: 'steady',
    name: 'Slow and steady',
    description: 'A small initial meld, then a single tile a turn whenever one fits (rearranging if it must), so it rarely has to draw. Keeps its jokers.',
  },
];

export const DRAW: Move = { type: 'draw' };

// ---------------------------------------------------------------------------------------------------------
// Tiles that fit on the table without moving anything.

export interface SimpleAdd {
  readonly tile: Tile;
  /** Index of the set on the table. */
  readonly set: number;
  /** Before the first tile of a run (otherwise after the last, or into a group). */
  readonly atStart: boolean;
}

/** Rack tiles that fit onto a set as it is: either end of a run, or a missing color in a group of 3. */
export function simpleAdds(table: readonly TableSet[], rack: readonly Tile[]): SimpleAdd[] {
  const out: SimpleAdd[] = [];
  table.forEach((set, index) => {
    const shape = shapeOf(set);
    if (!shape) return;
    const fits = (kind: number, atStart: boolean) => {
      for (const tile of rack) if (tile.joker || tile.kind === kind) out.push({ tile, set: index, atStart });
    };
    if (shape.type === 'run') {
      const first = shape.stands[0];
      const last = shape.stands[shape.stands.length - 1];
      if (numberOfKind(first) > 1) fits(first - 1, true);
      if (numberOfKind(last) < 13) fits(last + 1, false);
    } else if (set.length === 3) {
      const colors = new Set(shape.stands.map(colorOfKind));
      const number = numberOfKind(shape.stands[0]);
      for (let c = 0; c < 4; c++) if (!colors.has(c as Color)) fits(c * 13 + number - 1, false);
    }
  });
  return out;
}

/** The table with one simple add made. */
export function withAdd(table: readonly TableSet[], add: SimpleAdd): TableSet[] {
  return table.map((set, i) => (i !== add.set ? set : displayOrder(add.atStart ? [add.tile, ...set] : [...set, add.tile])));
}

// ---------------------------------------------------------------------------------------------------------

function toMove(state: GameState, play: Play): Move {
  const { table, meld } = playedTable(state.table, state.racks[state.turn], play);
  return { type: 'play', table, meld: meld ?? undefined };
}

/** New sets from the rack, then tiles onto the ends of sets, one at a time. No rearranging. */
function simpleMove(state: GameState): Move {
  const player = state.turn;
  let rack = state.racks[player].slice();
  let table: TableSet[] = state.table.slice();
  let meld: TableSet[] | undefined;
  const putDown = (sets: readonly { cells: readonly { kind: number; joker: boolean }[] }[]) => {
    const placed: TableSet[] = [];
    for (const set of sets) {
      placed.push(
        set.cells.map((cell) => {
          const i = rack.findIndex((t) => (cell.joker ? t.joker : !t.joker && t.kind === cell.kind));
          return rack.splice(i, 1)[0];
        }),
      );
    }
    table = [...table, ...placed];
    return placed;
  };
  if (!state.melded[player]) {
    const most = findMeld(countsOf(rack), 'most', state.rules.meldPoints);
    if (!most) return DRAW;
    meld = putDown(most.arrangement.sets);
  } else {
    const sets = arrange({ forced: new Uint8Array(KINDS + 1), optional: countsOf(rack) });
    if (sets) putDown(sets.sets);
  }
  for (;;) {
    const adds = simpleAdds(table, rack);
    // Real tiles first; a joker only when nothing else fits.
    const add = adds.find((a) => !a.tile.joker) ?? adds[0];
    if (!add) break;
    table = withAdd(table, add);
    rack = rack.filter((t) => t !== add.tile);
  }
  return rack.length === state.racks[player].length ? DRAW : { type: 'play', table, meld };
}

/** The initial meld with as few tiles as possible, and nothing else. */
function smallMeld(state: GameState): Move {
  const rackTiles = state.racks[state.turn];
  const meld = findMeld(countsOf(rackTiles), 'fewest', state.rules.meldPoints)!;
  const sets = playedTable([], rackTiles, { meld, table: meld.arrangement, played: meld.arrangement.placed, playedCount: meld.tiles, score: meld.tiles });
  return { type: 'play', table: [...state.table, ...sets.table], meld: sets.table };
}

/** The move a strategy makes for the player whose turn it is. */
export function chooseMove(state: GameState, strategy: StrategyKey): Move {
  if (strategy === 'simple') return simpleMove(state);
  const player = state.turn;
  const rackTiles = state.racks[player];
  const table = countsOf(state.table.flat());
  const rack = countsOf(rackTiles);
  const melded = state.melded[player];
  const meldPoints = state.rules.meldPoints;
  const most = bestPlay(table, rack, { melded, meldPoints });
  if (!most) return DRAW;
  // Going out wins, whatever the strategy.
  if (most.playedCount === rackTiles.length || strategy === 'most') return toMove(state, most);

  switch (strategy) {
    case 'keepJokers': {
      if (!rackTiles.some((t) => t.joker)) return toMove(state, most);
      const play = bestPlay(table, rack, { melded, meldPoints, jokerWeight: -1.5 });
      return play ? toMove(state, play) : DRAW;
    }
    case 'smallMeld':
      return melded ? toMove(state, most) : smallMeld(state);
    case 'patient':
    case 'steady': {
      // A small initial meld; then keep jokers and tiles that fit straight onto the table for later.
      if (!melded) return smallMeld(state);
      const adds = simpleAdds(state.table, rackTiles).filter((a) => !a.tile.joker);
      const jokerWeight = rackTiles.some((t) => t.joker) ? -1.5 : 1;
      const single: Move | null = adds.length ? { type: 'play', table: withAdd(state.table, adds[0]) } : null;
      if (strategy === 'steady') {
        if (single) return single;
        // Any one real tile that fits, rearranging if need be.
        const kinds = [...new Set(rackTiles.filter((t) => !t.joker).map((t) => t.kind))];
        for (const kind of kinds) {
          const one = new Uint8Array(KINDS + 1);
          one[kind] = 1;
          const play = bestPlay(table, one, { melded });
          if (play) return toMove(state, play);
        }
      }
      const easy = new Set(adds.map((a) => a.tile.kind));
      const weights = Array.from({ length: KINDS }, (_, k) => (easy.has(k) ? -0.01 : 1));
      const play = bestPlay(table, rack, { melded, meldPoints, weights, jokerWeight });
      return play ? toMove(state, play) : single ?? DRAW;
    }
    case 'holdBack':
    case 'oneAtATime': {
      if (!melded) return toMove(state, most);
      // Easy tiles: real tiles that fit onto a set as it is (a joker fits anywhere, so it doesn't count).
      const adds = simpleAdds(state.table, rackTiles).filter((a) => !a.tile.joker);
      if (adds.length === 0) return toMove(state, most);
      const single: Move = { type: 'play', table: withAdd(state.table, adds[0]) };
      if (strategy === 'oneAtATime') return single;
      // Hold back: easy tiles count for almost nothing, so they're only played where they let other tiles down.
      const easy = new Set(adds.map((a) => a.tile.kind));
      const weights = Array.from({ length: KINDS }, (_, k) => (easy.has(k) ? -0.01 : 1));
      const play = bestPlay(table, rack, { melded, meldPoints, weights });
      return play ? toMove(state, play) : single;
    }
  }
  return toMove(state, most);
}
