import { useMemo, useState } from 'preact/hooks';
import { loadJson, saveJson } from '../../../app/storage.ts';
import { type DiscardOption, FULL_MODEL, analyzeDiscards } from '../../ai/discard.ts';
import { endgameDiscards } from '../../ai/endgame.ts';
import { handStats } from '../../ai/handValue.ts';
import { isEndgame } from '../../ai/pegSearch.ts';
import { loadTracker } from '../../assist/tracker.ts';
import type { Card } from '../../core/cards.ts';
import { createRng } from '../../core/rng.ts';
import { CardEntryPanel, useCardEntry } from '../components/CardEntry.tsx';
import { DistributionChart } from '../components/charts.tsx';
import { Check, Segmented, digitsOf, percent, signed } from '../components/controls.tsx';
import { CardsText } from '../components/PlayingCard.tsx';
import { fitScan, ScanButton } from '../components/ScanButton.tsx';

type Crib = 'mine' | 'theirs';
const LABELS = ['', '', '', '', '', ''];

export function DiscardPage() {
  const entry = useCardEntry(6, 'discard:cards');
  const [crib, setCribState] = useState<Crib>(() => loadJson<Crib>('discard:crib', 'mine'));
  const [useScores, setUseScores] = useState(false);
  const [myScore, setMyScore] = useState('');
  const [oppScore, setOppScore] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const setCrib = (c: Crib) => { setCribState(c); saveJson('discard:crib', c); };
  const isDealer = crib === 'mine';
  const key = entry.slots.map((c) => c?.id ?? '-').join(',');

  const options = useMemo(() => (entry.complete ? analyzeDiscards(entry.cards, isDealer, FULL_MODEL) : null), [key, isDealer]);

  const my = Number(myScore || 0);
  const opp = Number(oppScore || 0);
  const scoresValid = useScores && myScore !== '' && oppScore !== '' && my >= 0 && my < 121 && opp >= 0 && opp < 121;
  const endgameActive = scoresValid && isEndgame(my, opp);
  const winChances = useMemo(() => {
    if (!options || !endgameActive) return null;
    const seed = entry.cards.reduce((s, c) => (s * 53 + c.id) >>> 0, 17) ^ (my * 131 + opp);
    const ranked = endgameDiscards({ isDealer, hand: entry.cards, myScore: my, oppScore: opp, target: 121 }, options.slice(0, 8), createRng(seed), 1500);
    return new Map(ranked.map((r) => [r.option, r.winChance]));
  }, [options, endgameActive, my, opp]);

  const ordered = useMemo(() => {
    if (!options) return null;
    if (!winChances) return options;
    const top = [...winChances.keys()].sort((a, b) => (winChances.get(b) ?? 0) - (winChances.get(a) ?? 0));
    return [...top, ...options.filter((o) => !winChances.has(o))];
  }, [options, winChances]);

  const tracker = loadTracker();
  const trackerHasScores = tracker && (tracker.scores[0] > 0 || tracker.scores[1] > 0);

  const best = ordered?.[0];
  const shown = ordered ? (showAll ? ordered : ordered.slice(0, 5)) : [];

  return (
    <div class="stack">
      <Segmented label="Whose crib is it?" value={crib} onChange={setCrib}
        options={[{ value: 'mine', label: 'My crib (I dealt)' }, { value: 'theirs', label: 'Their crib' }]} />
      <section class="panel">
        <CardEntryPanel entry={entry} labels={LABELS}
          actions={<ScanButton expected="6 cards (a cribbage hand before discarding)" onCards={(cards) => entry.setAll(fitScan(cards, 6, null))} />} />
      </section>

      <section class="panel stack tight">
        <Check checked={useScores} onChange={setUseScores} label="Near the end of the game? Use the scores"
          hint="Close to 121, the best throw is the one most likely to win, not the one with the most points." />
        {useScores ? (
          <div class="stack tight">
            <div class="row">
              <label class="field"><span>My score</span>
                <input class="input num-input" type="number" inputMode="numeric" min={0} max={120} value={myScore}
                  onInput={(e) => setMyScore(digitsOf(e.currentTarget, 3, 120))} />
              </label>
              <label class="field"><span>Their score</span>
                <input class="input num-input" type="number" inputMode="numeric" min={0} max={120} value={oppScore}
                  onInput={(e) => setOppScore(digitsOf(e.currentTarget, 3, 120))} />
              </label>
              {trackerHasScores && tracker ? (
                <button type="button" class="btn small" style={{ alignSelf: 'flex-end' }} onClick={() => {
                  setMyScore(String(tracker.scores[tracker.me]));
                  setOppScore(String(tracker.scores[1 - tracker.me]));
                }}>Use score tracker ({tracker.scores[tracker.me]}–{tracker.scores[1 - tracker.me]})</button>
              ) : null}
            </div>
            {scoresValid && !endgameActive ? (
              <p class="small muted">Neither player is within 36 points of 121 yet, so the usual advice (most points) still applies.</p>
            ) : null}
          </div>
        ) : null}
      </section>

      {!options ? (
        <p class="muted small center">Enter all six cards to see every way to throw two.</p>
      ) : best ? (
        <>
          <section class="panel stack tight">
            <p class="muted small">{winChances ? 'Best throw for winning' : 'Best throw'}</p>
            <h2 style={{ fontSize: '1.4rem' }}>Throw <CardsText cards={best.discard} /></h2>
            <p>Keep <CardsText cards={best.keep} />. {winChances
              ? <>Wins about <strong>{percent(winChances.get(best) ?? 0)}</strong> of the time from here.</>
              : <>Worth about <strong>{signed(best.net, 1)}</strong> points to you.</>}</p>
            <Margin options={ordered ?? []} winChances={winChances} />
          </section>

          <section class="stack tight">
            <div class="row between">
              <h2 style={{ margin: 0 }}>All throws</h2>
              <span class="tiny muted">{winChances ? 'win chance' : 'points to you'}</span>
            </div>
            {shown.map((o, i) => (
              <OptionRow key={o.discard.map((c) => c.id).join('-')} option={o} rank={i} best={i === 0} isDealer={isDealer}
                dealt={entry.cards} winChance={winChances?.get(o) ?? null} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />
            ))}
            {ordered && ordered.length > 5 ? (
              <button type="button" class="btn ghost" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${ordered.length}`}
              </button>
            ) : null}
          </section>

          <details class="panel small">
            <summary><strong>How these numbers work</strong></summary>
            <div class="stack tight" style={{ marginTop: '8px' }}>
              <p><strong>Hand</strong>: the average your four cards will count, over all 46 cards that could be cut. This is exact.</p>
              <p><strong>Crib</strong>: the average the crib scores with the two cards you throw, from simulated deals in which the
                other player also throws sensibly. It’s added when it’s your crib and taken away when it’s theirs.</p>
              <p><strong>Peg</strong>: how many more pegging points (yours minus theirs) the four cards you keep tend to earn than an
                average hand, from simulated pegging between strong players.</p>
              <p><strong>Points to you</strong> = hand ± crib + peg. Differences under about 0.2 points are too small to matter.</p>
              <p>Near the end of a game the advice switches to the throw most likely to win, using simulated finishes of the deal.</p>
            </div>
          </details>
        </>
      ) : null}
    </div>
  );
}

function Margin({ options, winChances }: { options: readonly DiscardOption[]; winChances: Map<DiscardOption, number> | null }) {
  if (options.length < 2) return null;
  const [a, b] = options;
  if (winChances) {
    const diff = (winChances.get(a) ?? 0) - (winChances.get(b) ?? 0);
    return <p class="small muted">Next best: throw <CardsText cards={b.discard} /> ({percent(diff, 1)} less likely to win).</p>;
  }
  const diff = a.net - b.net;
  return (
    <p class="small muted">
      {diff < 0.2 ? 'Close call. ' : ''}Next best: throw <CardsText cards={b.discard} />, {diff.toFixed(2)} points behind.
    </p>
  );
}

interface OptionRowProps {
  readonly option: DiscardOption;
  readonly rank: number;
  readonly best: boolean;
  readonly isDealer: boolean;
  readonly dealt: readonly Card[];
  readonly winChance: number | null;
  readonly open: boolean;
  readonly onToggle: () => void;
}

function OptionRow({ option, best, isDealer, dealt, winChance, open, onToggle }: OptionRowProps) {
  const cribSigned = isDealer ? option.crib : -option.crib;
  const stats = useMemo(() => (open ? handStats(option.keep, dealt) : null), [open, option]);
  return (
    <div>
      <button type="button" class={`option${best ? ' best' : ''}`} onClick={onToggle} aria-expanded={open}>
        <span class="option-top">
          <span>Throw <CardsText cards={option.discard} /> <span class="muted small">· keep <CardsText cards={option.keep} /></span></span>
          <span class="option-net">{winChance !== null ? percent(winChance) : signed(option.net, 1)}</span>
        </span>
        <span class="option-sub">
          Hand {option.hand.toFixed(1)} · Crib {signed(cribSigned, 1)} · Peg {signed(option.peg, 1)}
          {winChance !== null ? ` · ${signed(option.net, 1)} pts` : ''}
        </span>
      </button>
      {open && stats ? (
        <div class="option-detail stack tight">
          <p class="small">
            Your hand averages <strong>{stats.mean.toFixed(2)}</strong> points (from {stats.min} to {stats.max}), depending on the starter.
          </p>
          <DistributionChart distribution={stats.distribution} unit="starters" outcomes={46} label="Chance of each hand score" />
          <p class="small">
            {isDealer
              ? <>Throwing <CardsText cards={option.discard} /> into your own crib is worth about <strong>{option.crib.toFixed(2)}</strong> points to you.</>
              : <>Throwing <CardsText cards={option.discard} /> gives your opponent’s crib about <strong>{option.crib.toFixed(2)}</strong> points.</>}
            {' '}Pegging with these four: {signed(option.peg, 2)} compared with an average hand.
          </p>
        </div>
      ) : null}
    </div>
  );
}
