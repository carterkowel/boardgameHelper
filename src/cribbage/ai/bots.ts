// Computer opponents. A bot is a discard strategy plus a pegging strategy; the four skill levels
// are fixed combinations, and the statistics page also compares other combinations.
import { combinations } from '../../shared/combinations.ts';
import type { Card } from '../core/cards.ts';
import { type Rng, pickOne, sample } from '../core/rng.ts';
import { rankPatternPoints } from '../core/scoring.ts';
import { CRIB_MODEL, FULL_MODEL, HAND_ONLY_MODEL, analyzeDiscards } from './discard.ts';
import { endgameDiscards } from './endgame.ts';
import { analyzePlays, isEndgame, legalCards } from './pegSearch.ts';
import type { DiscardView, PegView } from './views.ts';

export type BotLevel = 'beginner' | 'casual' | 'strong' | 'expert';

export const BOT_LEVELS: readonly { readonly level: BotLevel; readonly name: string; readonly blurb: string }[] = [
  { level: 'beginner', name: 'Beginner', blurb: 'Throws and plays cards at random.' },
  { level: 'casual', name: 'Casual', blurb: 'Keeps the cards that already score, and grabs whatever pegging points it can see.' },
  { level: 'strong', name: 'Strong', blurb: 'Discards by expected hand and crib points, and avoids giving you easy pegging points.' },
  { level: 'expert', name: 'Expert', blurb: 'Also weighs pegging when discarding, thinks through the rest of each pegging round, and plays to win near the end.' },
];

/**
 * How a bot discards:
 * - random: any 2 cards.
 * - showing: keep the 4 cards that score the most as they are (ignores the starter and the crib).
 * - hand: best expected hand over every starter (ignores the crib).
 * - crib: best expected hand ± expected crib.
 * - full: hand ± crib + pegging edge, and plays for the win near the end.
 */
export type DiscardStrategy = 'random' | 'showing' | 'hand' | 'crib' | 'full';

/**
 * How a bot pegs:
 * - random: any legal card.
 * - greedy: most points right now.
 * - reply: points now minus the opponent's best reply.
 * - full: think through the rest of the round over many guesses of the opponent's cards; play for the win near the end.
 */
export type PegStrategy = 'random' | 'greedy' | 'reply' | 'full';

export interface BotSpec {
  readonly discard: DiscardStrategy;
  readonly peg: PegStrategy;
  /** Opponent hands tried per pegging decision ('reply' and 'full'). */
  readonly pegSamples?: number;
  /** Simulated deals per endgame discard decision ('full'). */
  readonly endgameRollouts?: number;
}

export const LEVEL_SPECS: Readonly<Record<BotLevel, BotSpec>> = {
  beginner: { discard: 'random', peg: 'random' },
  casual: { discard: 'showing', peg: 'greedy' },
  strong: { discard: 'crib', peg: 'reply', pegSamples: 40 },
  expert: { discard: 'full', peg: 'full', pegSamples: 200, endgameRollouts: 200 },
};

export interface Bot {
  readonly name: string;
  chooseDiscard(view: DiscardView, rng: Rng): Card[];
  choosePlay(view: PegView, rng: Rng): Card;
}

export interface BotOptions {
  readonly pegSamples?: number;
  readonly endgameRollouts?: number;
}

export function createBot(level: BotLevel, options: BotOptions = {}): Bot {
  return createSpecBot({ ...LEVEL_SPECS[level], ...stripUndefined(options) }, level);
}

export function createSpecBot(spec: BotSpec, name = `${spec.discard}/${spec.peg}`): Bot {
  return {
    name,
    chooseDiscard: (view, rng) => chooseDiscard(spec, view, rng),
    choosePlay: (view, rng) => choosePlay(spec, view, rng),
  };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function chooseDiscard(spec: BotSpec, view: DiscardView, rng: Rng): Card[] {
  switch (spec.discard) {
    case 'random':
      return sample(view.hand, view.hand.length - 4, rng);
    case 'showing':
      return showingDiscard(view.hand, rng);
    case 'hand':
      return [...analyzeDiscards(view.hand, view.isDealer, HAND_ONLY_MODEL)[0].discard];
    case 'crib':
      return [...analyzeDiscards(view.hand, view.isDealer, CRIB_MODEL)[0].discard];
    case 'full': {
      const options = analyzeDiscards(view.hand, view.isDealer, FULL_MODEL);
      if (!isEndgame(view.myScore, view.oppScore, view.target)) return [...options[0].discard];
      const ranked = endgameDiscards(view, options.slice(0, 8), rng, spec.endgameRollouts ?? 200);
      return [...ranked[0].option.discard];
    }
  }
}

function choosePlay(spec: BotSpec, view: PegView, rng: Rng): Card {
  switch (spec.peg) {
    case 'random':
      return pickOne(legalCards(view), rng);
    case 'greedy':
      return bestOf(analyzePlays(view, { rng, method: 'greedy' }).choices, rng);
    case 'reply':
      return bestOf(analyzePlays(view, { rng, method: 'reply', samples: spec.pegSamples ?? 40 }).choices, rng);
    case 'full':
      return analyzePlays(view, {
        rng,
        method: 'full',
        samples: spec.pegSamples ?? 200,
        endgame: isEndgame(view.myScore, view.oppScore, view.target),
      }).choices[0].card;
  }
}

/** Pick among the best-valued choices at random, so the bot isn't predictable. */
function bestOf(choices: readonly { card: Card; value: number }[], rng: Rng): Card {
  const top = choices[0].value;
  return pickOne(choices.filter((c) => Math.abs(c.value - top) < 1e-9), rng).card;
}

/** Keep the four cards that score the most as they are (ignoring the starter and the crib). */
function showingDiscard(hand: readonly Card[], rng: Rng): Card[] {
  const throwCount = hand.length - 4;
  let best: Card[][] = [];
  let bestPoints = -1;
  for (const thrown of combinations(hand, throwCount)) {
    const keep = hand.filter((c) => !thrown.includes(c));
    const flush = keep.every((c) => c.suit === keep[0].suit) ? 4 : 0;
    const points = rankPatternPoints(keep) + flush;
    if (points > bestPoints) {
      bestPoints = points;
      best = [thrown];
    } else if (points === bestPoints) {
      best.push(thrown);
    }
  }
  return pickOne(best, rng);
}
