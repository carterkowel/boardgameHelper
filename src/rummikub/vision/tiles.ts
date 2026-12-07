// Reading Rummikub tiles from a photo: the parts that are pure logic (no browser APIs), so they're easy to test.
//
// Two small models do the looking. The finder (a YOLO11n detector with one class, "tile") says where the tiles
// are. The reader looks at a square cut around each tile from the full-size photo and gives the chance of each
// number (1-13, or a joker) and each colour. Then the rules help: a set on the table has to be a valid run or
// group, so when a set doesn't read as one, the likeliest reading that is valid is used instead, and the tiles
// that changed are marked for you to check. And there are only two of each tile.
import { type Detection, type Letterbox, decodeOutput, nonMaxSuppression, unletterbox } from '../../shared/vision/boxes.ts';
import { type Color, JOKER_INDEX, KINDS, type Tile, TILES, colorOfKind, kindOf, numberOfKind } from '../core/tiles.ts';

/** The finder's input: a square this many pixels across. */
export const FINDER_SIZE = 640;
/** The reader's input: a square this many pixels across. */
export const READER_SIZE = 64;
/** The reader's square is this many times the longer side of the tile's box, as in training. */
export const CROP_MARGIN = 1.15;
/** The lowest finder score that counts as a tile. */
export const FINDER_SCORE = 0.35;
/** Tiles smaller than this (in finder pixels) get a closer look. */
export const SMALL_TILE = 36;
/** A tile read with less chance than this is marked for checking. */
export const SURE = 0.7;

const LOG_FLOOR = 1e-6;

// ---------- finding tiles ----------

/** Tiles found in one look: the finder's raw output as boxes in the photo's pixels. */
export function tileBoxes(data: ArrayLike<number>, anchors: number, lb: Letterbox, minScore = FINDER_SCORE): Detection[] {
  return nonMaxSuppression(decodeOutput(data, anchors, minScore, 1), 0.45).map((d) => unletterbox(d, lb));
}

/** A part of the photo, in its pixels. */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The median height of the tiles' boxes (their longer side, for tiles lying on their side). */
export function typicalTileSize(boxes: readonly Detection[]): number {
  if (boxes.length === 0) return 0;
  const sides = boxes.map((b) => Math.max(b.x2 - b.x1, b.y2 - b.y1)).sort((a, b) => a - b);
  return sides[Math.floor(sides.length / 2)];
}

/**
 * Squares for a closer look when the tiles are small in the whole photo: each square shows tiles about twice
 * as big, and they overlap by more than a tile so every tile is whole in at least one of them. At most 9.
 */
export function closerLooks(width: number, height: number, tileSize: number): Region[] {
  const longest = Math.max(width, height);
  // In the whole photo a tile is tileSize * FINDER_SIZE / longest pixels; aim for about SMALL_TILE * 1.5.
  let side = Math.min(longest, Math.max(FINDER_SIZE, (FINDER_SIZE * tileSize) / (SMALL_TILE * 1.5)));
  const starts = (length: number, s: number) => {
    if (length <= s) return [0];
    const overlap = Math.min(s / 2, tileSize * 1.5);
    const n = Math.ceil((length - overlap) / (s - overlap));
    return Array.from({ length: n }, (_, i) => Math.round((i * (length - s)) / (n - 1)));
  };
  let xs = starts(width, side);
  let ys = starts(height, side);
  while (xs.length * ys.length > 9 && side < longest) {
    side = Math.min(longest, side * 1.25);
    xs = starts(width, side);
    ys = starts(height, side);
  }
  return ys.flatMap((y) => xs.map((x) => ({ x, y, width: Math.min(side, width - x), height: Math.min(side, height - y) })));
}

/**
 * Boxes from a closer look, moved into the whole photo's pixels. A box touching an edge of the square that
 * isn't the photo's edge is a tile cut off there: another square sees it whole, so it's dropped.
 */
export function wholeTilesIn(boxes: readonly Detection[], region: Region, photoWidth: number, photoHeight: number): Detection[] {
  const margin = Math.max(2, 0.01 * Math.max(region.width, region.height));
  return boxes.flatMap((b) => {
    const cut = (b.x1 < margin && region.x > 0) || (b.y1 < margin && region.y > 0)
      || (b.x2 > region.width - margin && region.x + region.width < photoWidth)
      || (b.y2 > region.height - margin && region.y + region.height < photoHeight);
    return cut ? [] : [{ ...b, x1: b.x1 + region.x, x2: b.x2 + region.x, y1: b.y1 + region.y, y2: b.y2 + region.y }];
  });
}

/** All the looks together: where two looks found the same tile, the surer box stays. */
export function mergeLooks(looks: readonly (readonly Detection[])[]): Detection[] {
  return nonMaxSuppression(looks.flat(), 0.5);
}

