import { useMemo, useState } from 'preact/hooks';
import { loadJson, saveJson } from '../../../app/storage.ts';
import { UndoIcon } from '../../../app/icons.tsx';
import { analyzePlays, isEndgame } from '../../ai/pegSearch.ts';
import {
  type AssistEvent, type PegAssistState, assistView, myLegalCards, myPlay, oppCanSayGo, oppGo, oppPlay, startAssist, unseenCards,
} from '../../assist/pegAssistant.ts';
import { addPoints, loadTracker, newTracker, saveTracker, winnerOf } from '../../assist/tracker.ts';
import { type Card, DECK, cardLabel } from '../../core/cards.ts';
import { describeReason } from '../../core/pegging.ts';
import { createRng } from '../../core/rng.ts';
import { CardEntryPanel, CardPicker, useCardEntry } from '../components/CardEntry.tsx';
import { Segmented, digitsOf, percent, signed } from '../components/controls.tsx';
import { CardText, PlayingCard } from '../components/PlayingCard.tsx';
import { fitScan, ScanButton } from '../components/ScanButton.tsx';

type Action = { readonly t: 'me' | 'opp'; readonly id: number } | { readonly t: 'go' };

interface Saved {
  readonly mine: readonly number[];
  readonly starter: number;
  readonly discards: readonly number[];
  readonly iAmDealer: boolean;
  readonly myScore: number | null;
  readonly oppScore: number | null;
  readonly actions: readonly Action[];
  /** This hand's pegging points have been put on the score tracker (saved, so they can't be added twice). */
  readonly addedToTracker?: boolean;
}

const KEY = 'pegging:session';

function rebuild(saved: Saved): PegAssistState[] {
  let s = startAssist({
    myCards: saved.mine.map((id) => DECK[id]), starter: DECK[saved.starter],
    discards: saved.discards.map((id) => DECK[id]), iAmDealer: saved.iAmDealer,
  });
  const history = [s];
  for (const a of saved.actions) {
    try {
      s = a.t === 'me' ? myPlay(s, DECK[a.id]) : a.t === 'opp' ? oppPlay(s, DECK[a.id]) : oppGo(s);
      history.push(s);
    } catch {
      break;
    }
  }
  return history;
}

export function PeggingPage() {
  const [saved, setSavedState] = useState<Saved | null>(() => loadJson<Saved | null>(KEY, null));
  const setSaved = (s: Saved | null) => { setSavedState(s); saveJson(KEY, s); };
  return saved ? <PegTable saved={saved} setSaved={setSaved} /> : <PegSetup onStart={setSaved} />;
}

// ---------- setup ----------

const LABELS = ['Card 1', 'Card 2', 'Card 3', 'Card 4', 'Starter', 'Threw (optional)', 'Threw (optional)'];

function PegSetup({ onStart }: { onStart: (s: Saved) => void }) {
  const entry = useCardEntry(7, 'pegging:setup');
  const [dealer, setDealer] = useState<'me' | 'them'>(() => loadJson<'me' | 'them'>('pegging:dealer', 'them'));
  const tracker = loadTracker();
  const [myScore, setMyScore] = useState(tracker ? String(tracker.scores[tracker.me]) : '');
  const [oppScore, setOppScore] = useState(tracker ? String(tracker.scores[1 - tracker.me]) : '');
  const ready = entry.slots.slice(0, 5).every((c) => c !== null);
  const start = () => {
    const mine = entry.slots.slice(0, 4).filter((c): c is Card => c !== null);
    const starter = entry.slots[4];
    if (mine.length !== 4 || !starter) return;
    saveJson('pegging:dealer', dealer);
    // A game in progress is below 121 (the boxes are capped at 120, but the tracker could hold a finished game).
    const score = (v: string) => (v === '' ? null : Math.min(120, Number(v)));
    onStart({
      mine: mine.map((c) => c.id), starter: starter.id,
      discards: entry.slots.slice(5).filter((c): c is Card => c !== null).map((c) => c.id),
      iAmDealer: dealer === 'me',
      myScore: score(myScore), oppScore: score(oppScore),
      actions: [],
    });
  };
  return (
    <div class="stack">
      <p class="muted small">Enter the four cards you kept and the starter. Adding the two you threw helps the suggestions a little.</p>
      <Segmented label="Who dealt?" value={dealer} onChange={setDealer}
        options={[{ value: 'them', label: 'They dealt (I lead)' }, { value: 'me', label: 'I dealt (they lead)' }]} />
      <section class="panel">
        <CardEntryPanel entry={entry} labels={LABELS} dividers={[4]} breaks={[5]} starterSlots={[4]}
          actions={<ScanButton expected="4 cards plus a starter (the cut card)" onCards={(cards) => entry.setAll(fitScan(cards, 5, 4))} />} />
      </section>
      <section class="panel stack tight">
        <h3>Scores (optional)</h3>
        <p class="small muted">Near the end of a game, suggestions aim to win rather than to score the most.</p>
        <div class="row">
          <label class="field"><span>Mine</span>
            <input class="input num-input" type="number" inputMode="numeric" value={myScore}
              onInput={(e) => setMyScore(digitsOf(e.currentTarget, 3, 120))} />
          </label>
          <label class="field"><span>Theirs</span>
            <input class="input num-input" type="number" inputMode="numeric" value={oppScore}
              onInput={(e) => setOppScore(digitsOf(e.currentTarget, 3, 120))} />
          </label>
        </div>
      </section>
      <button type="button" class="btn primary big" disabled={!ready} onClick={start}>Start pegging</button>
    </div>
  );
}

