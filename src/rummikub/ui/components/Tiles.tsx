// Rummikub tiles drawn in HTML: cream tiles with colored numbers, like the real ones, plus sets, the table
// and a rack. Every tile and set also has a spoken name, so colors are never the only clue.
import { type TableSet, shapeOf } from '../../core/sets.ts';
import { COLOR_NAMES, type Tile, colorOfKind, compareByColor, compareByNumber, numberOfKind, tileName } from '../../core/tiles.ts';

export type TileSize = 'xs' | 'sm' | 'md';
export type TileSort = 'color' | 'number';

export const SORT_OPTIONS: readonly { readonly value: TileSort; readonly label: string }[] = [
  { value: 'color', label: 'Color' },
  { value: 'number', label: 'Number' },
];

export function JokerFace() {
  return (
    <svg class="rtile-joker" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8" />
      <circle cx="7.2" cy="8" r="1.25" fill="currentColor" />
      <circle cx="12.8" cy="8" r="1.25" fill="currentColor" />
      <path d="M6.2 11.6q3.8 3.8 7.6 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
    </svg>
  );
}

interface TileViewProps {
  readonly tile: Tile;
  readonly size?: TileSize;
  readonly selected?: boolean;
  /** A gold ring: tiles from your rack in a plan, or tiles new since your last turn. */
  readonly mark?: boolean;
  readonly dim?: boolean;
  /** Makes the tile a button. */
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  /** What a screen reader says, if not just the tile's name. */
  readonly label?: string;
}

export function TileView({ tile, size = 'md', selected, mark, dim, onClick, disabled, label }: TileViewProps) {
  const cls = `rtile ${size} ${tile.joker ? 'joker' : `c${tile.color}`}${selected ? ' selected' : ''}${mark ? ' mark' : ''}${dim ? ' dim' : ''}`;
  const face = tile.joker ? <JokerFace /> : <span class="rtile-n">{tile.number}</span>;
  const name = tileName(tile) + (mark ? ' (new)' : '');
  if (onClick) {
    return (
      <button type="button" class={cls} onClick={onClick} disabled={disabled} aria-pressed={selected} aria-label={label ?? tileName(tile)}>
        {face}
      </button>
    );
  }
  return <span class={cls} role="img" aria-label={label ?? name}>{face}</span>;
}

/** A set in words: "red 3–6", "black, red and blue 7s", "black and red 13s with a joker". */
export function setName(set: TableSet): string {
  const shape = shapeOf(set);
  if (!shape) return set.map(tileName).join(', ');
  const jokers = set.filter((t) => t.joker).length;
  const withJokers = jokers === 0 ? '' : jokers === 1 ? ' with a joker' : ' with both jokers';
  if (shape.type === 'run') {
    const first = numberOfKind(shape.stands[0]);
    const last = numberOfKind(shape.stands[shape.stands.length - 1]);
    return `${COLOR_NAMES[colorOfKind(shape.stands[0])]} ${first}–${last}${withJokers}`;
  }
  const colors = set.filter((t) => !t.joker).map((t) => COLOR_NAMES[t.color]);
  const number = numberOfKind(shape.stands[0]);
  const list = colors.length === 1 ? colors[0] : `${colors.slice(0, -1).join(', ')} and ${colors[colors.length - 1]}`;
  return `${list} ${number}${colors.length === 1 ? '' : 's'}${withJokers}`;
}

interface SetViewProps {
  readonly set: TableSet;
  readonly size?: TileSize;
  /** Tiles to ring. */
  readonly mark?: ReadonlySet<Tile>;
  readonly dim?: boolean;
}

export function SetView({ set, size = 'sm', mark, dim }: SetViewProps) {
  return (
    <span class={`rset${dim ? ' dim' : ''}`} role="group" aria-label={setName(set)}>
      {set.map((t) => <TileView key={t.id} tile={t} size={size} mark={mark?.has(t)} />)}
    </span>
  );
}

interface TableSetsProps {
  readonly sets: readonly TableSet[];
  readonly size?: TileSize;
  readonly mark?: ReadonlySet<Tile>;
  /** Sets to show faded (e.g. left as they were). */
  readonly dimmed?: (index: number) => boolean;
  readonly empty?: string;
  readonly label?: string;
}

export function TableSets({ sets, size = 'sm', mark, dimmed, empty = 'Nothing on the table yet.', label = 'The table' }: TableSetsProps) {
  return (
    <div class="rsets" role="group" aria-label={label}>
      {sets.length === 0 ? <span class="small muted">{empty}</span> : null}
      {sets.map((set, i) => <SetView key={`${i}-${set[0]?.id}`} set={set} size={size} mark={mark} dim={dimmed?.(i)} />)}
    </div>
  );
}

export function sortTiles(tiles: readonly Tile[], by: TileSort): Tile[] {
  return tiles.slice().sort(by === 'color' ? compareByColor : compareByNumber);
}

interface RackViewProps {
  readonly tiles: readonly Tile[];
  readonly sort: TileSort;
  readonly selected?: readonly Tile[];
  readonly onTap?: (tile: Tile) => void;
  readonly mark?: ReadonlySet<Tile>;
  readonly disabled?: boolean;
  readonly empty?: string;
  readonly label?: string;
}

/** Tiles on a rack, sorted, as buttons when they can be tapped. */
export function RackView({ tiles, sort, selected, onTap, mark, disabled, empty = 'No tiles.', label = 'Your rack' }: RackViewProps) {
  const sorted = sortTiles(tiles, sort);
  return (
    <div class="rrack" role="group" aria-label={label}>
      {sorted.length === 0 ? <span class="small muted">{empty}</span> : null}
      {sorted.map((t) => (
        <TileView key={t.id} tile={t} size="md" selected={selected?.includes(t)} mark={mark?.has(t)}
          onClick={onTap ? () => onTap(t) : undefined} disabled={disabled} />
      ))}
    </div>
  );
}

/** Tiles inline in a sentence, as small tiles. */
export function InlineTiles({ tiles }: { readonly tiles: readonly Tile[] }) {
  return (
    <span class="rinline">
      {tiles.map((t) => <TileView key={t.id} tile={t} size="xs" />)}
    </span>
  );
}
