// The table rules that change what can be played, on top of the solver:
//  - with `playAfterMeld` off, the turn of your initial meld is that meld and nothing else;
//  - with `freeJokers` off (the official rule), a joker on the table stays the tile it stands for, unless a
//    player swaps that tile in from their rack; the freed joker must then go back on the table that turn.
//
// For the solver, a joker that stays is replaced by a stand-in: a tile of the kind it stands for. Every way of
// reading the jokers on the table and of swapping them is tried (there are only two jokers), and the best play
// is kept. With the house rules (free jokers, playing on after the meld) this is exactly the plain solver.
import type { TableRules } from '../core/game.ts';
import { type TableSet, displayOrder, jokerReadings } from '../core/sets.ts';
import { type Counts, type Tile, KINDS, colorOfKind, countsOf, numberOfKind } from '../core/tiles.ts';
import { arrange } from './arrange.ts';
import { type Explanation, type Step, explainPlay } from './explain.ts';
import { arrangementPoints } from './meld.ts';
import { type Play, bestPlay } from './play.ts';
import { playedTable } from './realize.ts';

const NO_TILES: Counts = new Uint8Array(KINDS + 1);

export interface Swap {
  /** The rack tile swapped in. */
  readonly tile: Tile;
  readonly joker: Tile;
  /** The joker's set before and after the swap. */
  readonly before: TableSet;
  readonly after: TableSet;
}

/** One way of treating the jokers on the table. */
export interface Variant {
  /** The table as the solver sees it: stand-ins for jokers that stay, swapped-in tiles where jokers were. */
  readonly table: readonly TableSet[];
  /** Sets left exactly as they are: a joker whose stand-in would be a third copy of a tile. */
  readonly frozen: readonly TableSet[];
  /** The rack without the tiles swapped in. */
  readonly rack: readonly Tile[];
  /** Jokers freed by swaps: they must go back on the table this turn. */
  readonly loose: readonly Tile[];
  readonly swaps: readonly Swap[];
  /** Each stand-in, and the joker it stands in for. */
  readonly standIns: ReadonlyMap<Tile, Tile>;
}

let nextStandIn = 1000;
function standIn(kind: number): Tile {
  return { id: nextStandIn++, kind, color: colorOfKind(kind), number: numberOfKind(kind), joker: false };
}

function plain(table: readonly TableSet[], rack: readonly Tile[]): Variant {
  return { table, frozen: [], rack, loose: [], swaps: [], standIns: new Map() };
}

/** The ways to treat the jokers on the table: just the table as it is, unless jokers can only be swapped. */
export function variants(table: readonly TableSet[], rack: readonly Tile[], rules: Pick<TableRules, 'freeJokers'>): Variant[] {
  if (rules.freeJokers || !table.some((set) => set.some((t) => t.joker))) return [plain(table, rack)];
  const copies = countsOf([...table.flat(), ...rack].filter((t) => !t.joker));
  const out: Variant[] = [];
  const walk = (i: number, v: { table: TableSet[]; frozen: TableSet[]; rack: Tile[]; loose: Tile[]; swaps: Swap[]; standIns: Map<Tile, Tile>; extra: number[] }): void => {
    if (i === table.length) {
      out.push({ table: v.table, frozen: v.frozen, rack: v.rack, loose: v.loose, swaps: v.swaps, standIns: v.standIns });
      return;
    }
    const set = table[i];
    const jokers = set.filter((t) => t.joker);
    if (jokers.length === 0) return walk(i + 1, { ...v, table: [...v.table, set] });
    const frozen = (): void => walk(i + 1, { ...v, frozen: [...v.frozen, set] });
    const readings = jokerReadings(set);
    if (readings.length === 0) return frozen();
    let froze = false;
    for (const kinds of readings) {
      for (let mask = 0; mask < 1 << jokers.length; mask++) {
        let rackLeft = v.rack;
        const extra = v.extra.slice();
        const standIns = new Map(v.standIns);
        const swaps: Swap[] = [];
        const replace = new Map<Tile, Tile>();
        let ok = true;
        let tooMany = false;
        jokers.forEach((joker, m) => {
          const kind = kinds[m];
          if (mask & (1 << m)) {
            const tile = rackLeft.find((t) => !t.joker && t.kind === kind);
            if (!tile) ok = false;
            else {
              rackLeft = rackLeft.filter((t) => t !== tile);
              replace.set(joker, tile);
              swaps.push({ tile, joker, before: set, after: [] });
            }
          } else {
            if (copies[kind] + extra[kind] >= 2) tooMany = true;
            extra[kind]++;
            const s = standIn(kind);
            standIns.set(s, joker);
            replace.set(joker, s);
          }
        });
        if (!ok) continue;
        if (tooMany) {
          // Leave the set as it is rather than read a third copy of a tile into it (rare).
          if (!froze) frozen();
          froze = true;
          continue;
        }
        const after = displayOrder(set.map((t) => replace.get(t) ?? t));
        walk(i + 1, {
          table: [...v.table, after],
          frozen: v.frozen,
          rack: rackLeft,
          loose: [...v.loose, ...swaps.map((s) => s.joker)],
          swaps: [...v.swaps, ...swaps.map((s) => ({ ...s, after }))],
          standIns,
          extra,
        });
      }
    }
  };
  walk(0, { table: [], frozen: [], rack: rack.slice(), loose: [], swaps: [], standIns: new Map(), extra: new Array<number>(KINDS + 1).fill(0) });
  // Plays without swaps first, so a swap is only suggested when it gets more down.
  return out.sort((a, b) => a.swaps.length - b.swaps.length);
}

