// A game against the computer, stored as its settings plus the list of moves made.
// Replaying the moves rebuilds the exact game, so a game survives closing the browser.
import { loadJson, removeKey, saveJson } from '../../app/storage.ts';
import { type Bot, type BotLevel, createBot } from '../ai/bots.ts';
import { discardViewOf, pegViewOf } from '../ai/views.ts';
import { type Card, DECK } from '../core/cards.ts';
import { type GameState, type ScoreSource, countNext, discard, gameResult, newGame, nextDeal, pegCard } from '../core/game.ts';
import { type Rng, randomInt } from '../core/rng.ts';
import { type GameResultKind, gamesWorth, rulesFor } from '../core/rules.ts';
import type { BoardThemeId } from '../ui/components/boardThemes.ts';

export const HUMAN = 0;
export const COMPUTER = 1;

export type PlayAction =
  | { readonly t: 'discard'; readonly p: number; readonly ids: readonly number[] }
  | { readonly t: 'peg'; readonly id: number }
  /** Count the next hand in the show. `claimed` is what the player said their hand was worth. */
  | { readonly t: 'count'; readonly claimed?: number }
  | { readonly t: 'next' };

export interface SessionConfig {
  readonly seed: number;
  readonly firstDealer: number;
  /** The cards cut to decide the first dealer: [yours, the computer's] (card ids). */
  readonly cut: readonly [number, number];
  readonly level: BotLevel;
  readonly muggins: boolean;
  readonly countOwnHands: boolean;
  readonly hints: boolean;
  readonly theme: BoardThemeId;
  readonly startedAt: number;
}

export interface Session {
  readonly version: 1;
  readonly config: SessionConfig;
  readonly actions: readonly PlayAction[];
}

export function startState(config: Pick<SessionConfig, 'seed' | 'firstDealer'>): GameState {
  return newGame({ rules: rulesFor(2), firstDealer: config.firstDealer, seed: config.seed });
}

export function applyAction(state: GameState, action: PlayAction, muggins: boolean): GameState {
  switch (action.t) {
    case 'discard':
      return discard(state, action.p, action.ids.map((id) => DECK[id]));
    case 'peg':
      return pegCard(state, DECK[action.id]);
    case 'count':
      return countNext(state, { claimed: action.claimed, muggins });
    case 'next':
      return nextDeal(state);
  }
}

/** Rebuild the game from its moves. Stops early (and reports it) if a saved move doesn't fit. */
export function replay(session: Session): { state: GameState; applied: number } {
  let state = startState(session.config);
  let applied = 0;
  for (const action of session.actions) {
    try {
      state = applyAction(state, action, session.config.muggins);
      applied++;
    } catch {
      break;
    }
  }
  return { state, applied };
}

/**
 * Cut for first deal: each player cuts a card and the lower card deals (Ace is low).
 * Equal ranks cut again.
 */
export function cutForDeal(rng: Rng): { cut: [number, number]; firstDealer: number } {
  for (;;) {
    const a = randomInt(52, rng);
    let b = randomInt(51, rng);
    if (b >= a) b++;
    if (DECK[a].rank === DECK[b].rank) continue;
    return { cut: [a, b], firstDealer: DECK[a].rank < DECK[b].rank ? HUMAN : COMPUTER };
  }
}

export type Turn =
  | { readonly who: 'human'; readonly kind: 'discard' | 'peg' | 'count' | 'next' }
  | { readonly who: 'computer'; readonly kind: 'discard' | 'peg' }
  | { readonly who: 'nobody'; readonly kind: 'over' };

/** Who has to do what next. The computer throws its cards first, as soon as the deal is out. */
export function whoseTurn(state: GameState): Turn {
  switch (state.phase) {
    case 'discard':
      return state.discarded[COMPUTER] === null ? { who: 'computer', kind: 'discard' } : { who: 'human', kind: 'discard' };
    case 'pegging':
      return state.peg?.toPlay === COMPUTER ? { who: 'computer', kind: 'peg' } : { who: 'human', kind: 'peg' };
    case 'show':
      return { who: 'human', kind: 'count' };
    case 'dealOver':
      return { who: 'human', kind: 'next' };
    case 'gameOver':
      return { who: 'nobody', kind: 'over' };
  }
}

