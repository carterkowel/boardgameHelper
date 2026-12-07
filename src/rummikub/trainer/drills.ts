// Rummikub trainer challenges: "can you make your initial meld?" and "how many tiles can you play?".
import { loadJson, saveJson } from '../../app/storage.ts';
import { type Rng, randomInt, shuffled } from '../../cribbage/core/rng.ts';
import { chooseMove } from '../ai/bots.ts';
import { type GameState, DEFAULT_RULES, HOUSE_RULES, type TableRules, applyMove, newGame } from '../core/game.ts';
import { RACK_SIZE, type Tile, TILES, countsOf } from '../core/tiles.ts';
import type { Explanation } from '../solver/explain.ts';
import { MELD_POINTS, type MeldOptions, meldOptions } from '../solver/meld.ts';
import { bestPlayUnder } from '../solver/rules.ts';
import { explained, humanPlay } from '../play/session.ts';
import type { SlowChallenge } from './slowDrill.ts';

export type DrillKind = 'meld' | 'most' | 'slow';

export interface MeldChallenge {
  readonly kind: 'meld';
  readonly rack: readonly Tile[];
  /** The points an initial meld needs. */
  readonly meldPoints: number;
  readonly options: MeldOptions;
}

export interface MostChallenge {
  readonly kind: 'most';
  /** A position from a game between computer players; it's the turn of the player whose rack you see. */
  readonly state: GameState;
  /** The play that gets the most tiles down. */
  readonly best: Explanation;
}

export type Challenge = MeldChallenge | MostChallenge | SlowChallenge;

/** A fresh rack of 14. Mostly close calls: racks whose best sets come within 10 points of the meld. */
export function meldChallenge(rng: Rng, meldPoints = MELD_POINTS): MeldChallenge {
  let rack: Tile[] = [];
  let options: MeldOptions | null = null;
  for (let i = 0; i < 40; i++) {
    rack = shuffled(TILES, rng).slice(0, RACK_SIZE);
    options = meldOptions(countsOf(rack), meldPoints);
    if (Math.abs(options.bestPoints - meldPoints) <= 10) break;
  }
  return { kind: 'meld', rack, meldPoints, options: options! };
}

/**
 * A position from a game between computer players that play the most they can: a player who has melded,
 * with a play of at least two tiles (that doesn't go out). Usually one that needs the table rearranged.
 */
export function mostChallenge(rng: Rng, rules: TableRules = HOUSE_RULES): MostChallenge | null {
  const players = 2 + randomInt(3, rng);
  let state = newGame({ ...DEFAULT_RULES, ...rules, players }, Math.floor(rng() * 2 ** 32), randomInt(players, rng));
  const from = 2 * players + randomInt(6 * players, rng);
  const wantRearrange = rng() < 0.7;
  for (let turn = 0; turn < 400 && !state.result; turn++) {
    const player = state.turn;
    const rack = state.racks[player];
    if (turn >= from && state.melded[player]) {
      const best = bestPlayUnder(state.table, rack, true, state.rules);
      if (best && best.playedCount >= 2 && best.playedCount < rack.length) {
        const explanation = explained(state.table, rack, best);
        if (!wantRearrange || explanation.steps.some((s) => s.type === 'rearrange')) return { kind: 'most', state, best: explanation };
      }
    }
    state = applyMove(state, chooseMove(state, 'most'));
  }
  return null;
}

export type MostGrade =
  | { readonly kind: 'invalid'; readonly problem: string }
  | { readonly kind: 'short'; readonly count: number }
  | { readonly kind: 'best'; readonly count: number }
  | { readonly kind: 'drew' };

export function gradeMost(ch: MostChallenge, selected: readonly Tile[] | null): MostGrade {
  if (selected === null) return { kind: 'drew' };
  const play = humanPlay(ch.state, selected);
  if (!play.ok) return { kind: 'invalid', problem: play.problem };
  return selected.length >= ch.best.played.length ? { kind: 'best', count: selected.length } : { kind: 'short', count: selected.length };
}

// ---------- results ----------

export interface DrillStats {
  readonly attempts: number;
  readonly right: number;
  readonly streak: number;
  readonly bestStreak: number;
}

export type TrainerStats = Readonly<Record<DrillKind, DrillStats>>;

const EMPTY: DrillStats = { attempts: 0, right: 0, streak: 0, bestStreak: 0 };
const KEY = 'rummikub:trainer';

export function loadTrainerStats(): TrainerStats {
  const saved = loadJson<Partial<TrainerStats>>(KEY, {});
  return { meld: { ...EMPTY, ...saved.meld }, most: { ...EMPTY, ...saved.most }, slow: { ...EMPTY, ...saved.slow } };
}

export function recordAttempt(stats: TrainerStats, kind: DrillKind, right: boolean): TrainerStats {
  const s = stats[kind];
  const streak = right ? s.streak + 1 : 0;
  const next = { ...stats, [kind]: { attempts: s.attempts + 1, right: s.right + (right ? 1 : 0), streak, bestStreak: Math.max(s.bestStreak, streak) } };
  saveJson(KEY, next);
  return next;
}

export const TRAINER_KEY = KEY;