export interface RulesPlay {
  readonly variant: Variant;
  /** The solver's play for the variant: its rack tiles, not the swaps. */
  readonly play: Play;
  /** Rack tiles played, swaps included. */
  readonly playedCount: number;
  readonly score: number;
  /** An initial meld that is the whole turn (playing on after it isn't allowed). */
  readonly meldOnly: boolean;
}

export interface WeightOptions {
  /** Score for playing each tile, by kind (default 1 each), and for playing a joker (default 1). */
  readonly weights?: ArrayLike<number>;
  readonly jokerWeight?: number;
}

const tileWeight = (t: Tile, o: WeightOptions) => (t.joker ? (o.jokerWeight ?? 1) : o.weights ? o.weights[t.kind] : 1);

/** The best play under the rules (by default, the most tiles), or null to draw. */
export function bestPlayUnder(
  table: readonly TableSet[], rack: readonly Tile[], melded: boolean, rules: TableRules, options: WeightOptions = {},
): RulesPlay | null {
  if (!melded && !rules.playAfterMeld) {
    const arrangement = arrange({ forced: NO_TILES, optional: countsOf(rack), ...options, minPoints: rules.meldPoints });
    if (!arrangement || arrangement.placedCount === 0 || arrangement.score <= 0) return null;
    const meld = { arrangement, points: arrangementPoints(arrangement), tiles: arrangement.placedCount };
    const play: Play = { meld, table: arrangement, played: arrangement.placed, playedCount: arrangement.placedCount, score: arrangement.score };
    return { variant: plain(table, rack), play, playedCount: play.playedCount, score: play.score, meldOnly: true };
  }
  let best: RulesPlay | null = null;
  for (const v of variants(table, rack, rules)) {
    const forced = countsOf([...v.table.flat(), ...v.loose]);
    let play = bestPlay(forced, countsOf(v.rack), { melded, meldPoints: rules.meldPoints, ...options });
    if (!play && v.swaps.length && melded) {
      // Nothing else goes down: the swaps on their own, if the freed jokers fit back on the table.
      const arrangement = arrange({ forced, optional: NO_TILES });
      if (arrangement) play = { meld: null, table: arrangement, played: NO_TILES, playedCount: 0, score: 0 };
    }
    if (!play) continue;
    const score = play.score + v.swaps.reduce((sum, s) => sum + tileWeight(s.tile, options), 0);
    if (score <= 0) continue;
    if (!best || score > best.score + 1e-9) best = { variant: v, play, playedCount: play.playedCount + v.swaps.length, score, meldOnly: false };
  }
  return best;
}

const back = (v: Variant) => (set: TableSet): TableSet => set.map((t) => v.standIns.get(t) ?? t);

/** The table after the play, with actual tiles (quick; explainUnder keeps sets as they were for people). */
export function realizeUnder(rp: RulesPlay, table: readonly TableSet[]): { table: TableSet[]; meld: TableSet[] | null; played: Tile[] } {
  const { variant: v, play } = rp;
  if (rp.meldOnly) {
    const r = playedTable([], v.rack, play);
    return { table: [...table, ...r.table], meld: r.meld, played: r.played };
  }
  const r = playedTable(v.loose.length ? [...v.table, v.loose] : v.table, v.rack, play);
  return { table: [...v.frozen, ...r.table.map(back(v))], meld: r.meld, played: [...v.swaps.map((s) => s.tile), ...r.played] };
}

/** The play as steps for a person, under the rules. */
export function explainUnder(rp: RulesPlay, table: readonly TableSet[], rack: readonly Tile[]): Explanation {
  const { variant: v, play } = rp;
  if (rp.meldOnly) {
    const r = realizeUnder(rp, table);
    const meld = r.meld ?? [];
    return {
      steps: [{ type: 'meld', sets: meld }],
      table: [
        ...table.map((set) => ({ tiles: displayOrder(set), fromRack: new Set<Tile>(), changed: false })),
        ...meld.map((set) => ({ tiles: set, fromRack: new Set(set), changed: true })),
      ],
      played: r.played,
    };
  }
  if (v.swaps.length === 0 && v.standIns.size === 0 && v.frozen.length === 0) return explainPlay(table, rack, play);
  // The freed jokers are placed like rack tiles.
  const loose = countsOf(v.loose);
  const withLoose: Play = { ...play, played: play.played.map((n, k) => n + loose[k]), playedCount: play.playedCount + v.loose.length };
  const e = explainPlay(v.table, [...v.rack, ...v.loose], withLoose);
  const b = back(v);
  const steps: Step[] = e.steps.map((step): Step => {
    switch (step.type) {
      case 'meld': return step;
      case 'add': return { ...step, set: b(step.set), result: b(step.result) };
      case 'new': return { ...step, set: b(step.set) };
      case 'rearrange': return { ...step, from: step.from.map(b), into: step.into.map(b) };
      case 'swap': return step;
    }
  });
  // Swaps come straight after the initial meld (if this turn makes it), before anything else.
  const swaps: Step[] = v.swaps.map((s) => ({ type: 'swap', tile: s.tile, joker: s.joker, before: s.before, after: b(s.after) }));
  steps.splice(steps.findIndex((s) => s.type === 'meld') + 1, 0, ...swaps);
  const swapped = new Set(v.swaps.map((s) => s.tile));
  const freed = new Set(v.loose);
  return {
    steps,
    table: [
      ...v.frozen.map((set) => ({ tiles: set, fromRack: new Set<Tile>(), changed: false })),
      ...e.table.map((p) => {
        const tiles = b(p.tiles);
        const mine = tiles.filter((t) => swapped.has(t));
        return { tiles, fromRack: new Set([...p.fromRack, ...mine]), changed: p.changed || mine.length > 0 };
      }),
    ],
    played: [...v.swaps.map((s) => s.tile), ...e.played.filter((t) => !freed.has(t))],
    freed,
  };
}
