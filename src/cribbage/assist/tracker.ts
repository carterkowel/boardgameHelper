// Score tracker for a game with real cards: two players' scores with back pegs, the dealer,
// undo, and a running match record that counts skunks.
import { loadJson, saveJson } from '../../app/storage.ts';
import { type GameResultKind, gamesWorth, resultKind, rulesFor } from '../core/rules.ts';

const TARGET = 121;

export type Side = 0 | 1;

export interface TrackerGame {
  readonly winner: Side;
  readonly kind: GameResultKind;
  readonly loserScore: number;
}

interface Snapshot {
  readonly scores: readonly [number, number];
  readonly backPegs: readonly [number, number];
  readonly dealer: Side | null;
}

export interface TrackerEntry {
  readonly player: Side;
  readonly points: number;
  /** Optional note, e.g. "hand" or "pegging". */
  readonly note: string;
  readonly before: Snapshot;
}

export interface TrackerState {
  readonly version: 1;
  readonly names: readonly [string, string];
  readonly scores: readonly [number, number];
  readonly backPegs: readonly [number, number];
  /** Who deals the current hand, if known. */
  readonly dealer: Side | null;
  /** Which player is you (for advice and win chances). */
  readonly me: Side;
  readonly history: readonly TrackerEntry[];
  readonly games: readonly TrackerGame[];
}

export function newTracker(names: readonly [string, string] = ['You', 'Opponent']): TrackerState {
  return { version: 1, names, scores: [0, 0], backPegs: [0, 0], dealer: null, me: 0, history: [], games: [] };
}

function snapshot(s: TrackerState): Snapshot {
  return { scores: s.scores, backPegs: s.backPegs, dealer: s.dealer };
}

export function winnerOf(s: Pick<TrackerState, 'scores'>): Side | null {
  if (s.scores[0] >= TARGET) return 0;
  if (s.scores[1] >= TARGET) return 1;
  return null;
}

/** Peg points for a player. Scores stop at 121; nothing more can be added once someone has won. */
export function addPoints(s: TrackerState, player: Side, points: number, note = ''): TrackerState {
  if (!Number.isInteger(points) || points <= 0 || winnerOf(s) !== null) return s;
  const scores: [number, number] = [s.scores[0], s.scores[1]];
  const backPegs: [number, number] = [s.backPegs[0], s.backPegs[1]];
  backPegs[player] = scores[player];
  scores[player] = Math.min(TARGET, scores[player] + points);
  return { ...s, scores, backPegs, history: [...s.history, { player, points, note, before: snapshot(s) }] };
}

/** The deal passes to the other player. */
export function passDeal(s: TrackerState): TrackerState {
  const dealer: Side = s.dealer === null ? 0 : ((1 - s.dealer) as Side);
  return { ...s, dealer, history: [...s.history, { player: dealer, points: 0, note: 'deal', before: snapshot(s) }] };
}

export function setDealer(s: TrackerState, dealer: Side): TrackerState {
  if (s.dealer === dealer) return s;
  return { ...s, dealer, history: [...s.history, { player: dealer, points: 0, note: 'deal', before: snapshot(s) }] };
}

export function undo(s: TrackerState): TrackerState {
  const last = s.history.at(-1);
  if (!last) return s;
  return { ...s, ...last.before, history: s.history.slice(0, -1) };
}

/** Record the finished game (if there is one) and start a new one. The loser of a game deals first in the next. */
export function startNewGame(s: TrackerState): TrackerState {
  const winner = winnerOf(s);
  const games = winner === null ? s.games : [...s.games, result(s, winner)];
  const dealer: Side | null = winner === null ? null : ((1 - winner) as Side);
  return { ...s, scores: [0, 0], backPegs: [0, 0], dealer, history: [], games };
}

function result(s: TrackerState, winner: Side): TrackerGame {
  const loserScore = s.scores[1 - winner];
  return { winner, kind: resultKind(rulesFor(2), loserScore), loserScore };
}

export function currentResult(s: TrackerState): TrackerGame | null {
  const winner = winnerOf(s);
  return winner === null ? null : result(s, winner);
}

/** Match totals: games won, and game points with skunks counted double and double skunks four times. */
export function matchTotals(s: TrackerState): { readonly wins: [number, number]; readonly points: [number, number] } {
  const wins: [number, number] = [0, 0];
  const points: [number, number] = [0, 0];
  for (const g of s.games) {
    wins[g.winner]++;
    points[g.winner] += gamesWorth(g.kind);
  }
  return { wins, points };
}

const KEY = 'tracker';

export function loadTracker(): TrackerState | null {
  const saved = loadJson<TrackerState | null>(KEY, null);
  return saved && saved.version === 1 && Array.isArray(saved.scores) ? saved : null;
}

export function saveTracker(s: TrackerState): void {
  saveJson(KEY, s);
}
