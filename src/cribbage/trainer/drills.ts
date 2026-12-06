// Trainer challenges: realistic positions with a known best answer, and a record of how you did.
// Positions come from the same engine and computer players as the rest of the app.
import { loadJson, saveJson } from '../../app/storage.ts';
import { createBot } from '../ai/bots.ts';
import { CRIB_MODEL, type DiscardOption, FULL_MODEL, analyzeDiscards } from '../ai/discard.ts';
import { type PegAnalysis, type PlayChoice, analyzePlays, legalCards } from '../ai/pegSearch.ts';
import { type PegView, discardViewOf, pegViewOf } from '../ai/views.ts';
import { type Card, DECK } from '../core/cards.ts';
import { discard, newGame, pegCard } from '../core/game.ts';
import { type PegReason, pegPlayReasons, sumPoints } from '../core/pegging.ts';
import { type Rng, randomInt, shuffled } from '../core/rng.ts';
import { rulesFor } from '../core/rules.ts';
import { type ShowScore, scoreShow } from '../core/scoring.ts';

export type DrillKind = 'count' | 'discard' | 'peg' | 'pegPoints';
export const DRILL_KINDS: readonly DrillKind[] = ['count', 'discard', 'peg', 'pegPoints'];

/** best: the right answer (or within noise of it). close: a small loss. miss: a real mistake. */
export type Grade = 'best' | 'close' | 'miss';

const byRank = (a: Card, b: Card) => a.rank - b.rank || a.id - b.id;

// ---------- count the hand ----------

export interface CountChallenge {
  readonly kind: 'count';
  /** The 4 cards of the hand or crib. */
  readonly cards: readonly Card[];
  readonly starter: Card;
  readonly isCrib: boolean;
  readonly score: ShowScore;
}

/**
 * A hand somebody would really keep (the Strong computer's choice from 6 dealt cards), or a crib made of
 * both players' throws. Bigger hands are favoured a little, since they have more to find.
 */
export function makeCountChallenge(rng: Rng): CountChallenge {
  for (let tries = 0; ; tries++) {
    const deck = shuffled(DECK, rng);
    const isCrib = rng() < 0.3;
    const isDealer = isCrib || rng() < 0.5;
    const mine = analyzeDiscards(deck.slice(0, 6), isDealer, CRIB_MODEL)[0];
    const cards = isCrib ? [...mine.discard, ...analyzeDiscards(deck.slice(6, 12), !isDealer, CRIB_MODEL)[0].discard] : [...mine.keep];
    const starter = deck[12];
    const score = scoreShow(cards, starter, { isCrib });
    const accept = 0.25 + 0.75 * Math.min(1, score.total / 12);
    if (tries >= 30 || rng() < accept) return { kind: 'count', cards: cards.sort(byRank), starter, isCrib, score };
  }
}

export function gradeCount(ch: CountChallenge, answer: number): Grade {
  return answer === ch.score.total ? 'best' : 'miss';
}

// ---------- what to throw ----------

export interface DiscardChallenge {
  readonly kind: 'discard';
  readonly hand: readonly Card[];
  readonly isDealer: boolean;
  /** Every way to throw two, best first (hand ± crib + pegging). */
  readonly options: readonly DiscardOption[];
}

export function makeDiscardChallenge(rng: Rng): DiscardChallenge {
  const hand = shuffled(DECK, rng).slice(0, 6).sort(byRank);
  const isDealer = rng() < 0.5;
  return { kind: 'discard', hand, isDealer, options: analyzeDiscards(hand, isDealer, FULL_MODEL) };
}

export interface DiscardGrade {
  readonly option: DiscardOption;
  /** 1 = best. Options worth the same share a rank. */
  readonly rank: number;
  /** Expected points given up compared with the best throw. */
  readonly loss: number;
  readonly grade: Grade;
}

export function gradeDiscard(ch: DiscardChallenge, thrown: readonly Card[]): DiscardGrade {
  const option = ch.options.find((o) => o.discard.length === thrown.length && o.discard.every((c) => thrown.includes(c)));
  if (!option) throw new Error('Not a possible throw');
  const loss = Math.max(0, ch.options[0].net - option.net);
  const rank = 1 + ch.options.filter((o) => o.net > option.net + 1e-9).length;
  return { option, rank, loss, grade: loss <= 0.05 ? 'best' : loss <= 0.5 ? 'close' : 'miss' };
}

// ---------- which card to peg ----------

export interface PegChallenge {
  readonly kind: 'peg';
  /** What the player knows: their cards, the count, everything played so far. */
  readonly view: PegView;
  /** Every distinct card scored by searching to the end of the hand over many guesses at the opponent's cards. */
  readonly analysis: PegAnalysis;
}

const spread = (a: PegAnalysis) => a.choices[0].value - a.choices[a.choices.length - 1].value;

/**
 * A position from a simulated deal between two Strong computers, where you have at least two different
 * cards you could play and the choice matters.
 */
