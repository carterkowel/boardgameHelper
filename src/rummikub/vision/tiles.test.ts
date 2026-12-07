import { describe, expect, it } from 'vitest';
import type { Detection } from '../../shared/vision/boxes.ts';
import { JOKER_INDEX, TILES, kindOf, kindName } from '../core/tiles.ts';
import {
  type TileRead, closerLooks, groupIntoSets, likeliest, limitCopies, readRack, readSet, readTable, readingOrder, tilesFor,
  wholeTilesIn,
} from './tiles.ts';

const box = (x1: number, y1: number, x2: number, y2: number, score = 0.9): Detection => ({ cls: 0, score, x1, y1, x2, y2 });
/** Upright tiles 30 x 40, touching, starting at (x, y). */
const row = (x: number, y: number, n: number) => Array.from({ length: n }, (_, i) => box(x + 30 * i, y, x + 30 * (i + 1), y + 40));

/** A tile read: the chances of numbers and colours, from a few likely ones (the rest share what's left). */
function read(numbers: Partial<Record<number | 'J', number>>, colours: Partial<Record<0 | 1 | 2 | 3, number>> = {}, at = box(0, 0, 30, 40)): TileRead {
  const n = new Array<number>(14).fill(0);
  for (const [k, p] of Object.entries(numbers)) n[k === 'J' ? 13 : Number(k) - 1] = p ?? 0;
  const restN = Math.max(0, 1 - n.reduce((a, b) => a + b, 0)) / n.filter((p) => p === 0).length;
  const c = [0, 1, 2, 3].map((i) => colours[i as 0] ?? 0);
  const restC = Math.max(0, 1 - c.reduce((a, b) => a + b, 0)) / Math.max(1, c.filter((p) => p === 0).length);
  return { box: at, numbers: n.map((p) => p || restN), colours: c.map((p) => p || restC) };
}
const sure = (number: number, colour: 0 | 1 | 2 | 3) => read({ [number]: 0.97 }, { [colour]: 0.97 });
const names = (kinds: readonly number[]) => kinds.map(kindName);

describe('grouping tiles into sets', () => {
  it('finds sets side by side, in rows, and on their side', () => {
    const boxes = [
      ...row(0, 0, 3), // a set of 3
      ...row(150, 0, 3), // another on the same row, after a gap
      ...row(0, 60, 4), // a set of 4 below
      box(300, 0, 340, 30), box(300, 30, 340, 60), box(300, 60, 340, 90), // lying on their side, top to bottom
    ];
    const sets = groupIntoSets(boxes);
    expect(sets).toEqual([[0, 1, 2], [3, 4, 5], [10, 11, 12], [6, 7, 8, 9]]);
  });

  it('keeps tiles in order along the set, whatever order they were found in', () => {
    const boxes = [box(60, 0, 90, 40), box(0, 0, 30, 40), box(30, 1, 60, 41)];
    expect(groupIntoSets(boxes)).toEqual([[1, 2, 0]]);
  });

  it('follows sets of tiles turned partway round, whose boxes are nearly square', () => {
    // From a real photo (the model test's): a row, and three slanting sets, one of them a little bent.
    // Sets starting at about the same height come left to right.
    const boxes = [
      box(140, 142, 182, 200), box(174, 140, 217, 196), box(210, 135, 250, 192), box(241, 128, 285, 186),
      box(316, 236, 379, 296), box(348, 255, 411, 317), box(368, 289, 432, 347),
      box(161, 260, 219, 320), box(185, 284, 242, 344), box(212, 307, 270, 366),
      box(100, 350, 156, 408), box(126, 370, 182, 429), box(157, 389, 211, 447), box(184, 408, 239, 469),
    ];
    expect(groupIntoSets(boxes)).toEqual([[0, 1, 2, 3], [7, 8, 9], [4, 5, 6], [10, 11, 12, 13]]);
  });

  it('doesn’t join two slanting sets that lie side by side', () => {
    // Tiles 30 x 40 turned 45 degrees (boxes about 50 across), two sets of three, the second just below the first.
    const at = (x: number, y: number) => box(x - 25, y - 25, x + 25, y + 25);
    const boxes = [0, 1, 2].flatMap((k) => [at(100 + 21 * k, 100 + 21 * k), at(69 + 21 * k, 131 + 21 * k)]);
    expect(groupIntoSets(boxes)).toEqual([[1, 3, 5], [0, 2, 4]]);
  });
});

describe('reading order', () => {
  it('goes along each row, top to bottom, even when a row is a little crooked', () => {
    const boxes = [box(60, 52, 90, 92), box(0, 0, 30, 40), box(60, 4, 90, 44), box(30, 50, 60, 90), box(30, 0, 60, 40), box(0, 55, 30, 95)];
    expect(readingOrder(boxes)).toEqual([1, 4, 2, 5, 3, 0]);
    expect(readingOrder([])).toEqual([]);
  });
});