// ---------- the play ----------

function eventText(e: AssistEvent): string | null {
  const who = (w: 'me' | 'opp') => (w === 'me' ? 'You' : 'They');
  switch (e.type) {
    case 'play': {
      const pts = e.reasons.map(describeReason).join(', ');
      return `${who(e.who)} played ${cardLabel(e.card)} (${e.count})${pts ? `: ${pts}` : ''}`;
    }
    case 'go':
      return e.who === 'me' ? `You can’t play: Go` : `They said Go`;
    case 'goPoint':
      return `${who(e.who)}: ${describeReason(e.reason)}`;
    case 'reset':
      return 'Count starts again at 0';
  }
}

function PegTable({ saved, setSaved }: { saved: Saved; setSaved: (s: Saved | null) => void }) {
  const history = useMemo(() => rebuild(saved), [saved]);
  const s = history[history.length - 1];

  const act = (a: Action) => setSaved({ ...saved, actions: [...saved.actions.slice(0, history.length - 1), a] });
  const undo = () => setSaved({ ...saved, actions: saved.actions.slice(0, Math.max(0, history.length - 2)) });

  const myScore = (saved.myScore ?? 0) + s.points.me;
  const oppScore = (saved.oppScore ?? 0) + s.points.opp;
  const endgame = saved.myScore !== null && saved.oppScore !== null && isEndgame(myScore, oppScore);

  const advice = useMemo(() => {
    if (s.toPlay !== 'me' || myLegalCards(s).length === 0) return null;
    const rng = createRng(1000 + history.length * 7919 + saved.mine.reduce((a, b) => a * 31 + b, 0));
    return analyzePlays(assistView(s, myScore, oppScore), { rng, method: 'full', samples: 200, endgame });
  }, [s]);

  const used = useMemo(() => {
    const unseen = new Set(unseenCards(s, DECK));
    return new Set(DECK.filter((c) => !unseen.has(c) || s.count + c.value > 31));
  }, [s]);

  const recent = s.events.map(eventText).filter((t): t is string => t !== null).slice(-4);
  const bestRank = advice?.choices[0]?.card.rank;

  const tracker = loadTracker() ?? newTracker();
  const trackerOver = winnerOf(tracker) !== null;
  const addToTracker = () => {
    if (saved.addedToTracker || trackerOver) return;
    let next = tracker;
    if (s.points.me > 0) next = addPoints(next, tracker.me, s.points.me, 'pegging');
    if (s.points.opp > 0) next = addPoints(next, (1 - tracker.me) as 0 | 1, s.points.opp, 'pegging');
    saveTracker(next);
    setSaved({ ...saved, addedToTracker: true });
  };

  return (
    <div class="stack">
      <div class="table">
        <div class="table-top">
          <span class="player-tag">You {s.points.me} · They {s.points.opp}</span>
          <span class="small muted">They hold {s.oppLeft} card{s.oppLeft === 1 ? '' : 's'}</span>
        </div>
        <div class="table-mid">
          <div class="deck-spot"><PlayingCard card={s.starter} size="sm" /><span>Starter</span></div>
          <div class="pile">
            {s.sequence.length === 0 ? <span class="muted small">No cards in this count</span> : s.sequence.map((c) => {
              const mine = s.played.find((p) => p.card === c)?.who === 'me';
              return <PlayingCard key={c.id} card={c} size="sm" class={mine ? 'mine' : 'theirs'} />;
            })}
          </div>
          <div class="count-badge" aria-label={`Count ${s.count}`}>{s.count}<small>count</small></div>
        </div>
        <div class="feed" aria-live="polite">
          {recent.map((t, i) => <div key={`${s.events.length}-${i}`} class={`feed-line${/for \d/.test(t) ? ' score' : ''}`}>{t}</div>)}
        </div>
      </div>

      {s.toPlay === 'me' ? (
        <section class="panel stack">
          <h2>Your turn</h2>
          <div class="card-row" style={{ justifyContent: 'center' }}>
            {s.myHand.map((c) => {
              const legal = s.count + c.value <= 31;
              return <PlayingCard key={c.id} card={c} disabled={!legal} highlight={legal && c.rank === bestRank} onClick={() => act({ t: 'me', id: c.id })} />;
            })}
          </div>
          {advice ? <Advice advice={advice} /> : null}
        </section>
      ) : s.toPlay === 'opp' ? (
        <section class="panel stack">
          <h2>What did they play?</h2>
          <p class="small muted">Tap the rank. Suits don’t matter in pegging.</p>
          <CardPicker used={used} rankOnly onPick={(c) => act({ t: 'opp', id: c.id })} />
          <button type="button" class="btn block" disabled={!oppCanSayGo(s)} onClick={() => act({ t: 'go' })}>
            They can’t play (Go)
          </button>
        </section>
      ) : (
        <section class="panel stack">
          <h2>Pegging’s done</h2>
          <p>You pegged <strong>{s.points.me}</strong>, they pegged <strong>{s.points.opp}</strong>. Now count the hands.</p>
          {saved.addedToTracker ? (
            <p class="small">Added to the <a href="#/assist/score">score tracker</a>.</p>
          ) : trackerOver && (s.points.me > 0 || s.points.opp > 0) ? (
            <p class="small muted">The <a href="#/assist/score">score tracker</a>’s game is over, so these points can’t be added. Start a new game there first.</p>
          ) : null}
          <div class="row">
            {!saved.addedToTracker && !trackerOver && (s.points.me > 0 || s.points.opp > 0) ? (
              <button type="button" class="btn" onClick={addToTracker}>Add to the score tracker</button>
            ) : null}
            <a class="btn ghost" href="#/assist/count">Count a hand</a>
          </div>
        </section>
      )}

      <div class="row between">
        <button type="button" class="btn small" onClick={undo} disabled={history.length <= 1}><UndoIcon /> Undo</button>
        <button type="button" class="btn small" onClick={() => { if (window.confirm('Start a new hand?')) setSaved(null); }}>New hand</button>
      </div>
    </div>
  );
}