export function makePegChallenge(rng: Rng, samples = 300): PegChallenge {
  const bot = createBot('strong');
  for (let attempt = 0; attempt < 100; attempt++) {
    let game = newGame({ rules: rulesFor(2), firstDealer: randomInt(2, rng), seed: Math.floor(rng() * 0x100000000) });
    for (const p of [0, 1]) game = discard(game, p, bot.chooseDiscard(discardViewOf(game, p), rng));
    const stopAfter = randomInt(7, rng);
    for (let plays = 0; game.phase === 'pegging' && game.peg; plays++) {
      const view = pegViewOf(game, game.peg.toPlay);
      if (plays >= stopAfter && new Set(legalCards(view).map((c) => c.rank)).size >= 2) {
        if (spread(analyzePlays(view, { rng, method: 'full', samples: 40 })) >= 0.4) {
          const analysis = analyzePlays(view, { rng, method: 'full', samples });
          if (spread(analysis) >= 0.3) return { kind: 'peg', view, analysis };
        }
      }
      game = pegCard(game, bot.choosePlay(view, rng));
    }
  }
  throw new Error('Could not find a pegging position');
}

export interface PegGrade {
  readonly choice: PlayChoice;
  /** Expected pegging points given up compared with the best card. */
  readonly loss: number;
  readonly grade: Grade;
}

export function gradePeg(ch: PegChallenge, card: Card): PegGrade {
  const choice = ch.analysis.choices.find((c) => c.card.rank === card.rank);
  if (!choice) throw new Error('That card can’t be played');
  const loss = Math.max(0, ch.analysis.choices[0].value - choice.value);
  return { choice, loss, grade: loss <= 0.1 ? 'best' : loss <= 0.35 ? 'close' : 'miss' };
}

// ---------- pegging points ----------

export interface PegPointsChallenge {
  readonly kind: 'pegPoints';
  /** Cards already played in this count, oldest first. */
  readonly sequence: readonly Card[];
  /** The card being played now. */
  readonly card: Card;
  /** The count after this card. */
  readonly count: number;
  readonly reasons: readonly PegReason[];
  readonly answer: number;
}

/** A count in progress and the next card. Most score something; runs and pairs turn up more than in real play. */
export function makePegPointsChallenge(rng: Rng): PegPointsChallenge {
  for (;;) {
    const low = 1 + randomInt(9, rng);
    const pool = rng() < 0.45 ? DECK.filter((c) => c.rank >= low && c.rank < low + 5) : DECK;
    const cards = shuffled(pool, rng);
    const length = 1 + randomInt(5, rng);
    const sequence: Card[] = [];
    let count = 0;
    let next: Card | null = null;
    for (const c of cards) {
      if (sequence.length < length) {
        // Earlier cards can't reach 31: that would have ended the count.
        if (count + c.value < 31) {
          sequence.push(c);
          count += c.value;
        }
      } else if (count + c.value <= 31) {
        next = c;
        break;
      }
    }
    if (!next || sequence.length < length) continue;
    const reasons = pegPlayReasons(sequence, next);
    const answer = sumPoints(reasons);
    if (answer > 0 || rng() < 0.2) {
      return { kind: 'pegPoints', sequence, card: next, count: count + next.value, reasons, answer };
    }
  }
}

export function gradePegPoints(ch: PegPointsChallenge, answer: number): Grade {
  return answer === ch.answer ? 'best' : 'miss';
}

// ---------- any drill ----------

export type Challenge = CountChallenge | DiscardChallenge | PegChallenge | PegPointsChallenge;

export function makeChallenge(kind: DrillKind, rng: Rng): Challenge {
  switch (kind) {
    case 'count': return makeCountChallenge(rng);
    case 'discard': return makeDiscardChallenge(rng);
    case 'peg': return makePegChallenge(rng);
    case 'pegPoints': return makePegPointsChallenge(rng);
  }
}

// ---------- your record ----------

export interface DrillStats {
  readonly attempts: number;
  readonly best: number;
  readonly close: number;
  /** Best answers in a row ("close" neither adds nor breaks it). */
  readonly streak: number;
  readonly bestStreak: number;
  /** Total expected points given up (throwing and pegging drills). */
  readonly lossTotal: number;
}

export type TrainerStats = Readonly<Record<DrillKind, DrillStats>>;

export const EMPTY_DRILL_STATS: DrillStats = { attempts: 0, best: 0, close: 0, streak: 0, bestStreak: 0, lossTotal: 0 };

export function emptyTrainerStats(): TrainerStats {
  return { count: EMPTY_DRILL_STATS, discard: EMPTY_DRILL_STATS, peg: EMPTY_DRILL_STATS, pegPoints: EMPTY_DRILL_STATS };
}

export function recordAttempt(stats: TrainerStats, kind: DrillKind, grade: Grade, loss = 0): TrainerStats {
  const s = stats[kind] ?? EMPTY_DRILL_STATS;
  const streak = grade === 'best' ? s.streak + 1 : grade === 'close' ? s.streak : 0;
  return {
    ...stats,
    [kind]: {
      attempts: s.attempts + 1,
      best: s.best + (grade === 'best' ? 1 : 0),
      close: s.close + (grade === 'close' ? 1 : 0),
      streak,
      bestStreak: Math.max(s.bestStreak, streak),
      lossTotal: s.lossTotal + loss,
    },
  };
}

const STATS_KEY = 'trainer:stats';

export function loadTrainerStats(): TrainerStats {
  return { ...emptyTrainerStats(), ...loadJson<Partial<TrainerStats>>(STATS_KEY, {}) };
}

export function saveTrainerStats(stats: TrainerStats): void {
  saveJson(STATS_KEY, stats);
}
