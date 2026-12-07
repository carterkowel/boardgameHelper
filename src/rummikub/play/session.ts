// A Rummikub game against the computer, stored as its settings plus the list of moves made.
// Replaying the moves rebuilds the exact game, so a game survives closing the browser.
import { loadJson, removeKey, saveJson } from '../../app/storage.ts';
import { type StrategyKey, chooseMove } from '../ai/bots.ts';
import { type GameState, HOUSE_RULES, type Move, type PlayMove, type TableRules, applyMove, newGame } from '../core/game.ts';
import { type TableSet, displayOrder } from '../core/sets.ts';
import { type Counts, type Tile, KINDS, TILES, countsOf } from '../core/tiles.ts';
import { arrange } from '../solver/arrange.ts';
import type { Explanation } from '../solver/explain.ts';
import { strategyRows } from '../data/stats.ts';
import { type Meld, bestMeldPoints, findMeld } from '../solver/meld.ts';
import type { Play } from '../solver/play.ts';
import { type RulesPlay, bestPlayUnder, explainUnder, realizeUnder, variants } from '../solver/rules.ts';

export const HUMAN = 0;

export type RummikubLevel = 'beginner' | 'standard' | 'expert';

export interface LevelInfo {
  readonly level: RummikubLevel;
  readonly name: string;
  readonly strategy: StrategyKey;
  readonly blurb: string;
}

export const LEVELS: readonly LevelInfo[] = [
  {
    level: 'beginner',
    name: 'Beginner',
    strategy: 'simple',
    blurb: 'Puts down sets from its rack and adds tiles to the ends of sets. Never rearranges the table.',
  },
  {
    level: 'standard',
    name: 'Standard',
    strategy: 'most',
    blurb: 'Gets as many tiles down as it can every turn, rearranging the table whenever that helps.',
  },
  {
    level: 'expert',
    name: 'Expert',
    strategy: 'patient',
    blurb: 'Plays the strategy that won most often in simulated games with the same number of players.',
  },
];

export function levelInfo(level: RummikubLevel): LevelInfo {
  return LEVELS.find((l) => l.level === level) ?? LEVELS[1];
}

/** The strategy that won most often in the simulations with this many players. */
export function bestStrategy(players: number): StrategyKey {
  const rows = strategyRows(players);
  if (rows.length === 0) return 'patient';
  return rows.reduce((a, b) => (b.winRate > a.winRate ? b : a)).key as StrategyKey;
}

export function strategyFor(level: RummikubLevel, players: number): StrategyKey {
  return level === 'expert' ? bestStrategy(players) : levelInfo(level).strategy;
}

/** Moves by tile id, so a saved game is plain JSON. */
export type PlayAction =
  | { readonly t: 'draw' }
  | { readonly t: 'play'; readonly table: readonly (readonly number[])[]; readonly meld?: readonly (readonly number[])[] };

export interface SessionConfig {
  readonly seed: number;
  /** 2–4, you included. */
  readonly players: number;
  readonly level: RummikubLevel;
  readonly scoring: boolean;
  readonly hints: boolean;
  readonly firstPlayer: number;
  readonly startedAt: number;
  /** The table rules the game is played with (games saved before there was a choice used the house rules). */
  readonly rules?: TableRules;
}

export interface Session {
  readonly version: 1;
  readonly config: SessionConfig;
  readonly actions: readonly PlayAction[];
  /** The result has been added to the win/loss records. */
  readonly recorded?: boolean;
}

export function startState(config: Pick<SessionConfig, 'seed' | 'players' | 'scoring' | 'firstPlayer' | 'rules'>): GameState {
  return newGame({ players: config.players, scoring: config.scoring, ...HOUSE_RULES, ...config.rules }, config.seed, config.firstPlayer);
}

const ids = (sets: readonly TableSet[]) => sets.map((set) => set.map((t) => t.id));
const tiles = (sets: readonly (readonly number[])[]) => sets.map((set) => set.map((id) => TILES[id]));