function Advice({ advice }: { advice: ReturnType<typeof analyzePlays> }) {
  const best = advice.choices[0];
  const win = advice.mode === 'win';
  if (advice.choices.length === 1) {
    return <p class="hint-box">Only one card can be played: <CardText card={best.card} />.</p>;
  }
  return (
    <div class="hint-box stack tight" style={{ color: 'inherit' }}>
      <span>Suggested: play <strong><CardText card={best.card} /></strong>{best.immediate > 0 ? ` (scores ${best.immediate} now)` : ''}.</span>
      <table class="data-table">
        <thead><tr><th>Card</th><th>Now</th><th>{win ? 'Win chance' : 'Rest of hand'}</th></tr></thead>
        <tbody>
          {advice.choices.map((c) => (
            <tr key={c.card.id} class={c === best ? 'best' : ''}>
              <td><CardText card={c.card} /></td>
              <td>{c.immediate > 0 ? `+${c.immediate}` : '0'}</td>
              <td>{win ? percent(c.value) : signed(c.value, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <span class="tiny muted">
        {win
          ? 'Chance of winning the game with each card, from 200 guesses at their cards.'
          : '“Rest of hand”: your pegging points minus theirs from here to the end of the hand, averaged over 200 guesses at their cards with both sides playing well.'}
      </span>
    </div>
  );
}
