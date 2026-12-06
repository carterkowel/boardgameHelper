import { useState } from 'preact/hooks';
import { UndoIcon } from '../../../app/icons.tsx';
import { useSettings } from '../../../app/settings.ts';
import { winProbability } from '../../ai/winProb.ts';
import {
  type Side, type TrackerState, addPoints, currentResult, loadTracker, matchTotals, newTracker, passDeal, saveTracker, setDealer,
  startNewGame, undo,
} from '../../assist/tracker.ts';
import { Board } from '../components/Board.tsx';
import { boardTheme } from '../components/boardThemes.ts';
import { Keypad, Sheet, percent } from '../components/controls.tsx';

const QUICK = [1, 2, 3, 4, 5, 6, 8, 12];

export function TrackerPage() {
  const [settings] = useSettings();
  const [state, setStateRaw] = useState<TrackerState>(() => loadTracker() ?? newTracker([settings.playerName || 'You', 'Opponent']));
  const [pad, setPad] = useState<Side | null>(null);
  const [padValue, setPadValue] = useState('');
  const setState = (s: TrackerState) => { setStateRaw(s); saveTracker(s); };
  const theme = boardTheme(settings.boardTheme);
  const result = currentResult(state);
  const totals = matchTotals(state);
  const me = state.me;
  const them = (1 - me) as Side;

  const rename = (side: Side, name: string) => {
    const names: [string, string] = [state.names[0], state.names[1]];
    names[side] = name;
    setState({ ...state, names });
  };

  const add = (side: Side, points: number) => setState(addPoints(state, side, points));
  const last = state.history.at(-1);

  const chance = state.dealer === null || result ? null : winProbability(state.scores[me], state.scores[them], state.dealer === me);

  return (
    <div class="stack">
      <Board theme={settings.boardTheme} scores={state.scores} backPegs={state.backPegs} names={state.names} dealer={state.dealer} />

      {result ? (
        <section class="notice good stack tight">
          <strong style={{ fontSize: '1.1rem' }}>
            {state.names[result.winner]} wins{result.kind === 'skunk' ? ' with a skunk (counts as 2 games)' : result.kind === 'doubleSkunk' ? ' with a double skunk (counts as 4 games)' : ''}!
          </strong>
          <span class="small">{state.names[1 - result.winner]} finished on {result.loserScore}.</span>
          <button type="button" class="btn primary" onClick={() => setState(startNewGame(state))}>New game</button>
        </section>
      ) : null}

      <div class="tracker-players">
        {([0, 1] as const).map((side) => (
          <div key={side} class="tracker-player" style={{ '--peg': theme.colors.pegs[side] }}>
            <div class="row nowrap between">
              <input class="name-input" value={state.names[side]} maxLength={16} aria-label={`Player ${side + 1} name`}
                onInput={(e) => rename(side, e.currentTarget.value)} />
              {state.dealer === side ? <span class="dealer-chip" title="Dealer">D</span> : null}
            </div>
            <span class={`big-score${last?.player === side && last.points > 0 ? ' bump' : ''}`} key={`${side}-${state.scores[side]}`}>
              {state.scores[side]}
            </span>
            <span class="tiny muted">{state.scores[side] >= 121 ? 'Winner' : `needs ${121 - state.scores[side]}`}</span>
            <div class="quick-adds">
              {QUICK.map((n) => (
                <button key={n} type="button" disabled={!!result} onClick={() => add(side, n)} aria-label={`Add ${n} for ${state.names[side]}`}>+{n}</button>
              ))}
            </div>
            <button type="button" class="btn small" disabled={!!result} onClick={() => { setPad(side); setPadValue(''); }}>Other…</button>
          </div>
        ))}
      </div>

      <div class="row between">
        <button type="button" class="btn small" onClick={() => setState(undo(state))} disabled={state.history.length === 0}><UndoIcon /> Undo</button>
        <div class="row">
          <span class="small muted">Dealer:</span>
          <button type="button" class="btn small" onClick={() => setState(state.dealer === null ? setDealer(state, me) : passDeal(state))}>
            {state.dealer === null ? 'Set dealer' : `${state.names[state.dealer]} · next deal`}
          </button>
        </div>
      </div>

      {chance !== null ? (
        <section class="panel stack tight">
          <h3>Chance of winning</h3>
          <div class="row between">
            <span><strong>{state.names[me]}</strong> {percent(chance)}</span>
            <span>{percent(1 - chance)} <strong>{state.names[them]}</strong></span>
          </div>
          <div class="meter" aria-hidden="true"><div style={{ width: `${chance * 100}%`, background: theme.colors.pegs[me] }} /></div>
          <p class="tiny muted">
            Estimated for the start of a deal with {state.names[state.dealer ?? 0]} dealing, between strong players. Tap “next deal” as the deal passes.
          </p>
          <label class="check" style={{ padding: 0 }}>
            <input type="checkbox" checked={me === 1} onChange={(e) => setState({ ...state, me: e.currentTarget.checked ? 1 : 0 })} />
            <span class="check-text"><small>I’m {state.names[1]} (show chances from their side)</small></span>
          </label>
        </section>
      ) : !result ? (
        <p class="small muted">Set the dealer to see each player’s chance of winning.</p>
      ) : null}

      <SkunkWatch state={state} />

      {state.games.length > 0 ? (
        <section class="panel stack tight">
          <h3>Match</h3>
          <p class="small">
            {state.names[0]} {totals.wins[0]} – {totals.wins[1]} {state.names[1]} in games
            {totals.points[0] !== totals.wins[0] || totals.points[1] !== totals.wins[1]
              ? ` (${totals.points[0]} – ${totals.points[1]} counting skunks)` : ''}
          </p>
        </section>
      ) : null}

      {state.history.length > 0 ? (
        <details class="panel">
          <summary><strong>This game’s scores</strong></summary>
          <div class="history" style={{ marginTop: '8px' }}>
            {[...state.history].reverse().map((h, i) => (
              <div key={state.history.length - i} class="h-line">
                <span>{h.points > 0 ? `${state.names[h.player]} +${h.points}${h.note ? ` (${h.note})` : ''}` : `${state.names[h.player]} deals`}</span>
                <span class="muted num">{h.points > 0 ? `${h.before.scores[h.player]} → ${Math.min(121, h.before.scores[h.player] + h.points)}` : ''}</span>
              </div>
            ))}
          </div>
        </details>
      ) : null}

      <button type="button" class="btn ghost small" onClick={() => { if (window.confirm('Clear the board and start a new game?')) setState(startNewGame({ ...state, scores: [0, 0] })); }}>
        Restart this game
      </button>

      {pad !== null ? (
        <Sheet title={`Points for ${state.names[pad]}`} onClose={() => setPad(null)}>
          <Keypad value={padValue} onChange={setPadValue} submitLabel="Add" onSubmit={() => {
            const n = Number(padValue);
            if (n > 0) add(pad, n);
            setPad(null);
          }} />
        </Sheet>
      ) : null}
    </div>
  );
}

function SkunkWatch({ state }: { state: TrackerState }) {
  const [a, b] = state.scores;
  const leader = a >= b ? 0 : 1;
  const trailer = 1 - leader;
  const lead = state.scores[leader];
  const trail = state.scores[trailer];
  if (lead < 100 || lead >= 121 || trail >= 91) return null;
  const line = trail < 61 ? 'double skunk line (61)' : 'skunk line (91)';
  return (
    <p class="notice warn small">
      Skunk watch: {state.names[trailer]} is on {trail}, below the {line}. If {state.names[leader]} reaches 121 first,
      it counts as {trail < 61 ? 'four' : 'two'} games.
    </p>
  );
}