describe('reading a set with the rules', () => {
  it('fixes a 9 that has to be a 6 in a run', () => {
    const reads = [sure(5, 1), read({ 9: 0.55, 6: 0.4 }, { 1: 0.95 }), sure(7, 1)];
    expect(names(reads.map((r) => likeliest(r).kind))).toEqual(['red 5', 'red 9', 'red 7']);
    const set = readSet(reads);
    expect(set.valid).toBe(true);
    expect(names(set.kinds)).toEqual(['red 5', 'red 6', 'red 7']);
    expect(set.changed).toEqual([false, true, false]);
  });

  it('fixes a colour that can’t repeat in a group', () => {
    const reads = [sure(7, 1), sure(7, 2), read({ 7: 0.97 }, { 1: 0.6, 3: 0.35 })];
    const set = readSet(reads);
    expect(names(set.kinds)).toEqual(['red 7', 'blue 7', 'orange 7']);
    expect(set.changed).toEqual([false, false, true]);
  });

  it('keeps jokers, and reads runs backwards too (a set facing the other way)', () => {
    expect(readSet([sure(5, 2), read({ J: 0.95 }), sure(7, 2)]).kinds).toEqual([kindOf(2, 5), JOKER_INDEX, kindOf(2, 7)]);
    expect(names(readSet([sure(9, 0), sure(8, 0), sure(7, 0)]).kinds)).toEqual(['black 9', 'black 8', 'black 7']);
  });

  it('doesn’t force a set that reads as nothing like one', () => {
    const set = readSet([sure(2, 0), sure(9, 1), sure(5, 3)]);
    expect(set.valid).toBe(false);
    expect(names(set.kinds)).toEqual(['black 2', 'red 9', 'orange 5']);
  });
});

describe('the whole scan', () => {
  it('allows only two of each tile', () => {
    const reads = [sure(5, 1), sure(5, 1), read({ 5: 0.7, 3: 0.25 }, { 1: 0.97 })];
    const tiles = readRack(reads);
    expect(names(tiles.map((t) => t.kind))).toEqual(['red 5', 'red 5', 'red 3']);
    expect(tiles.map((t) => t.changed)).toEqual([false, false, true]);
    // Tiles already elsewhere count too.
    expect(names(readRack([sure(5, 1)], [kindOf(1, 5), kindOf(1, 5)]).map((t) => t.kind))).not.toContain('red 5');
    expect(limitCopies([], [])).toEqual([]);
  });

  it('reads a table into sets', () => {
    const boxes = [...row(0, 0, 3), ...row(0, 60, 3)];
    const reads = [sure(3, 0), sure(4, 0), read({ 2: 0.5, 5: 0.45 }, { 0: 0.97 }), sure(10, 1), sure(10, 2), sure(10, 3)]
      .map((r, i) => ({ ...r, box: boxes[i] }));
    const sets = readTable(reads);
    expect(sets.map((s) => s.valid)).toEqual([true, true]);
    expect(sets.map((s) => names(s.tiles.map((t) => t.kind)))).toEqual([['black 3', 'black 4', 'black 5'], ['red 10', 'blue 10', 'orange 10']]);
    expect(sets[0].tiles[2]).toMatchObject({ changed: true, sure: false });
  });

  it('turns kinds into tiles, two copies at most', () => {
    const red5 = kindOf(1, 5);
    expect(tilesFor([red5, red5, red5])).toEqual([TILES[red5 * 2], TILES[red5 * 2 + 1], null]);
    expect(tilesFor([JOKER_INDEX], [TILES[104]])).toEqual([TILES[105]]);
  });
});

describe('a closer look at small tiles', () => {
  it('covers the photo with overlapping squares, at most 9', () => {
    const looks = closerLooks(4000, 3000, 60);
    expect(looks.length).toBeGreaterThan(1);
    expect(looks.length).toBeLessThanOrEqual(9);
    expect(Math.min(...looks.map((l) => l.x))).toBe(0);
    expect(Math.max(...looks.map((l) => l.x + l.width))).toBe(4000);
    expect(Math.max(...looks.map((l) => l.y + l.height))).toBe(3000);
    // Big tiles need no closer look.
    expect(closerLooks(1000, 800, 200)).toEqual([{ x: 0, y: 0, width: 1000, height: 800 }]);
  });

  it('drops tiles cut off at a square’s inside edges, and moves the rest into the photo', () => {
    const region = { x: 500, y: 0, width: 1000, height: 1000 };
    const kept = wholeTilesIn([box(0, 100, 40, 160), box(400, 0, 440, 60), box(970, 500, 1000, 560)], region, 2000, 1000);
    // Cut on the left (inside the photo) and on the right: dropped. Touching the photo's top edge: kept.
    expect(kept).toEqual([box(900, 0, 940, 60)]);
  });
});