/** Boxes in reading order, as indices: rows top to bottom (a row is tiles whose centres are within half a tile), each left to right. */
export function readingOrder(boxes: readonly Detection[]): number[] {
  const half = typicalTileSize(boxes) / 2;
  const cy = (i: number) => (boxes[i].y1 + boxes[i].y2) / 2;
  const rows: number[][] = [];
  for (const i of boxes.map((_, i) => i).sort((a, b) => cy(a) - cy(b))) {
    const row = rows[rows.length - 1];
    if (row && cy(i) - cy(row[0]) <= half) row.push(i);
    else rows.push([i]);
  }
  return rows.flatMap((row) => row.sort((a, b) => boxes[a].x1 - boxes[b].x1));
}

/** The square to cut from the photo for the reader, around a tile's box. */
export function readerSquare(box: Detection): { readonly x: number; readonly y: number; readonly side: number } {
  const side = Math.max(box.x2 - box.x1, box.y2 - box.y1) * CROP_MARGIN;
  return { x: (box.x1 + box.x2) / 2 - side / 2, y: (box.y1 + box.y2) / 2 - side / 2, side };
}

// ---------- reading tiles ----------

/** What the reader made of one tile. */
export interface TileRead {
  readonly box: Detection;
  /** The chance of each number 1-13 (index 0-12) and of a joker (index 13). */
  readonly numbers: readonly number[];
  /** The chance of each colour: black, red, blue, orange. */
  readonly colours: readonly number[];
}

function softmax(logits: ArrayLike<number>, from: number, count: number): number[] {
  let max = -Infinity;
  for (let i = 0; i < count; i++) max = Math.max(max, logits[from + i]);
  const out = Array.from({ length: count }, (_, i) => Math.exp(logits[from + i] - max));
  const sum = out.reduce((a, b) => a + b, 0);
  return out.map((v) => v / sum);
}

/** The reader's raw output (14 number scores and 4 colour scores per tile) as chances. */
export function readsFrom(boxes: readonly Detection[], numberLogits: ArrayLike<number>, colourLogits: ArrayLike<number>): TileRead[] {
  return boxes.map((box, i) => ({ box, numbers: softmax(numberLogits, i * 14, 14), colours: softmax(colourLogits, i * 4, 4) }));
}

/** The chance a tile is this kind (0-51), or a joker (JOKER_INDEX). */
export function chanceOf(read: TileRead, kind: number): number {
  if (kind === JOKER_INDEX) return read.numbers[13];
  return read.numbers[numberOfKind(kind) - 1] * read.colours[colorOfKind(kind)];
}

/** Every kind, likeliest first. */
export function kindsByChance(read: TileRead): { kind: number; chance: number }[] {
  const all = Array.from({ length: KINDS + 1 }, (_, kind) => ({ kind, chance: chanceOf(read, kind) }));
  return all.sort((a, b) => b.chance - a.chance);
}

export function likeliest(read: TileRead): { kind: number; chance: number } {
  return kindsByChance(read)[0];
}

// ---------- sets on the table ----------

const upright = (b: Detection) => b.y2 - b.y1 >= b.x2 - b.x1;
/** A box about as wide as it is high, as a tile turned partway round has: it doesn't show which way the tile lies. */
const squarish = (b: Detection) => Math.max(b.x2 - b.x1, b.y2 - b.y1) < 1.2 * Math.min(b.x2 - b.x1, b.y2 - b.y1);
const centreOf = (b: Detection) => ({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 });
/** The direction of a line, in degrees from 0 to 180. */
const lineAngle = (dx: number, dy: number) => ((Math.atan2(dy, dx) * 180) / Math.PI + 180) % 180;
const angleApart = (a: number, b: number) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b));
/** Neither across nor up and down the photo: 25 to 65 degrees off. */
const slanted = (angle: number) => angle % 90 >= 25 && angle % 90 <= 65;

/**
 * Tiles side by side in a line are one set. Upright tiles make sets across the photo; tiles lying on their side
 * make sets up and down it. Tiles turned partway round have nearly square boxes that don't show which way they
 * lie, so they follow their nearest neighbours instead: side by side, tiles are closer than the next set over.
 * Returns each set as indices into `boxes`, in order along the set, sets top to bottom.
 */
