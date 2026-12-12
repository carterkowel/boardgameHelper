// Looking back over a finished game against the computer. Every throw and every pegging choice you made is
// judged the way the hints judge them (the expert's analysis), which gives your costliest mistakes and your
// best finds. Also: how well you counted your own hands, and your best hand and pegging play.
import { type DiscardOption, FULL_MODEL, analyzeDiscards } from '../ai/discard.ts';
import { endgameDiscards } from '../ai/endgame.ts';
import { analyzePlays, isEndgame, legalCards } from '../ai/pegSearch.ts';
import { discardViewOf, pegViewOf } from '../ai/views.ts';
import { type Card, DECK } from '../core/cards.ts';
import { type GameState, showCards, showOrder } from '../core/game.ts';
import { type PegReason, pegPlayReasons, sumPoints } from '../core/pegging.ts';
import { type Rng, createRng } from '../core/rng.ts';
import { scoreShow } from '../core/scoring.ts';
import { HUMAN, type Session, applyAction, startState } from './session.ts';

/** One decision you made, and how it compares with the best one. */
export interface Choice {
  readonly kind: 'throw' | 'play';
  readonly deal: number;
  /** What you did: the cards you threw, or the card you played. */
  readonly chosen: readonly Card[];
  /** The best choice there was. */
  readonly best: readonly Card[];
  /**
   * points: judged by points on average (a throw: your hand and the crib and pegging to come; a play: pegging
   * points to the end of the hand). win: near the end of the game, judged by your chance of winning.
   */
  readonly mode: 'points' | 'win';
  /** How much worse your choice was than the best: 0 when you made it. Points, or a chance (0–1). */
  readonly cost: number;
  /** How much better the best choice was than the next best one: how much finding it mattered. */
  readonly margin: number;
  /** A throw: whether the crib was yours. */
  readonly yourCrib: boolean;
  /** A play: the count before your card, and the cards laid since the count started. */
  readonly count: number;
  readonly sequence: readonly Card[];
}

/** A hand or crib you counted yourself. */
export interface CountCheck {
  readonly deal: number;
  readonly kind: 'hand' | 'crib';
  readonly claimed: number;
  readonly actual: number;
}

export interface BestShow {
  readonly deal: number;
  readonly kind: 'hand' | 'crib';
  readonly cards: readonly Card[];
  readonly starter: Card;
  readonly points: number;
}

export interface BestPeg {
  readonly deal: number;
  readonly card: Card;
  readonly points: number;
  readonly reasons: readonly PegReason[];
}

export interface GameReview {
  readonly choices: readonly Choice[];
  readonly counts: readonly CountCheck[];
  /** Your best-scoring hand or crib. */
  readonly bestShow: BestShow | null;
  /** The card you laid that scored the most. */
  readonly bestPeg: BestPeg | null;
}

export interface ReviewOptions {
  /** Opponent hands tried for each pegging choice (the hints use 150). */
  readonly samples?: number;
  /** Simulated deals for each throw near the end of the game (the hints use 800). */
  readonly rollouts?: number;
}

/** Review every decision you made in a game. Deterministic: the same game always gets the same review. */
export function reviewGame(session: Session, { samples = 300, rollouts = 800 }: ReviewOptions = {}): GameReview {
  const { config } = session;
  let state = startState(config);
  const choices: Choice[] = [];
  const counts: CountCheck[] = [];
  let bestShow: BestShow | null = null;
  let bestPeg: BestPeg | null = null;

  for (let i = 0; i < session.actions.length; i++) {
    const action = session.actions[i];
    const rng = createRng((config.seed ^ Math.imul(i + 1, 0x2c1b3c6d)) >>> 0);
    try {
      if (action.t === 'discard' && action.p === HUMAN) {
        choices.push(reviewThrow(state, action.ids, rng, rollouts));
      } else if (action.t === 'peg' && state.peg?.toPlay === HUMAN) {
        const card = DECK[action.id];
        const choice = reviewPlay(state, card, rng, samples);
        if (choice) choices.push(choice);
        const reasons = pegPlayReasons(state.peg.sequence, card);
        const points = sumPoints(reasons);
        if (points > (bestPeg?.points ?? 0)) bestPeg = { deal: state.dealNumber, card, points, reasons };
      } else if (action.t === 'count' && state.phase === 'show' && state.starter) {
        const entry = showOrder(state)[state.showIndex];
        if (entry.player === HUMAN) {
          const cards = showCards(state, entry);
          const actual = scoreShow(cards, state.starter, { isCrib: entry.kind === 'crib' }).total;
          if (action.claimed !== undefined) counts.push({ deal: state.dealNumber, kind: entry.kind, claimed: action.claimed, actual });
          if (actual > (bestShow?.points ?? 0)) {
            bestShow = { deal: state.dealNumber, kind: entry.kind, cards, starter: state.starter, points: actual };
          }
        }
      }
      state = applyAction(state, action, config.muggins);
    } catch {
      break; // a saved move that doesn't fit: review what came before it
    }
  }
  return { choices, counts, bestShow, bestPeg };
}

