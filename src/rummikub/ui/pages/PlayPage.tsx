// Play Rummikub against one to three computer players.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Settings, computerPause, isOneScreen, rummikubRules, useSettings } from '../../../app/settings.ts';
import { createRng, randomInt, randomSeed } from '../../../cribbage/core/rng.ts';
import { Check, Segmented, SpeedPicker, percent, signed } from '../../../cribbage/ui/components/controls.tsx';
import type { GameState, TurnRecord } from '../../core/game.ts';
import { type Tile, countsOf, tileName } from '../../core/tiles.ts';
import type { Explanation } from '../../solver/explain.ts';
import { bestMeldPoints } from '../../solver/meld.ts';
import {
  HUMAN, LEVELS, type Hint, type PlayAction, type Records, type RunningScore, type Session, actionOf, addResult, addToRunning,
  clearRunning, computerAction, hintFor, humanPlay, levelInfo, loadRecords, loadRunning, loadSession, recordKey, replay, saveSession,
} from '../../play/session.ts';
import { RummikubLevelPicker } from '../components/LevelPicker.tsx';
import { PlanView } from '../components/PlanView.tsx';
import { RackView, SORT_OPTIONS, SetView, TableSets, type TileSort } from '../components/Tiles.tsx';
import { SlowPlayView } from '../components/StrategyNote.tsx';
import { RummikubOneScreen } from './OneScreenTable.tsx';

export function PlayPage() {
  const [session, setSessionState] = useState<Session | null>(() => loadSession());
  const setSession = (s: Session | null) => {
    setSessionState(s);
    saveSession(s);
  };
  // Keyed by the game, so "Play again" starts with a clean slate (no selection or hint left over).
  return session
    ? <GameTable key={`${session.config.seed}-${session.config.startedAt}`} session={session} setSession={setSession} />
    : <PlaySetup onStart={setSession} />;
}

function newSession(s: Settings): Session {
  const seed = randomSeed();
  const players = s.rummikubPlayers;
  return {
    version: 1,
    config: {
      seed, players, level: s.rummikubLevel, scoring: s.rummikubScoring, hints: s.rummikubHints,
      firstPlayer: randomInt(players, createRng(seed ^ 0x5bd1e995)), startedAt: Date.now(), rules: rummikubRules(s),
    },
    actions: [],
  };
}

export function playerNames(players: number, you: string): string[] {
  return [you, ...Array.from({ length: players - 1 }, (_, i) => `Computer ${i + 1}`)];
}

// ---------- setup ----------

const PLAYER_OPTIONS = [
  { value: '2', label: '2 players' },
  { value: '3', label: '3 players' },
  { value: '4', label: '4 players' },
] as const;

function PlaySetup({ onStart }: { onStart: (s: Session) => void }) {
  const [settings, update] = useSettings();
  const [running, setRunning] = useState<RunningScore | null>(loadRunning);
  const players = settings.rummikubPlayers;
  const start = (
    <button type="button" class="btn primary big" onClick={() => onStart(newSession(settings))}>
      Start a {players}-player game
    </button>
  );
  const playerPicker = (
    <Segmented label="Players" value={String(players)} options={PLAYER_OPTIONS}
      onChange={(v) => update({ rummikubPlayers: Number(v) })} />
  );
  if (isOneScreen(settings)) {
    return (
      <div class="stack">
        {start}
        <section class="panel stack tight">
          <h2>Players</h2>
          {playerPicker}
          <p class="small muted" style={{ margin: 0 }}>Computer players: {levelInfo(settings.rummikubLevel).name} (you can change it in Settings).</p>
        </section>
      </div>
    );
  }
  return (
    <div class="stack">
      <section class="panel stack tight">
        <h2>Players</h2>
        {playerPicker}
        <p class="tiny muted">You and {players - 1} computer player{players === 2 ? '' : 's'}.</p>
      </section>
      <section class="panel stack tight">
        <h2>Computer players</h2>
        <RummikubLevelPicker value={settings.rummikubLevel} onChange={(rummikubLevel) => update({ rummikubLevel })} players={settings.rummikubPlayers} />
      </section>
      <section class="panel stack tight">
        <h2>Options</h2>
        {settings.bubby ? null : (
          <Check checked={settings.rummikubHints} onChange={(rummikubHints) => update({ rummikubHints })} label="Hints"
            hint="A Hint button on your turns: the play that gets the most tiles down, step by step, and what the best strategy would play instead." />
        )}
        <Check checked={settings.rummikubScoring} onChange={(rummikubScoring) => update({ rummikubScoring })} label="Keep score"
          hint="Everyone else loses what’s left on their rack (a joker costs 30) and the winner gains it. Off: whoever goes out first wins, and that’s all." />
        <SpeedPicker />
      </section>
      <p class="tiny muted" style={{ margin: 0 }}>
        Rules: {rulesSummary(settings)}. <a href="#/rummikub/rules">Change them</a>
      </p>
      {start}
      {settings.rummikubScoring && running ? (
        <section class="panel stack tight">
          <h2>Running score</h2>
          <RunningTable running={running} names={playerNames(running.players, settings.playerName.trim() || 'You')} />
          {running.players !== players ? (
            <p class="tiny muted" style={{ margin: 0 }}>This total is for {running.players}-player games. A {players}-player game starts a new one.</p>
          ) : null}
          <div class="row">
            <button type="button" class="btn small" onClick={() => {
              if (window.confirm('Start a new running score? The current total will be forgotten.')) {
                clearRunning();
                setRunning(null);
              }
            }}>Start a new total</button>
          </div>
        </section>
      ) : null}
      <RecordTable records={loadRecords()} />
    </div>
  );
}

