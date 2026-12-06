// Entering tiles: pick a color, then tap numbers. The color stays picked, so a run takes one tap a tile.
// There are two of each tile and two jokers, so a tile is greyed out once both copies are in use.
import { useState } from 'preact/hooks';
import { type Color, COLORS, COLOR_NAMES, JOKERS, type Tile, TILES, kindOf } from '../../core/tiles.ts';
import { JokerFace } from './Tiles.tsx';

/** A copy of the tile not in use yet, or null if both are. */
export function freeTile(kind: number | 'joker', used: ReadonlySet<Tile>): Tile | null {
  if (kind === 'joker') return JOKERS.find((j) => !used.has(j)) ?? null;
  return [TILES[kind * 2], TILES[kind * 2 + 1]].find((t) => !used.has(t)) ?? null;
}

interface TilePickerProps {
  /** Tiles already in use (on the rack, the table, the set being made). */
  readonly used: ReadonlySet<Tile>;
  readonly onPick: (tile: Tile) => void;
  readonly label?: string;
}

export function TilePicker({ used, onPick, label = 'Pick a tile' }: TilePickerProps) {
  const [color, setColor] = useState<Color>(1);
  const joker = freeTile('joker', used);
  return (
    <div class="tile-picker" role="group" aria-label={label}>
      <div class="tp-colors" role="group" aria-label="Color">
        {COLORS.map((c) => (
          <button key={c} type="button" class={`tp-color c${c}`} aria-pressed={c === color} onClick={() => setColor(c)}>
            {COLOR_NAMES[c]}
          </button>
        ))}
      </div>
      <div class="tp-numbers">
        {Array.from({ length: 13 }, (_, i) => {
          const number = i + 1;
          const tile = freeTile(kindOf(color, number), used);
          return (
            <button key={number} type="button" class={`rtile md c${color}`} disabled={!tile}
              aria-label={`${COLOR_NAMES[color]} ${number}`} onClick={() => tile && onPick(tile)}>
              <span class="rtile-n">{number}</span>
            </button>
          );
        })}
        <button type="button" class="rtile md joker" disabled={!joker} aria-label="joker" onClick={() => joker && onPick(joker)}>
          <JokerFace />
        </button>
      </div>
    </div>
  );
}