export function actionOf(move: Move): PlayAction {
  if (move.type === 'draw') return { t: 'draw' };
  return move.meld ? { t: 'play', table: ids(move.table), meld: ids(move.meld) } : { t: 'play', table: ids(move.table) };
}

export function moveOf(action: PlayAction): Move {
  if (action.t === 'draw') return { type: 'draw' };
  return { type: 'play', table: tiles(action.table), meld: action.meld ? tiles(action.meld) : undefined };
}

export interface Replayed {
  readonly state: GameState;
  /** Moves that replayed cleanly (a saved move that doesn't fit stops the replay). */
  readonly applied: number;
  /** Tiles on the table when you last finished a turn: anything else on the table is new since then. */
  readonly seenTable: ReadonlySet<Tile>;
  /** The tile you drew, if your last turn was a draw. */
  readonly drawn: Tile | null;
}

export function replay(session: Session): Replayed {
  let state = startState(session.config);
  let applied = 0;
  let seenTable: ReadonlySet<Tile> = new Set();
  let drawn: Tile | null = null;
  for (const action of session.actions) {
    try {
      const player = state.turn;
      const pool = state.pool.length;
      state = applyMove(state, moveOf(action));
      if (player === HUMAN) {
        seenTable = new Set(state.table.flat());
        drawn = action.t === 'draw' && state.pool.length < pool ? state.racks[HUMAN][state.racks[HUMAN].length - 1] : null;
      }
      applied++;
    } catch {
      break;
    }
  }
  return { state, applied, seenTable, drawn };
}

/** The computer's move, for the player whose turn it is. */
export function computerAction(state: GameState, level: RummikubLevel): PlayAction {
  return actionOf(chooseMove(state, strategyFor(level, state.rules.players)));
}

// ---------- your move ----------

export type HumanPlay =
  | { readonly ok: true; readonly move: PlayMove; readonly explanation: Explanation }
  | { readonly ok: false; readonly problem: string };

const NO_TILES: Counts = new Uint8Array(KINDS + 1);
const plus = (a: Counts, b: Counts): Counts => a.map((n, k) => n + b[k]);
const minus = (a: Counts, b: Counts): Counts => a.map((n, k) => n - b[k]);

/**
 * The play explained as steps. If the explanation fails (it shouldn't), the play is still made, shown as
 * the table afterwards without steps.
 */
export function explained(table: readonly TableSet[], rack: readonly Tile[], rp: RulesPlay): Explanation {
  try {
    return explainUnder(rp, table, rack);
  } catch {
    const after = realizeUnder(rp, table);
    const fromRack = new Set(after.played);
    return {
      steps: after.meld ? [{ type: 'meld', sets: after.meld }] : [],
      table: after.table.map((set) => ({ tiles: displayOrder(set), fromRack: new Set(set.filter((t) => fromRack.has(t))), changed: true })),
      played: after.played,
    };
  }
}