export function botFor(level: BotLevel): Bot {
  return createBot(level);
}

/** The computer's move when it's the computer's turn. */
export function computerAction(state: GameState, bot: Bot, rng: Rng): PlayAction {
  if (state.phase === 'discard') {
    const cards = bot.chooseDiscard(discardViewOf(state, COMPUTER), rng);
    return { t: 'discard', p: COMPUTER, ids: cards.map((c) => c.id) };
  }
  if (state.phase === 'pegging' && state.peg?.toPlay === COMPUTER) {
    return { t: 'peg', id: bot.choosePlay(pegViewOf(state, COMPUTER), rng).id };
  }
  throw new Error(`It isn't the computer's turn (${state.phase})`);
}

export function humanDiscard(cards: readonly Card[]): PlayAction {
  return { t: 'discard', p: HUMAN, ids: cards.map((c) => c.id) };
}

// ---------- summaries ----------

export interface PointsBySource {
  readonly peg: number;
  readonly hand: number;
  readonly crib: number;
  readonly heels: number;
  readonly muggins: number;
  readonly total: number;
}

/** Points per player by where they came from, for one deal or (dealNumber omitted) the whole game. */
export function pointsBySource(state: GameState, player: number, dealNumber?: number): PointsBySource {
  const sums: Record<ScoreSource, number> = { peg: 0, hand: 0, crib: 0, heels: 0, muggins: 0 };
  for (const line of state.log) {
    if (line.player !== player) continue;
    if (dealNumber !== undefined && line.dealNumber !== dealNumber) continue;
    sums[line.source] += line.points;
  }
  return { ...sums, total: sums.peg + sums.hand + sums.crib + sums.heels + sums.muggins };
}

// ---------- results across games ----------

export interface LevelRecord {
  readonly played: number;
  readonly won: number;
  /** Games won by a skunk / double skunk, and lost by one. */
  readonly skunksFor: number;
  readonly skunksAgainst: number;
  readonly doubleSkunksFor: number;
  readonly doubleSkunksAgainst: number;
  /** Game points counting skunks (1 / 2 / 4 per game). */
  readonly gamePointsFor: number;
  readonly gamePointsAgainst: number;
}

export const EMPTY_RECORD: LevelRecord = {
  played: 0, won: 0, skunksFor: 0, skunksAgainst: 0, doubleSkunksFor: 0, doubleSkunksAgainst: 0,
  gamePointsFor: 0, gamePointsAgainst: 0,
};

export function addResult(record: LevelRecord, state: GameState): LevelRecord {
  const result = gameResult(state);
  if (!result) return record;
  const won = result.winner === HUMAN;
  const kind: GameResultKind = result.kind;
  const worth = gamesWorth(kind);
  return {
    played: record.played + 1,
    won: record.won + (won ? 1 : 0),
    skunksFor: record.skunksFor + (won && kind === 'skunk' ? 1 : 0),
    skunksAgainst: record.skunksAgainst + (!won && kind === 'skunk' ? 1 : 0),
    doubleSkunksFor: record.doubleSkunksFor + (won && kind === 'doubleSkunk' ? 1 : 0),
    doubleSkunksAgainst: record.doubleSkunksAgainst + (!won && kind === 'doubleSkunk' ? 1 : 0),
    gamePointsFor: record.gamePointsFor + (won ? worth : 0),
    gamePointsAgainst: record.gamePointsAgainst + (won ? 0 : worth),
  };
}

// ---------- saving ----------

const SESSION_KEY = 'play:session';
const RECORDS_KEY = 'play:records';

export function loadSession(): Session | null {
  const saved = loadJson<Session | null>(SESSION_KEY, null);
  return saved && saved.version === 1 && saved.config && Array.isArray(saved.actions) ? saved : null;
}

export function saveSession(session: Session | null): void {
  if (session) saveJson(SESSION_KEY, session);
  else removeKey(SESSION_KEY);
}

export function loadRecords(): Partial<Record<BotLevel, LevelRecord>> {
  return loadJson<Partial<Record<BotLevel, LevelRecord>>>(RECORDS_KEY, {});
}

export function saveRecords(records: Partial<Record<BotLevel, LevelRecord>>): void {
  saveJson(RECORDS_KEY, records);
}
