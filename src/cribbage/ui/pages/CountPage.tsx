import { useEffect, useMemo, useState } from 'preact/hooks';
import { useSettings } from '../../../app/settings.ts';
import { loadJson, saveJson } from '../../../app/storage.ts';
import { handStats } from '../../ai/handValue.ts';
import { type Side, addPoints, loadTracker, newTracker, saveTracker, winnerOf } from '../../assist/tracker.ts';
import { JACK } from '../../core/cards.ts';
import { scoreShow } from '../../core/scoring.ts';
import { CardEntryPanel, useCardEntry } from '../components/CardEntry.tsx';
import { Check, Segmented, digitsOf } from '../components/controls.tsx';
import { fitScan, ScanButton } from '../components/ScanButton.tsx';
import { ShowBreakdown } from '../components/ShowBreakdown.tsx';

type Mode = 'hand' | 'crib';
const LABELS = ['Card 1', 'Card 2', 'Card 3', 'Card 4', 'Starter'];

export function CountPage() {
  const [settings] = useSettings();
  const entry = useCardEntry(5, 'count:cards');
  const [mode, setModeState] = useState<Mode>(() => loadJson<Mode>('count:mode', 'hand'));
  const [selfCount, setSelfCountState] = useState(() => loadJson('count:self', false));
  const [claim, setClaim] = useState('');
  const [checked, setChecked] = useState(false);

  const setMode = (m: Mode) => { setModeState(m); saveJson('count:mode', m); };
  const setSelfCount = (v: boolean) => { setSelfCountState(v); saveJson('count:self', v); };

  const hand = entry.slots.slice(0, 4);
  const starter = entry.slots[4];
  const handComplete = hand.every((c) => c !== null);
  const key = entry.slots.map((c) => c?.id ?? '-').join(',') + mode;

  // A new hand needs a new count.
  useEffect(() => {
    setChecked(false);
    setClaim('');
  }, [key]);

  const score = useMemo(
    () => (entry.complete && starter ? scoreShow(entry.cards.slice(0, 4), starter, { isCrib: mode === 'crib' }) : null),
    [key],
  );
  const before = useMemo(() => {
    if (!handComplete || starter) return null;
    const cards = hand.filter((c) => c !== null);
    return handStats(cards, cards, mode === 'crib');
  }, [key]);

  const showAnswer = score && (!selfCount || checked);
  const claimed = claim === '' ? null : Number(claim);

  return (
    <div class="stack">
      <Segmented label="What are you counting?" value={mode} onChange={setMode}
        options={[{ value: 'hand', label: 'A hand' }, { value: 'crib', label: 'The crib' }]} />
      <section class="panel">
        <CardEntryPanel entry={entry} labels={LABELS} dividers={[4]} starterSlots={[4]}
          actions={<ScanButton expected="4 cards plus a starter (the cut card)" onCards={(cards) => entry.setAll(fitScan(cards, 5, 4))} />} />
      </section>

      <Check checked={selfCount} onChange={setSelfCount} label="Let me count it first"
        hint={settings.muggins ? 'Muggins is on: points you miss would go to your opponent.' : 'Practise counting, or check a count at the table.'} />

      {before ? (
        <section class="panel stack tight">
          <h2>Before the cut</h2>
          <p>
            Over every possible starter, this {mode} averages <strong>{before.mean.toFixed(1)}</strong> points
            (anywhere from {before.min} to {before.max}).
          </p>
          <p class="small muted">Add the starter to count it exactly.</p>
        </section>
      ) : null}

      {score && selfCount && !checked ? (
        <section class="panel stack">
          <h2>What’s it worth?</h2>
          <form class="row" onSubmit={(e) => { e.preventDefault(); if (claim !== '') setChecked(true); }}>
            <input class="input num-input" type="number" inputMode="numeric" min={0} max={29} value={claim} autoFocus
              aria-label="Your count" onInput={(e) => setClaim(digitsOf(e.currentTarget, 2))} />
            <button type="submit" class="btn primary" disabled={claim === ''}>Check</button>
            <button type="button" class="btn ghost" onClick={() => setChecked(true)}>Just show me</button>
          </form>
        </section>
      ) : null}

      {showAnswer && score ? (
        <section class="panel stack">
          {claimed !== null && selfCount ? <Verdict claimed={claimed} actual={score.total} muggins={settings.muggins} /> : null}
          <div class="total-line">
            <span class="total-big">{score.total}</span>
            <span class="muted">{score.total === 1 ? 'point' : 'points'}{mode === 'crib' ? ' in the crib' : ''}</span>
          </div>
          <ShowBreakdown score={score} />
          {mode === 'crib' && score.subtotals.flush === 0 && hand.every((c) => c?.suit === hand[0]?.suit) ? (
            <p class="small muted">A crib only scores a flush when the starter matches too, so these four don’t count as a flush.</p>
          ) : null}
          {starter?.rank === JACK ? (
            <p class="small muted">The starter is a Jack: the dealer pegs 2 for “his heels” when it’s cut. That isn’t part of this count.</p>
          ) : null}
          <AddToTracker key={key} handKey={key} points={score.total} note={mode} />
        </section>
      ) : null}
    </div>
  );
}

const ADDED_KEY = 'count:added';

/**
 * Add the count to the score tracker, for either player. The hand stays on screen when you come back to
 * this page, so which hand was added (and for whom) is saved too: the same count can't be added twice.
 */
function AddToTracker({ handKey, points, note }: { handKey: string; points: number; note: string }) {
  const [added, setAdded] = useState<string | null>(() => {
    const last = loadJson<{ key: string; name: string } | null>(ADDED_KEY, null);
    return last?.key === handKey ? last.name : null;
  });
  if (added) {
    return <p class="small">Added {points} for {added} on the <a href="#/assist/score">score tracker</a>.</p>;
  }
  const tracker = loadTracker() ?? newTracker();
  if (points <= 0 || winnerOf(tracker) !== null) return null;
  const add = (side: Side) => {
    saveTracker(addPoints(tracker, side, points, note));
    saveJson(ADDED_KEY, { key: handKey, name: tracker.names[side] });
    setAdded(tracker.names[side]);
  };
  const them = (1 - tracker.me) as Side;
  return (
    <div class="row">
      <span class="small muted grow">Add {points} to the score tracker for:</span>
      <button type="button" class="btn small" onClick={() => add(tracker.me)}>{tracker.names[tracker.me]}</button>
      <button type="button" class="btn small" onClick={() => add(them)}>{tracker.names[them]}</button>
    </div>
  );
}

function Verdict({ claimed, actual, muggins }: { claimed: number; actual: number; muggins: boolean }) {
  if (claimed === actual) return <p class="notice good"><strong>Right!</strong> It’s {actual}.</p>;
  if (claimed < actual) {
    const missed = actual - claimed;
    return (
      <p class="notice warn">
        You said {claimed}, but it’s {actual}: you missed {missed}.{' '}
        {muggins ? `With muggins, your opponent can call “muggins” and peg those ${missed} themselves.` : 'Check the list below.'}
      </p>
    );
  }
  return <p class="notice bad">You said {claimed}, but it’s only {actual}. You may only peg what the hand is worth.</p>;
}