function reviewThrow(state: GameState, ids: readonly number[], rng: Rng, rollouts: number): Choice {
  const view = discardViewOf(state, HUMAN);
  const options = analyzeDiscards(view.hand, view.isDealer, FULL_MODEL);
  const mine = options.find((o) => o.discard.every((c) => ids.includes(c.id)));
  if (!mine) throw new Error('That throw isn’t one of the options');
  const base = {
    kind: 'throw' as const, deal: state.dealNumber, chosen: mine.discard, yourCrib: view.isDealer, count: 0, sequence: [],
  };
  if (isEndgame(view.myScore, view.oppScore, view.target)) {
    // Near the end, as the expert does: the best few throws by points, and yours, played out for the win.
    const candidates: DiscardOption[] = options.slice(0, 8);
    if (!candidates.includes(mine)) candidates.push(mine);
    const ranked = endgameDiscards(view, candidates, rng, rollouts);
    const chance = ranked.find((r) => r.option === mine)!.winChance;
    return {
      ...base, best: ranked[0].option.discard, mode: 'win', cost: Math.max(0, ranked[0].winChance - chance),
      margin: marginOf(ranked.map((r) => r.winChance)),
    };
  }
  return {
    ...base, best: options[0].discard, mode: 'points', cost: Math.max(0, options[0].net - mine.net),
    margin: marginOf(options.map((o) => o.net)),
  };
}

/** Null when there was no real choice: every card that fits is the same rank. */
function reviewPlay(state: GameState, card: Card, rng: Rng, samples: number): Choice | null {
  const view = pegViewOf(state, HUMAN);
  if (new Set(legalCards(view).map((c) => c.rank)).size < 2) return null;
  const analysis = analyzePlays(view, { rng, method: 'full', samples, endgame: isEndgame(view.myScore, view.oppScore, view.target) });
  const best = analysis.choices[0];
  const mine = analysis.choices.find((c) => c.card.rank === card.rank)!;
  return {
    kind: 'play', deal: state.dealNumber, chosen: [card], best: [best.card], mode: analysis.mode,
    cost: Math.max(0, best.value - mine.value), margin: marginOf(analysis.choices.map((c) => c.value)),
    yourCrib: state.dealer === HUMAN, count: view.count, sequence: view.sequence,
  };
}

/** Best value minus the next-best different value (throws that only swap suits can tie exactly). */
function marginOf(valuesBestFirst: readonly number[]): number {
  const best = valuesBestFirst[0];
  const next = valuesBestFirst.find((v) => v < best - 1e-9);
  return next === undefined ? 0 : best - next;
}

// ---------- summing it up ----------

/** Choices this close to the best count as the best (pegging values are estimates). */
const AS_GOOD = { points: 0.1, win: 0.01 } as const;
/** Mistakes worth pointing out, and finds worth praising. */
const NOTABLE = { points: 0.5, win: 0.03 } as const;
/** To rank mistakes of both kinds together: a 1% better chance to win counts like 0.4 points. */
const POINTS_PER_WIN_CHANCE = 40;

export interface ChoiceTally {
  readonly made: number;
  /** How many were the best, or as good as it. */
  readonly best: number;
  /** Points lost by the others, on average (choices judged by points only). */
  readonly cost: number;
}

export interface ReviewSummary {
  readonly throws: ChoiceTally;
  readonly plays: ChoiceTally;
  /** The costliest mistakes, worst first. */
  readonly mistakes: readonly Choice[];
  /** Where you found the best choice and it mattered most, best first. */
  readonly finds: readonly Choice[];
  /** Hands and cribs you counted: how many were right, and the points you missed by counting short. */
  readonly counting: { readonly counted: number; readonly right: number; readonly missed: number } | null;
}

export const isBest = (c: Choice): boolean => c.cost <= AS_GOOD[c.mode];
const severity = (cost: number, mode: Choice['mode']) => (mode === 'win' ? cost * POINTS_PER_WIN_CHANCE : cost);

function tally(choices: readonly Choice[]): ChoiceTally {
  return {
    made: choices.length,
    best: choices.filter(isBest).length,
    cost: choices.filter((c) => c.mode === 'points').reduce((sum, c) => sum + c.cost, 0),
  };
}

export function summarize(review: GameReview, top = 3): ReviewSummary {
  const { choices, counts } = review;
  const mistakes = choices.filter((c) => c.cost >= NOTABLE[c.mode])
    .sort((a, b) => severity(b.cost, b.mode) - severity(a.cost, a.mode))
    .slice(0, top);
  const finds = choices.filter((c) => isBest(c) && c.margin >= NOTABLE[c.mode])
    .sort((a, b) => severity(b.margin, b.mode) - severity(a.margin, a.mode))
    .slice(0, top);
  return {
    throws: tally(choices.filter((c) => c.kind === 'throw')),
    plays: tally(choices.filter((c) => c.kind === 'play')),
    mistakes,
    finds,
    counting: counts.length === 0 ? null : {
      counted: counts.length,
      right: counts.filter((c) => c.claimed === c.actual).length,
      missed: counts.reduce((sum, c) => sum + Math.max(0, c.actual - c.claimed), 0),
    },
  };
}
