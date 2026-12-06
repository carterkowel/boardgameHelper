// Rummikub tiles: the numbers 1 to 13 in four colors, two copies of each, plus two jokers (106 tiles).

export type Color = 0 | 1 | 2 | 3;
export const COLORS: readonly Color[] = [0, 1, 2, 3];
export const COLOR_NAMES: readonly string[] = ['black', 'red', 'blue', 'orange'];
/** One letter per color for compact text (K is black, as in printing). */
export const COLOR_LETTERS: readonly string[] = ['K', 'R', 'B', 'O'];

/** Number of different numbered tiles: 4 colors × 13 numbers. */
export const KINDS = 52;
export const JOKER_COUNT = 2;
export const TILE_COUNT = KINDS * 2 + JOKER_COUNT;
export const RACK_SIZE = 14;

/**
 * A Rummikub tile. Every tile is one of the 106 shared objects in TILES, so two tiles are the same physical
 * tile exactly when `a === b`. The two copies of a numbered tile have the same `kind`.
 */
export interface Tile {
  /** 0–105. Numbered tiles are kind × 2 + copy; the jokers are 104 and 105. */
  readonly id: number;
  /** 0–51 (color × 13 + number − 1) for numbered tiles, −1 for a joker. */
  readonly kind: number;
  /** For numbered tiles only. */
  readonly color: Color;
  /** 1–13 for numbered tiles, 0 for a joker. */
  readonly number: number;
  readonly joker: boolean;
}

export function kindOf(color: Color, number: number): number {
  return color * 13 + number - 1;
}

export function colorOfKind(kind: number): Color {
  return Math.floor(kind / 13) as Color;
}

export function numberOfKind(kind: number): number {
  return (kind % 13) + 1;
}

function makeTiles(): readonly Tile[] {
  const tiles: Tile[] = [];
  for (let kind = 0; kind < KINDS; kind++) {
    for (let copy = 0; copy < 2; copy++) {
      tiles.push(Object.freeze({ id: kind * 2 + copy, kind, color: colorOfKind(kind), number: numberOfKind(kind), joker: false }));
    }
  }
  for (let j = 0; j < JOKER_COUNT; j++) tiles.push(Object.freeze({ id: KINDS * 2 + j, kind: -1, color: 0, number: 0, joker: true }));
  return Object.freeze(tiles);
}

/** All 106 tiles, indexed by id. */
export const TILES: readonly Tile[] = makeTiles();
export const JOKERS: readonly Tile[] = TILES.slice(KINDS * 2);

export function tileOf(color: Color, number: number, copy = 0): Tile {
  return TILES[kindOf(color, number) * 2 + copy];
}

/** Points a tile is worth on a rack at the end of a game (a joker costs 30). */
export function rackPoints(tile: Tile): number {
  return tile.joker ? 30 : tile.number;
}

export function rackTotal(tiles: readonly Tile[]): number {
  return tiles.reduce((sum, t) => sum + rackPoints(t), 0);
}

/** Short label, e.g. "R7" or "J". */
export function tileCode(tile: Tile): string {
  return tile.joker ? 'J' : COLOR_LETTERS[tile.color] + tile.number;
}

/** Spoken name, e.g. "red 7" or "joker". */
export function tileName(tile: Tile): string {
  return tile.joker ? 'joker' : `${COLOR_NAMES[tile.color]} ${tile.number}`;
}

export function kindName(kind: number): string {
  return `${COLOR_NAMES[colorOfKind(kind)]} ${numberOfKind(kind)}`;
}

/**
 * Tiles from text like "R7 R8 K13 J" (K black, R red, B blue, O orange, J joker). Repeats use the second
 * copy of a tile. For tests and examples.
 */
export function parseTiles(text: string, taken: Set<Tile> = new Set()): Tile[] {
  const out: Tile[] = [];
  for (const word of text.trim().split(/[\s,]+/).filter(Boolean)) {
    const code = word.toUpperCase();
    let tile: Tile | undefined;
    if (code === 'J') {
      tile = JOKERS.find((j) => !taken.has(j));
    } else {
      const match = code.match(/^([KRBO])(1[0-3]|[1-9])$/);
      if (!match) throw new Error(`Can't read tile "${word}"`);
      const kind = kindOf(COLOR_LETTERS.indexOf(match[1]) as Color, Number(match[2]));
      tile = [TILES[kind * 2], TILES[kind * 2 + 1]].find((t) => !taken.has(t));
    }
    if (!tile) throw new Error(`No copy of "${word}" left`);
    taken.add(tile);
    out.push(tile);
  }
  return out;
}

/** Display order: by color, then number; jokers last. */
export function compareByColor(a: Tile, b: Tile): number {
  if (a.joker !== b.joker) return a.joker ? 1 : -1;
  return a.kind - b.kind || a.id - b.id;
}

/** Display order: by number, then color; jokers last. */
export function compareByNumber(a: Tile, b: Tile): number {
  if (a.joker !== b.joker) return a.joker ? 1 : -1;
  return a.number - b.number || a.color - b.color || a.id - b.id;
}

/** How many of each kind (index 0–51) and of jokers (index 52). */
export type Counts = Uint8Array;
export const JOKER_INDEX = KINDS;

export function countsOf(tiles: readonly Tile[]): Counts {
  const counts = new Uint8Array(KINDS + 1);
  for (const t of tiles) counts[t.joker ? JOKER_INDEX : t.kind]++;
  return counts;
}

/** The full set of tiles, shuffled by the caller. */
export function allTiles(): Tile[] {
  return TILES.slice();
}
