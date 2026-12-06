import { describe, expect, it } from 'vitest';
import { createRng, randomInt, shuffled } from '../../cribbage/core/rng.ts';
import { type TableSet, isValidSet } from '../core/sets.ts';
import { type Tile, TILES, countsOf, parseTiles, tileCode } from '../core/tiles.ts';
import { type Explanation, explainPlay } from './explain.ts';
import { bestPlay } from './play.ts';

/** A table and a rack from text: sets separated by "|", then the rack after "/". */
function deal(text: string): { table: TableSet[]; rack: Tile[] } {
  const [tableText, rackText] = text.split('/');
  const taken = new Set<Tile>();
  const table = tableText.split('|').filter((s) => s.trim()).map((s) => parseTiles(s, taken));
  return { table, rack: parseTiles(rackText, taken) };
}

function explain(text: string, melded = true): Explanation {
  const { table, rack } = deal(text);
  const play = bestPlay(countsOf(table.flat()), countsOf(rack), { melded })!;
  expect(play).not.toBeNull();
  return explainPlay(table, rack, play);
}

const codes = (set: readonly Tile[]) => set.map(tileCode).join(' ');

describe('explaining a play', () => {
  it('adds a tile to the end of a run', () => {
    const e = explain('R3 R4 R5 | K1 K2 K3 / R6 B9');
    expect(e.steps).toHaveLength(1);
    const step = e.steps[0];
    expect(step.type).toBe('add');
    if (step.type === 'add') {
      expect(codes(step.set)).toBe('R3 R4 R5');
      expect(codes(step.result)).toBe('R3 R4 R5 R6');
    }
    expect(e.table.filter((s) => s.changed)).toHaveLength(1);
  });

  it('puts a new set down', () => {
    const e = explain('K1 K2 K3 / R10 R11 R12 B9');
    expect(e.steps.map((s) => s.type)).toEqual(['new']);
    expect(e.table.find((s) => !s.changed)?.tiles.map(tileCode)).toEqual(['K1', 'K2', 'K3']);
  });

  it('splits a run to fit a tile in the middle', () => {
    const e = explain('R3 R4 R5 R6 R7 / R5');
    expect(e.steps).toHaveLength(1);
    const step = e.steps[0];
    expect(step.type).toBe('rearrange');
    if (step.type === 'rearrange') {
      expect(step.from.map(codes)).toEqual(['R3 R4 R5 R6 R7']);
      expect(step.into.map(codes).sort()).toEqual(['R3 R4 R5', 'R5 R6 R7']);
      expect(step.tiles.map(tileCode)).toEqual(['R5']);
    }
  });

  it('frees a joker the table doesn’t need', () => {
    const e = explain('K3 K4 K5 J | O1 O2 O3 / R9 B9');
    expect(e.played).toHaveLength(2);
    const step = e.steps.find((s) => s.type === 'rearrange');
    expect(step?.type).toBe('rearrange');
    if (step?.type === 'rearrange') {
      expect(step.from.map(codes)).toEqual(['K3 K4 K5 J']);
      expect(step.into.map(codes).sort()).toEqual(['K3 K4 K5', 'R9 B9 J']);
    }
    // The other set is untouched.
    expect(e.table.find((s) => !s.changed)?.tiles.map(tileCode)).toEqual(['O1', 'O2', 'O3']);
  });

  it('shows the meld first, then what follows on the same turn', () => {
    const e = explain('R3 R4 R5 / R6 K10 K11 K12 B1', false);
    expect(e.steps.map((s) => s.type)).toEqual(['meld', 'add']);
    if (e.steps[0].type === 'meld') expect(e.steps[0].sets.map(codes)).toEqual(['K10 K11 K12']);
  });

  it('always ends with a valid table holding the old tiles and the ones played', () => {
    const rng = createRng(8);
    for (let trial = 0; trial < 150; trial++) {
      // A random table of real sets and a random rack.
      const bag = shuffled(TILES.slice(), rng);
      const table: Tile[][] = [];
      const used = new Set<Tile>();
      const free = (t: Tile) => !used.has(t);
      for (let tries = 0; tries < 40 && table.length < 3 + randomInt(6, rng); tries++) {
        const start = bag.find(free)!;
        if (start.joker) {
          used.add(start);
          continue;
        }
        const run = [start];
        for (let n = start.number + 1; n <= 13 && run.length < 3 + randomInt(3, rng); n++) {
          const next = bag.find((t) => free(t) && !run.includes(t) && !t.joker && t.color === start.color && t.number === n);
          if (!next) break;
          run.push(next);
        }
        if (run.length >= 3) {
          run.forEach((t) => used.add(t));
          table.push(run);
        } else {
          used.add(start); // set aside
        }
      }
      const rack = bag.filter(free).slice(0, 6 + randomInt(8, rng));
      const play = bestPlay(countsOf(table.flat()), countsOf(rack), { melded: true });
      if (!play) continue;
      const e = explainPlay(table, rack, play);
      const after = e.table.flatMap((s) => s.tiles);
      expect(after.length).toBe(table.flat().length + play.playedCount);
      expect(new Set(after).size).toBe(after.length);
      for (const t of [...table.flat(), ...e.played]) expect(after).toContain(t);
      for (const s of e.table) expect(isValidSet(s.tiles), codes(s.tiles)).toBe(true);
      for (const s of e.table.filter((s) => !s.changed)) expect(table.some((t) => codes(t) === codes(s.tiles))).toBe(true);
    }
  }, 60_000);
});