/** Names of tiles for a sentence: "red 7", "red 7 and blue 3", "red 7, blue 3 and joker" (after "your" or "the"). */
export function listTiles(list: readonly Tile[]): string {
  const names = list.map((t) => (t.joker ? 'joker' : `${['black', 'red', 'blue', 'orange'][t.color]} ${t.number}`));
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Play exactly the selected rack tiles, arranging the table as needed. Before your initial meld, the
 * selected tiles must include sets worth 30 on their own; after it goes down, the rest can join the table
 * (unless the rules make the meld the whole turn).
 */
export function humanPlay(state: GameState, selected: readonly Tile[]): HumanPlay {
  if (selected.length === 0) return { ok: false, problem: 'Tap the tiles you want to play first.' };
  const player = state.turn;
  const { rules } = state;
  const meldPoints = rules.meldPoints;
  const chosen = countsOf(selected);
  const melded = state.melded[player];
  let meld: Meld | null = null;
  if (!melded) {
    meld = findMeld(chosen, 'most', meldPoints);
    if (!meld) {
      const points = bestMeldPoints(chosen);
      return {
        ok: false,
        problem: points === 0
          ? `Your initial meld has to be sets from your own tiles worth ${meldPoints} points, and these tiles don’t make a set.`
          : `Your initial meld has to be sets from your own tiles worth ${meldPoints} points. The best these tiles make is ${points}.`,
      };
    }
    if (!rules.playAfterMeld) {
      const extra = selected.length - meld.tiles;
      const rp = extra === 0 ? bestPlayUnder(state.table, selected, false, rules) : null;
      if (!rp || rp.playedCount !== selected.length) {
        return {
          ok: false,
          problem: `On the turn of your initial meld you can only put down sets of your own. Keep the other ${extra === 1 ? 'tile' : `${extra} tiles`} for a later turn.`,
        };
      }
      return finish(state, selected, rp);
    }
  }
  // Each way of treating the jokers on the table (just one, unless only a swap frees a joker).
  const all = variants(state.table, selected, rules);
  for (const v of all) {
    const arrangement = arrange({ forced: countsOf([...v.table.flat(), ...v.loose, ...v.rack]), optional: NO_TILES });
    if (!arrangement) continue;
    const m = melded ? null : v.swaps.length ? findMeld(countsOf(v.rack), 'most', meldPoints) : meld;
    if (!melded && !m) continue;
    const play: Play = { meld: m, table: arrangement, played: countsOf(v.rack), playedCount: v.rack.length, score: v.rack.length };
    return finish(state, selected, { variant: v, play, playedCount: selected.length, score: selected.length, meldOnly: false });
  }
  // Which tiles are left over when as many as possible go down.
  const v = all[0];
  const table = countsOf([...v.table.flat(), ...v.loose]);
  const meldTiles = meld?.arrangement.placed ?? NO_TILES;
  const fit = arrange({ forced: plus(table, meldTiles), optional: minus(chosen, meldTiles) });
  const left = minus(minus(chosen, meldTiles), fit?.placed ?? NO_TILES);
  const leftOver: Tile[] = [];
  const pool = selected.slice();
  left.forEach((n, k) => {
    for (let i = 0; i < n; i++) {
      const at = pool.findIndex((t) => (k === KINDS ? t.joker : !t.joker && t.kind === k));
      if (at >= 0) leftOver.push(pool.splice(at, 1)[0]);
    }
  });
  if (leftOver.length === 0) {
    return { ok: false, problem: 'These tiles can’t all go on the table: it would mean moving a joker that only a swap can free.' };
  }
  const these = leftOver.length === 1 ? 'doesn’t fit' : 'don’t fit';
  return {
    ok: false,
    problem: `Not all of these tiles can go on the table: the ${listTiles(leftOver)} ${these} anywhere, however the table is arranged.`,
  };
}

function finish(state: GameState, selected: readonly Tile[], rp: RulesPlay): HumanPlay {
  const explanation = explained(state.table, selected, rp);
  const meldStep = explanation.steps.find((s) => s.type === 'meld');
  const move: PlayMove = {
    type: 'play',
    table: explanation.table.map((set) => set.tiles),
    meld: meldStep?.type === 'meld' ? meldStep.sets : undefined,
  };
  return { ok: true, move, explanation };
}

export interface SlowPlay {
  /** The strategy that won most often in the simulations with this many players. */
  readonly key: StrategyKey;
  /** What it plays here; null if it draws. */
  readonly explanation: Explanation | null;
}

export interface Hint {
  /** The play that gets the most tiles down. Null: no play, so draw. */
  readonly explanation: Explanation | null;
  /** Before the initial meld: the most your own sets add up to. */
  readonly meldPoints: number | null;
  /** The best strategy's play, when it holds back something the most-tiles play would put down. */
  readonly slow: SlowPlay | null;
}

/** A strategy's move for the player whose turn it is, explained (null if it draws). */
export function strategyPlay(state: GameState, key: StrategyKey): Explanation | null {
  const move = chooseMove(state, key);
  if (move.type === 'draw') return null;
  const before = new Set(state.table.flat());
  const play = humanPlay(state, move.table.flat().filter((t) => !before.has(t)));
  return play.ok ? play.explanation : null;
}

/** The play that gets the most tiles down, and what the best strategy from the simulations would do instead. */
export function hintFor(state: GameState): Hint {
  const player = state.turn;
  const rack = state.racks[player];
  const melded = state.melded[player];
  const play = bestPlayUnder(state.table, rack, melded, state.rules);
  const explanation = play ? explained(state.table, rack, play) : null;
  let slow: SlowPlay | null = null;
  const key = bestStrategy(state.rules.players);
  // Going out always wins, so there's nothing to hold back then.
  if (explanation && key !== 'most' && explanation.played.length < rack.length) {
    const mine = strategyPlay(state, key);
    const same = mine !== null && mine.played.length === explanation.played.length;
    if (!same) slow = { key, explanation: mine };
  }
  return { explanation, meldPoints: melded ? null : bestMeldPoints(countsOf(rack)), slow };
}

/**
 * A position from a real game, as a game state where it's your turn (for the hints). `fewestOthers` is the
 * fewest tiles any other player has (what the racing strategies watch); by default, nobody is close to going out.
 */
export function positionOf(
  rack: readonly Tile[], table: readonly TableSet[], melded: boolean, players: number, rules: TableRules = HOUSE_RULES, fewestOthers = 14,
): GameState {
  // Only how many tiles the others hold matters, not which.
  const others = Array.from({ length: players - 1 }, (): Tile[] => TILES.slice(0, fewestOthers));
  return {
    rules: { players, scoring: false, ...rules },
    seed: 0,
    racks: [rack, ...others],
    melded: [melded, ...others.map(() => true)],
    table,
    pool: [],
    turn: 0,
    passes: 0,
    log: [],
    result: null,
  };
}

// ---------- results across games ----------

export interface PlayRecord {
  readonly played: number;
  readonly won: number;
}

export type Records = Readonly<Record<string, PlayRecord>>;

export const recordKey = (players: number, level: RummikubLevel) => `${players}-${level}`;

const SESSION_KEY = 'rummikub:session';
const RECORDS_KEY = 'rummikub:records';

export function loadSession(): Session | null {
  const saved = loadJson<Session | null>(SESSION_KEY, null);
  return saved && saved.version === 1 && saved.config && Array.isArray(saved.actions) ? saved : null;
}

export function saveSession(session: Session | null): void {
  if (session) saveJson(SESSION_KEY, session);
  else removeKey(SESSION_KEY);
}

export function loadRecords(): Records {
  return loadJson<Records>(RECORDS_KEY, {});
}

export function addResult(records: Records, config: SessionConfig, state: GameState): Records {
  if (!state.result) return records;
  const key = recordKey(config.players, config.level);
  const before = records[key] ?? { played: 0, won: 0 };
  const won = state.result.winners.includes(HUMAN) ? 1 / state.result.winners.length : 0;
  const next = { ...records, [key]: { played: before.played + 1, won: before.won + won } };
  saveJson(RECORDS_KEY, next);
  return next;
}

// ---------- a running score across games (with scoring on) ----------

export interface RunningScore {
  /** Players in these games. A game with a different number of players starts a new total. */
  readonly players: number;
  readonly games: number;
  /** Total score by seat (you are seat 0). */
  readonly totals: readonly number[];
}

const RUNNING_KEY = 'rummikub:running';

export function loadRunning(): RunningScore | null {
  const saved = loadJson<RunningScore | null>(RUNNING_KEY, null);
  return saved && Array.isArray(saved.totals) && saved.totals.length === saved.players ? saved : null;
}

/** Adds a finished game's scores to the running total (starting a new one if the number of players changed). */
export function addToRunning(state: GameState): RunningScore | null {
  if (!state.result) return loadRunning();
  const players = state.rules.players;
  const before = loadRunning();
  const base = before && before.players === players ? before : { players, games: 0, totals: new Array<number>(players).fill(0) };
  const next: RunningScore = { players, games: base.games + 1, totals: base.totals.map((t, p) => t + state.result!.scores[p]) };
  saveJson(RUNNING_KEY, next);
  return next;
}

export function clearRunning(): void {
  removeKey(RUNNING_KEY);
}

export const STORAGE_KEYS = { session: SESSION_KEY, records: RECORDS_KEY, running: RUNNING_KEY };