export function groupIntoSets(boxes: readonly Detection[]): number[][] {
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const centres = boxes.map(centreOf);
  // Each tile's nearest neighbour: how far, and which way.
  const nearest = centres.map((a, i) => {
    let best = { distance: Infinity, angle: 0 };
    centres.forEach((b, j) => {
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      if (j !== i && distance < best.distance) best = { distance, angle: lineAngle(b.x - a.x, b.y - a.y) };
    });
    return best;
  });
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (squarish(a) && squarish(b) && slanted(nearest[i].angle) && slanted(nearest[j].angle)) {
        // Both turned partway round: one set if they're about as close as the nearest neighbours, and that way.
        const dx = centres[j].x - centres[i].x;
        const dy = centres[j].y - centres[i].y;
        const angle = lineAngle(dx, dy);
        const close = Math.hypot(dx, dy) <= 1.3 * Math.min(nearest[i].distance, nearest[j].distance);
        if (close && Math.min(angleApart(angle, nearest[i].angle), angleApart(angle, nearest[j].angle)) <= 20) parent[find(i)] = find(j);
        continue;
      }
      if (upright(a) !== upright(b)) continue;
      // Along the set (x for upright tiles) the gap is small; across it they line up.
      const [along1, along2, across1, across2] = upright(a) ? ['x1', 'x2', 'y1', 'y2'] as const : ['y1', 'y2', 'x1', 'x2'] as const;
      const lined = Math.min(a[across2], b[across2]) - Math.max(a[across1], b[across1]);
      const gap = Math.max(a[along1], b[along1]) - Math.min(a[along2], b[along2]);
      const thickness = Math.min(a[across2] - a[across1], b[across2] - b[across1]);
      const width = Math.min(a[along2] - a[along1], b[along2] - b[along1]);
      if (lined >= 0.5 * thickness && gap <= 0.35 * width) parent[find(i)] = find(j);
    }
  }
  const sets = new Map<number, number[]>();
  boxes.forEach((_, i) => {
    const root = find(i);
    sets.set(root, [...(sets.get(root) ?? []), i]);
  });
  // Reading order: by rows about a tile high (from each set's top edge), then left to right.
  const line = Math.max(1, typicalTileSize(boxes) * 0.75);
  const top = (set: number[]) => Math.floor(Math.min(...set.map((i) => boxes[i].y1)) / line);
  const left = (set: number[]) => Math.min(...set.map((i) => boxes[i].x1));
  return [...sets.values()].map((set) => alongSet(set, centres)).sort((s, t) => top(s) - top(t) || left(s) - left(t));
}

/** A set's tiles in order along the line through their centres: left to right, or top to bottom if it runs up and down. */
function alongSet(set: readonly number[], centres: readonly { x: number; y: number }[]): number[] {
  const points = set.map((i) => centres[i]);
  const mx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const my = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const p of points) {
    xx += (p.x - mx) ** 2;
    yy += (p.y - my) ** 2;
    xy += (p.x - mx) * (p.y - my);
  }
  const t = 0.5 * Math.atan2(2 * xy, xx - yy);
  let dx = Math.cos(t);
  let dy = Math.sin(t);
  if (Math.abs(dy) > Math.abs(dx) ? dy < 0 : dx < 0) {
    dx = -dx;
    dy = -dy;
  }
  const along = (i: number) => centres[i].x * dx + centres[i].y * dy;
  return [...set].sort((i, j) => along(i) - along(j));
}

/** A set as read, after the rules have had their say. */
export interface SetRead {
  /** The kinds (JOKER_INDEX for a joker), in order along the set. */
  readonly kinds: readonly number[];
  /** Tiles whose likeliest reading was changed to make the set valid. */
  readonly changed: readonly boolean[];
  readonly valid: boolean;
}

const logChance = (read: TileRead, kind: number) => Math.log(Math.max(LOG_FLOOR, chanceOf(read, kind)));

/** The best way to fill these slots with the expected tiles or jokers (at most 2), and its score. */
function fit(reads: readonly TileRead[], expected: readonly number[]): { kinds: number[]; score: number } {
  const real = reads.map((r, i) => logChance(r, expected[i]));
  const joker = reads.map((r) => logChance(r, JOKER_INDEX));
  const jokers = reads.map((_, i) => i).filter((i) => joker[i] > real[i]).sort((i, j) => (joker[j] - real[j]) - (joker[i] - real[i])).slice(0, 2);
  const kinds = expected.map((k, i) => (jokers.includes(i) ? JOKER_INDEX : k));
  return { kinds, score: kinds.reduce((s, k, i) => s + (k === JOKER_INDEX ? joker[i] : real[i]), 0) };
}

const PERMUTATIONS = (() => {
  const out: Color[][] = [];
  const walk = (prefix: Color[]): void => {
    if (prefix.length === 4) return;
    for (const c of [0, 1, 2, 3] as Color[]) {
      if (prefix.includes(c)) continue;
      const next = [...prefix, c];
      out.push(next);
      walk(next);
    }
  };
  walk([]);
  return out;
})();

