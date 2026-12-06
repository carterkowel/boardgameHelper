// Turning a play the solver found (tile counts) into actual tiles on the table.
import type { TableSet } from '../core/sets.ts';
import { type Tile, JOKER_INDEX, countsOf } from '../core/tiles.ts';
import type { Play } from './play.ts';

export interface PlayedTable {
  /** The whole table after the play. */
  readonly table: TableSet[];
  /** The sets of the initial meld, if this play makes it. */
  readonly meld: TableSet[] | null;
  /** The rack tiles played. */
  readonly played: Tile[];
}

function take(pool: Tile[], kind: number): Tile | null {
  const i = pool.findIndex((t) => (kind === JOKER_INDEX ? t.joker : !t.joker && t.kind === kind));
  return i < 0 ? null : pool.splice(i, 1)[0];
}

/**
 * The table after a play, with actual tiles. Quick, but makes no effort to keep sets as they were; use
 * explainPlay to show a play to a person.
 */
export function playedTable(table: readonly TableSet[], rack: readonly Tile[], play: Play): PlayedTable {
  const rackPool = rack.slice();
  const meld = play.meld
    ? play.meld.arrangement.sets.map((set) => set.cells.map((c) => take(rackPool, c.joker ? JOKER_INDEX : c.kind)!))
    : null;
  const meldCounts = countsOf(meld?.flat() ?? []);
  const rest: Tile[] = [];
  play.played.forEach((n, k) => {
    for (let i = 0; i < n - meldCounts[k]; i++) rest.push(take(rackPool, k)!);
  });
  const played = [...(meld?.flat() ?? []), ...rest];
  // Table tiles for the cells the solver had to place; rack tiles (the meld's too) for the rest.
  const tablePool = table.flat();
  const playedPool = played.slice();
  const after = play.table.sets.map((set) =>
    set.cells.map((cell) => {
      const kind = cell.joker ? JOKER_INDEX : cell.kind;
      return (cell.optional ? null : take(tablePool, kind)) ?? take(playedPool, kind)!;
    }),
  );
  return { table: after, meld, played };
}