/** "30-point meld, play on after it, free jokers". */
export function rulesSummary(s: Settings): string {
  return [
    `${s.rummikubMeldPoints}-point meld`,
    s.rummikubPlayAfterMeld ? 'play on after it' : 'the meld is the whole turn',
    s.rummikubFreeJokers ? 'jokers move freely' : 'jokers only freed by a swap',
  ].join(', ');
}

function RunningTable({ running, names }: { running: RunningScore; names: readonly string[] }) {
  const lead = Math.max(...running.totals);
  return (
    <table class="data-table">
      <thead><tr><th>Player</th><th>Total after {running.games} game{running.games === 1 ? '' : 's'}</th></tr></thead>
      <tbody>
        {names.map((name, p) => (
          <tr key={p} class={running.totals[p] === lead && lead > 0 ? 'best' : ''}>
            <td>{name}</td>
            <td>{signed(running.totals[p], 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecordTable({ records }: { records: Records }) {
  const rows = [2, 3, 4].flatMap((players) => LEVELS.map((l) => ({ players, l, r: records[recordKey(players, l.level)] })))
    .filter((row) => row.r?.played);
  if (rows.length === 0) return null;
  return (
    <section class="panel">
      <h2>Your record</h2>
      <table class="data-table">
        <thead><tr><th>Game</th><th>Won</th><th>Win %</th><th>Fair share</th></tr></thead>
        <tbody>
          {rows.map(({ players, l, r }) => (
            <tr key={`${players}-${l.level}`}>
              <td>{players} players, {l.name}</td>
              <td>{Number(r.won.toFixed(1))} of {r.played}</td>
              <td>{percent(r.won / r.played)}</td>
              <td>{percent(1 / players)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="tiny muted" style={{ marginTop: '6px' }}>Fair share: how often you’d win if everyone played equally well.</p>
    </section>
  );
}

// ---------- the game ----------

function GameTable({ session, setSession }: { session: Session; setSession: (s: Session | null) => void }) {
  const [settings, update] = useSettings();
  const { config } = session;
  const { state, applied, seenTable, drawn } = useMemo(() => replay(session), [session]);
  const names = playerNames(config.players, settings.playerName.trim() || 'You');
  const myTurn = !state.result && state.turn === HUMAN;
  const melded = state.melded[HUMAN];
  const rack = state.racks[HUMAN];
  const [selected, setSelected] = useState<readonly Tile[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [mine, setMine] = useState<Explanation | null>(null);
  const sort: TileSort = settings.rummikubSort;
  // Bubby mode keeps it simple: no hints, and no step-by-step account of your play.
  const simple = settings.bubby;
  const hints = config.hints && !simple;

  const push = (action: PlayAction) => {
    setHint(null);
    setProblem(null);
    setSession({ ...session, actions: [...session.actions.slice(0, applied), action] });
  };

  // The computer players move one after another, with a pause (Settings: computer speed) so you can follow them.
  useEffect(() => {
    if (state.result || state.turn === HUMAN) return;
    const timer = window.setTimeout(() => push(computerAction(state, config.level)), computerPause(settings.gameSpeed, 'rummikubTurn'));
    return () => window.clearTimeout(timer);
  }, [session]);

  // Record the result once, and add it to the running score when scoring.
  useEffect(() => {
    if (!state.result || session.recorded) return;
    addResult(loadRecords(), config, state);
    if (config.scoring) addToRunning(state);
    setSession({ ...session, recorded: true });
  }, [state.result]);
  const [runningVersion, setRunningVersion] = useState(0);
  const running = useMemo(() => {
    const r = config.scoring ? loadRunning() : null;
    return r && r.players === config.players ? r : null;
  }, [session, runningVersion]);

  const toggle = (tile: Tile) => {
    setProblem(null);
    setSelected(selected.includes(tile) ? selected.filter((t) => t !== tile) : [...selected, tile]);
  };
  const play = () => {
    const result = humanPlay(state, selected);
    if (!result.ok) {
      setProblem(result.problem);
      return;
    }
    setMine(result.explanation);
    setSelected([]);
    push(actionOf(result.move));
  };
  const draw = () => {
    setSelected([]);
    setMine(null);
    push({ t: 'draw' });
  };
  const quit = () => {
    if (state.result || window.confirm('Quit this game? It won’t count in your record.')) setSession(null);
  };
  const selectedPoints = useMemo(() => (melded || selected.length < 3 ? null : bestMeldPoints(countsOf(selected))), [selected, melded]);
  const newTiles = useMemo(() => new Set(state.table.flat().filter((t) => !seenTable.has(t))), [state, seenTable]);
  const onAgain = () => setSession(newSession({
    ...settings, rummikubPlayers: config.players, rummikubLevel: config.level, rummikubScoring: config.scoring, rummikubHints: config.hints,
    ...(config.rules ? { rummikubMeldPoints: config.rules.meldPoints, rummikubPlayAfterMeld: config.rules.playAfterMeld, rummikubFreeJokers: config.rules.freeJokers } : {}),
  }));

  if (isOneScreen(settings)) {
    // Whose turn is shown at the top, so the news leaves out "… is thinking".
    const news = feedLines(state, names, drawn).filter((t) => !t.endsWith('thinking…')).slice(-2);
    return (
      <RummikubOneScreen state={state} names={names} myTurn={myTurn} sort={sort} selected={selected} onTap={toggle} problem={problem}
        selectedPoints={selectedPoints} newTiles={newTiles} drawn={drawn} news={news}
        onDraw={draw} onPlay={play} onQuit={quit} onAgain={onAgain} />
    );
  }

  return (
    <div class="stack">
      <Players state={state} names={names} running={running} />
      <div class="table rk-table">
        <div class="rk-meta">
          <span>{state.pool.length ? `Pool: ${state.pool.length} tiles` : 'The pool is empty'}</span>
          <span>{levelInfo(config.level).name}{config.scoring ? ' · scoring' : ''}</span>
        </div>
        <Feed state={state} names={names} drawn={drawn} />
        <TableSets sets={state.table} mark={newTiles} size="sm" empty="Nothing on the table yet. The first play is someone’s initial meld." />
        {newTiles.size ? <p class="tiny muted" style={{ margin: 0 }}>Yellow tiles are new since your last turn.</p> : null}
      </div>

      {state.result ? (
        <GameOver state={state} names={names} scoring={config.scoring} running={session.recorded ? running : null}
          onNewTotal={() => {
            if (window.confirm('Start a new running score? The current total will be forgotten.')) {
              clearRunning();
              setRunningVersion(runningVersion + 1);
            }
          }}
          onAgain={onAgain}
          onSetup={() => setSession(null)} />
      ) : (
        // Your rack stays at the bottom of the screen while you look over the table.
        <section class="panel stack tight rk-dock" aria-label="Your rack">
          <div class="row between">
            <h2 style={{ margin: 0 }}>{myTurn ? 'Your turn' : `${names[state.turn]}’s turn…`}</h2>
            <Segmented label="Sort tiles" value={sort} onChange={(rummikubSort) => update({ rummikubSort })}
              options={SORT_OPTIONS} />
          </div>
          <RackView tiles={rack} sort={sort} selected={selected} onTap={toggle} mark={drawn ? new Set([drawn]) : undefined} />
          <p class="tiny muted" style={{ margin: 0 }}>
            {rack.length} tiles
            {melded ? '' : ` · your first play needs sets of your own worth ${state.rules.meldPoints}`}
            {selectedPoints !== null ? ` · selected: ${selectedPoints} points` : myTurn && selected.length === 0 ? ' · tap tiles to play them' : ''}
          </p>
          {problem ? <p class="notice bad small" role="alert">{problem}</p> : null}
          <div class="rk-actions">
            <button type="button" class="btn" disabled={!myTurn} onClick={draw}>{state.pool.length ? 'Draw a tile' : 'Pass'}</button>
            {hints ? (
              <button type="button" class="btn" disabled={!myTurn} onClick={() => setHint(hint ? null : hintFor(state))}>
                {hint ? 'Hide hint' : 'Hint'}
              </button>
            ) : (
              <button type="button" class="btn" disabled={selected.length === 0} onClick={() => setSelected([])}>Clear</button>
            )}
            <button type="button" class="btn primary" disabled={!myTurn || selected.length === 0} onClick={play}>
              {selected.length ? `Play ${selected.length} tile${selected.length === 1 ? '' : 's'}` : 'Play'}
            </button>
          </div>
        </section>
      )}

      {hint && myTurn ? <HintPanel hint={hint} state={state} onSelect={(tiles) => { setSelected(tiles); setProblem(null); }} /> : null}
      {mine && !hint && !simple ? (
        <details class="panel more">
          <summary>How your play fits</summary>
          <div style={{ marginTop: '8px' }}><PlanView explanation={mine} /></div>
        </details>
      ) : null}

      <div class="row between">
        <button type="button" class="btn small" onClick={quit}>{state.result ? 'Done' : 'Quit game'}</button>
        <a class="small" href="#/rummikub/rules">Rules used</a>
      </div>
    </div>
  );
}

function Players({ state, names, running }: { state: GameState; names: readonly string[]; running: RunningScore | null }) {
  return (
    <div class="rk-players" role="list" aria-label="Players">
      {names.map((name, p) => {
        const won = state.result?.winners.includes(p);
        const turn = !state.result && state.turn === p;
        return (
          <div key={p} role="listitem" class={`rk-player${turn ? ' turn' : ''}${won ? ' won' : ''}`}>
            <strong>{name}</strong>
            {state.racks[p].length} tile{state.racks[p].length === 1 ? '' : 's'}
            {state.melded[p] ? '' : ' · no meld yet'}
            {won ? ' · winner' : ''}
            {running ? <span class="tiny muted"> · total {signed(running.totals[p], 0)}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

function turnText(record: TurnRecord, names: readonly string[], drawn: Tile | null): string {
  const who = names[record.player];
  switch (record.action) {
    case 'play':
      return `${who} played ${record.played} tile${record.played === 1 ? '' : 's'}${record.meld ? ' (initial meld)' : ''}.`;
    case 'draw':
      return record.player === HUMAN && drawn ? `${who} drew the ${tileName(drawn)}.` : `${who} drew a tile.`;
    case 'pass':
      return `${who} passed.`;
  }
}

/** What happened since your last turn. */
function feedLines(state: GameState, names: readonly string[], drawn: Tile | null): string[] {
  let start = 0;
  for (let i = state.log.length - 1; i >= 0; i--) {
    if (state.log[i].player === HUMAN) {
      start = i;
      break;
    }
  }
  const lines = state.log.slice(start).map((r) => turnText(r, names, drawn));
  if (state.log.length === 0 && state.turn !== HUMAN) lines.push(`${names[state.turn]} goes first.`);
  if (state.log.length === 0 && state.turn === HUMAN) lines.push('You go first.');
  if (!state.result && state.turn !== HUMAN) lines.push(`${names[state.turn]} is thinking…`);
  return lines;
}

function Feed({ state, names, drawn }: { state: GameState; names: readonly string[]; drawn: Tile | null }) {
  const lines = feedLines(state, names, drawn);
  return (
    <div class="feed" aria-live="polite">
      {lines.slice(-5).map((t, i) => <div key={`${state.log.length}-${i}`} class="feed-line">{t}</div>)}
    </div>
  );
}

function HintPanel({ hint, state, onSelect }: { hint: Hint; state: GameState; onSelect: (tiles: readonly Tile[]) => void }) {
  if (!hint.explanation) {
    return (
      <section class="panel stack tight">
        <h2>Hint: draw a tile</h2>
        <p class="small">
          {hint.meldPoints !== null
            ? `You can’t make your initial meld yet: the most your own sets add up to is ${hint.meldPoints} points, and you need ${state.rules.meldPoints}.`
            : 'None of your tiles fit on the table, however it’s rearranged.'}
        </p>
      </section>
    );
  }
  const { explanation } = hint;
  const n = explanation.played.length;
  const out = n === state.racks[state.turn].length;
  return (
    <section class="panel stack tight">
      <div class="row between">
        <h2 style={{ margin: 0 }}>Hint: play {n} tile{n === 1 ? '' : 's'}{out ? ' and go out!' : ''}</h2>
        <button type="button" class="btn small" onClick={() => onSelect(explanation.played)}>Select them</button>
      </div>
      <PlanView explanation={explanation} />
      {hint.slow ? <SlowPlayView slow={hint.slow} players={state.rules.players} most={n} onSelect={onSelect} /> : null}
    </section>
  );
}

function GameOver({ state, names, scoring, running, onAgain, onSetup, onNewTotal }: {
  state: GameState; names: readonly string[]; scoring: boolean; running: RunningScore | null;
  onAgain: () => void; onSetup: () => void; onNewTotal: () => void;
}) {
  const result = state.result!;
  const youWon = result.winners.includes(HUMAN);
  const winners = result.winners.map((p) => names[p]).join(' and ');
  const title = result.reason === 'out'
    ? youWon ? 'You went out first. You win!' : `${winners} went out first and wins.`
    : youWon ? (result.winners.length > 1 ? `A tie: ${winners} win.` : 'You win with the lowest rack!') : `${winners} ${result.winners.length > 1 ? 'win' : 'wins'} with the lowest rack.`;
  return (
    <section class="panel stack tight">
      <h2>{title}</h2>
      {result.reason === 'blocked' ? (
        <p class="small muted">The pool ran out and nobody could play, so the lowest rack total wins (a joker counts 30).</p>
      ) : null}
      <table class="data-table">
        <thead>
          <tr>
            <th>Player</th><th>Tiles left</th><th>Worth</th>{scoring ? <th>Score</th> : null}
            {running ? <th>Total ({running.games} game{running.games === 1 ? '' : 's'})</th> : null}
          </tr>
        </thead>
        <tbody>
          {names.map((name, p) => (
            <tr key={p} class={result.winners.includes(p) ? 'best' : ''}>
              <td>{name}</td>
              <td>{state.racks[p].length}</td>
              <td>{result.rackTotals[p]}</td>
              {scoring ? <td>{signed(result.scores[p], 0)}</td> : null}
              {running ? <td>{signed(running.totals[p], 0)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
      <details class="more">
        <summary>Everyone’s last tiles</summary>
        <div class="stack tight" style={{ marginTop: '8px' }}>
          {names.map((name, p) => (state.racks[p].length ? (
            <div key={p}><div class="small">{name}</div><SetView set={state.racks[p]} size="xs" /></div>
          ) : null))}
        </div>
      </details>
      <div class="row">
        <button type="button" class="btn primary" onClick={onAgain}>Play again</button>
        <button type="button" class="btn" onClick={onSetup}>Change the setup</button>
        {running ? <button type="button" class="btn small" onClick={onNewTotal}>Start a new total</button> : null}
      </div>
      {running ? <p class="tiny muted" style={{ margin: 0 }}>“Play again” adds the next game to the running total.</p> : null}
    </section>
  );
}