/** The likeliest valid set these tiles can be. If that changes too many of them, their likeliest readings, marked not valid. */
export function readSet(reads: readonly TileRead[]): SetRead {
  const raw = reads.map((r) => likeliest(r).kind);
  const k = reads.length;
  let best: { kinds: number[]; score: number } | null = null;
  const consider = (expected: number[]) => {
    const f = fit(reads, expected);
    if (!best || f.score > best.score) best = f;
  };
  if (k >= 3 && k <= 13) {
    for (const c of [0, 1, 2, 3] as Color[]) {
      for (let start = 1; start + k - 1 <= 13; start++) {
        const up = Array.from({ length: k }, (_, i) => kindOf(c, start + i));
        consider(up);
        consider([...up].reverse()); // a run read from the other side of the table
      }
    }
  }
  if (k === 3 || k === 4) {
    for (let n = 1; n <= 13; n++) {
      for (const colours of PERMUTATIONS) if (colours.length === k) consider(colours.map((c) => kindOf(c, n)));
    }
  }
  const found = best as { kinds: number[]; score: number } | null;
  if (!found) return { kinds: raw, changed: raw.map(() => false), valid: false };
  const changed = found.kinds.map((kind, i) => kind !== raw[i]);
  if (changed.filter(Boolean).length > Math.max(1, Math.floor(k / 3))) return { kinds: raw, changed: raw.map(() => false), valid: false };
  return { kinds: found.kinds, changed, valid: true };
}

// ---------- the whole scan ----------

/** One tile as scanned. */
export interface ScannedTile {
  readonly box: Detection;
  /** Its kind (0-51), or JOKER_INDEX. */
  readonly kind: number;
  /** Read with a high chance, and not changed by the rules. */
  readonly sure: boolean;
  /** Changed from the likeliest reading by the rules (a set has to be valid; only two of each tile). */
  readonly changed: boolean;
}

/** No more than two of any tile: a third gets the least sure one's next likeliest reading that's still free. */
export function limitCopies(tiles: readonly ScannedTile[], reads: readonly TileRead[], taken: readonly number[] = []): ScannedTile[] {
  const out = tiles.slice();
  const count = new Array<number>(KINDS + 1).fill(0);
  for (const k of taken) count[k]++;
  for (const t of out) count[t.kind]++;
  for (let kind = 0; kind <= KINDS; kind++) {
    while (count[kind] > 2) {
      const mine = out.map((t, i) => ({ t, i })).filter(({ t }) => t.kind === kind);
      if (mine.length === 0) break;
      const weakest = mine.reduce((a, b) => (chanceOf(reads[b.i], kind) < chanceOf(reads[a.i], kind) ? b : a));
      const next = kindsByChance(reads[weakest.i]).find((c) => c.kind !== kind && count[c.kind] < 2);
      if (!next) break;
      count[kind]--;
      count[next.kind]++;
      out[weakest.i] = { ...out[weakest.i], kind: next.kind, sure: false, changed: true };
    }
  }
  return out;
}

/** A rack: each tile's likeliest reading, at most two of each. */
export function readRack(reads: readonly TileRead[], taken: readonly number[] = []): ScannedTile[] {
  const tiles = reads.map((r) => {
    const { kind, chance } = likeliest(r);
    return { box: r.box, kind, sure: chance >= SURE, changed: false };
  });
  return limitCopies(tiles, reads, taken);
}

export interface ScannedSet {
  readonly tiles: readonly ScannedTile[];
  readonly valid: boolean;
}

/** The table: tiles grouped into sets, each set the likeliest valid one, at most two of each tile. */
export function readTable(reads: readonly TileRead[], taken: readonly number[] = []): ScannedSet[] {
  const groups = groupIntoSets(reads.map((r) => r.box));
  const sets = groups.map((group) => {
    const setReads = group.map((i) => reads[i]);
    const result = readSet(setReads);
    return {
      valid: result.valid,
      tiles: group.map((i, j) => ({
        box: reads[i].box,
        kind: result.kinds[j],
        changed: result.changed[j],
        sure: !result.changed[j] && chanceOf(reads[i], result.kinds[j]) >= SURE,
      })),
    };
  });
  // The copies limit across the whole table, then back into the sets.
  const order = groups.flat();
  const limited = limitCopies(sets.flatMap((s) => s.tiles), order.map((i) => reads[i]), taken);
  let next = 0;
  return sets.map((s) => ({ valid: s.valid, tiles: s.tiles.map(() => limited[next++]) }));
}

/** Actual tiles for scanned kinds: the first copy not already taken (null when both are). */
export function tilesFor(kinds: readonly number[], taken: Iterable<Tile> = []): (Tile | null)[] {
  const used = new Set<Tile>(taken);
  return kinds.map((kind) => {
    const copies = kind === JOKER_INDEX ? [TILES[KINDS * 2], TILES[KINDS * 2 + 1]] : [TILES[kind * 2], TILES[kind * 2 + 1]];
    const free = copies.find((t) => !used.has(t)) ?? null;
    if (free) used.add(free);
    return free;
  });
}
