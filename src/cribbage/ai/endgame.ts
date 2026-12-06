// Discarding for the win near the end of the game.
// For each candidate discard, simulate the rest of the deal many times (the same simulated opponent hands
// and starters for every candidate, so the comparison is fair): the opponent discards sensibly, both players
// peg greedily, the hands are counted in order and the game stops at 121. Positions that don't finish
// this deal are judged by the win-probability table.
import { type Card, DECK, JACK } from '../core/cards.ts';
import { showPoints } from '../core/fastScore.ts';
import { type Rng, createRng, sample } from '../core/rng.ts';
import { CRIB_MODEL, type DiscardOption, analyzeDiscards } from './discard.ts';
import { greedyPlayout } from './playout.ts';
import type { DiscardView } from './views.ts';
import { winProbabilityAsPone } from './winProb.ts';

export interface EndgameOption {
  readonly option: DiscardOption;
  /** Chance of winning the game with this discard. */
  readonly winChance: number;
}

export function endgameDiscards(view: DiscardView, options: readonly DiscardOption[], rng: Rng, rollouts = 200): EndgameOption[] {
  const T = view.target;
  const blocked = new Uint8Array(52);
  for (const c of view.hand) blocked[c.id] = 1;
  const unseen = DECK.filter((c) => !blocked[c.id]);
  const wins = new Array<number>(options.length).fill(0);

  for (let n = 0; n < rollouts; n++) {
    const opp6 = sample(unseen, 7, rng);
    const starter = opp6.pop() as Card;
    const oppChoice = analyzeDiscards(opp6, !view.isDealer, CRIB_MODEL)[0];
    const oppKeep = oppChoice.keep;
    const oppHand = showPoints(oppKeep[0], oppKeep[1], oppKeep[2], oppKeep[3], starter, false);
    const heels = starter.rank === JACK ? 2 : 0;
    const seed = Math.floor(rng() * 0xffffffff);

    options.forEach((opt, k) => {
      const keep = opt.keep;
      const crib = [...opt.discard, ...oppChoice.discard];
      const myHand = showPoints(keep[0], keep[1], keep[2], keep[3], starter, false);
      const cribPts = showPoints(crib[0], crib[1], crib[2], crib[3], starter, true);
      let me = view.myScore;
      let opp = view.oppScore;
      if (heels) {
        if (view.isDealer) me += heels;
        else opp += heels;
        if (me >= T) { wins[k] += 1; return; }
        if (opp >= T) return;
      }
      const pegRng = createRng(seed); // same pegging randomness for every candidate
      const first = view.isDealer ? 1 : 0; // the non-dealer leads; player 0 is me
      const peg = greedyPlayout(keep.map((c) => c.rank), oppKeep.map((c) => c.rank), first, T - me, T - opp, pegRng);
      if (peg.winner === 0) { wins[k] += 1; return; }
      if (peg.winner === 1) return;
      me += peg.p0;
      opp += peg.p1;
      if (view.isDealer) {
        opp += oppHand;
        if (opp >= T) return;
        me += myHand + cribPts;
        if (me >= T) { wins[k] += 1; return; }
        wins[k] += winProbabilityAsPone(me, opp);
      } else {
        me += myHand;
        if (me >= T) { wins[k] += 1; return; }
        opp += oppHand + cribPts;
        if (opp >= T) return;
        wins[k] += 1 - winProbabilityAsPone(opp, me);
      }
    });
  }
  return options
    .map((option, k) => ({ option, winChance: wins[k] / rollouts }))
    .sort((a, b) => b.winChance - a.winChance || b.option.net - a.option.net);
}
