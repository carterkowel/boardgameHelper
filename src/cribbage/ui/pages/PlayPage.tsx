import { useEffect, useMemo, useState } from 'preact/hooks';
import { type Settings, computerPause, useSettings } from '../../../app/settings.ts';
import { UndoIcon } from '../../../app/icons.tsx';
import { BOT_LEVELS, type BotLevel } from '../../ai/bots.ts';
import { FULL_MODEL, analyzeDiscards } from '../../ai/discard.ts';
import { endgameDiscards } from '../../ai/endgame.ts';
import { type PegAnalysis, analyzePlays, isEndgame, legalCards } from '../../ai/pegSearch.ts';
import { discardViewOf, pegViewOf } from '../../ai/views.ts';
import { type Card, DECK, cardLabel } from '../../core/cards.ts';
import { type GameState, type ShowEntry, gameResult, showCards, showOrder } from '../../core/game.ts';
import { type PegEvent, describeReason } from '../../core/pegging.ts';
import { createRng, randomSeed } from '../../core/rng.ts';
import { scoreShow } from '../../core/scoring.ts';
import {
  COMPUTER, EMPTY_RECORD, HUMAN, type PlayAction, type Session, addResult, applyAction, botFor, computerAction, cutForDeal,
  humanDiscard, loadRecords, loadSession, pointsBySource, replay, saveRecords, saveSession, startState, whoseTurn,
} from '../../play/session.ts';
import { Board } from '../components/Board.tsx';
import { Check, SpeedPicker, digitsOf, percent, signed } from '../components/controls.tsx';
import { GameReviewPanel } from '../components/GameReview.tsx';
import { LevelPicker, ThemePicker } from '../components/pickers.tsx';
import { CardText, CardsText, PlayingCard } from '../components/PlayingCard.tsx';
import { ShowBreakdown } from '../components/ShowBreakdown.tsx';

interface StoredSession extends Session {
  /** The result has been added to the win/loss records. */
  readonly recorded?: boolean;
}

export function PlayPage() {
  const [session, setSessionState] = useState<StoredSession | null>(() => loadSession());
  const setSession = (s: StoredSession | null) => {
    setSessionState(s);
    saveSession(s);
  };
  // Keyed by the game, so "Play again" starts with a clean table (no leftover selection, hint or count message).
  return session
    ? <GameTable key={`${session.config.seed}-${session.config.startedAt}`} session={session} setSession={setSession} />
    : <PlaySetup onStart={setSession} />;
}

function newSession(level: BotLevel, s: Settings): StoredSession {
  const seed = randomSeed();
  const { cut, firstDealer } = cutForDeal(createRng(seed ^ 0x51ed27));
  return {
    version: 1,
    config: {
      seed, firstDealer, cut, level, muggins: s.muggins, countOwnHands: s.countOwnHands, hints: s.hints,
      theme: s.boardTheme, startedAt: Date.now(),
    },
    actions: [],
  };
}

// ---------- setup ----------

function PlaySetup({ onStart }: { onStart: (s: StoredSession) => void }) {
  const [settings, update] = useSettings();
  const records = loadRecords();
  const levelName = BOT_LEVELS.find((l) => l.level === settings.botLevel)?.name ?? '';
  const start = (
    <button type="button" class="btn primary big" onClick={() => onStart(newSession(settings.botLevel, settings))}>
      Play against {levelName}
    </button>
  );
  if (settings.bubby) {
    // Bubby mode: just the opponent and the speed. Hands are counted for you and there are no hints.
    return (
      <div class="stack">
        {start}
        <section class="panel stack tight">
          <h2>Opponent</h2>
          <LevelPicker value={settings.botLevel} onChange={(botLevel) => update({ botLevel })} />
        </section>
        <section class="panel stack tight">
          <SpeedPicker />
        </section>
        <RecordTable records={records} />
      </div>
    );
  }
  return (
    <div class="stack">
      <section class="panel stack tight">
        <h2>Opponent</h2>
        <LevelPicker value={settings.botLevel} onChange={(botLevel) => update({ botLevel })} />
      </section>
      <section class="panel stack tight">
        <h2>Options</h2>
        <Check checked={settings.hints} onChange={(hints) => update({ hints })} label="Hints" hint="A Hint button on your turns." />
        <Check checked={settings.countOwnHands} onChange={(countOwnHands) => update({ countOwnHands })} label="Count my own hands"
          hint="Say what your hand and crib are worth before you see the answer." />
        <Check checked={settings.muggins} onChange={(muggins) => update({ muggins })} label="Muggins"
          hint="When you count your own hands, any points you miss go to the computer." />
        <SpeedPicker />
      </section>
      <section class="panel stack tight">
        <h2>Board</h2>
        <ThemePicker value={settings.boardTheme} onChange={(boardTheme) => update({ boardTheme })} />
      </section>
      {start}
      <RecordTable records={records} />
    </div>
  );
}

function RecordTable({ records }: { records: ReturnType<typeof loadRecords> }) {
  const rows = BOT_LEVELS.filter((l) => records[l.level]?.played);
  if (rows.length === 0) return null;
  return (
    <section class="panel">
      <h2>Your record</h2>
      <table class="data-table">
        <thead><tr><th>Against</th><th>Won</th><th>Lost</th><th>Skunks</th><th>Win %</th></tr></thead>
        <tbody>
          {rows.map((l) => {
            const r = records[l.level] ?? EMPTY_RECORD;
            return (
              <tr key={l.level}>
                <td>{l.name}</td><td>{r.won}</td><td>{r.played - r.won}</td>
                <td>{r.skunksFor + r.doubleSkunksFor}–{r.skunksAgainst + r.doubleSkunksAgainst}</td>
                <td>{percent(r.won / r.played)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="tiny muted" style={{ marginTop: '6px' }}>Skunks: games you won by a skunk – games you lost by one.</p>
    </section>
  );
}

// ---------- the table ----------

/**
 * Index of the action to go back to for "take back": the last card you played in this deal's pegging.
 * Only during pegging: your throw can't be taken back because the starter is turned straight after it
 * (you'd know it the second time), and nothing in the show can, so a count and any muggins stand.
 */
function takeBackIndex(session: Session, applied: number, phase: GameState['phase']): number | null {
  if (phase !== 'pegging') return null;
  let state = startState(session.config);
  let found: number | null = null;
  for (let i = 0; i < applied; i++) {
    const action = session.actions[i];
    const turn = whoseTurn(state);
    if (action.t === 'next') found = null;
    else if (turn.who === 'human' && action.t === 'peg') found = i;
    state = applyAction(state, action, session.config.muggins);
  }
  return found;
}

function GameTable({ session, setSession }: { session: StoredSession; setSession: (s: StoredSession | null) => void }) {
  const [settings] = useSettings();
  const { config } = session;
  const { state, applied } = useMemo(() => replay(session), [session]);
  const bot = useMemo(() => botFor(config.level), [config.level]);
  const turn = whoseTurn(state);
  const [selected, setSelected] = useState<readonly Card[]>([]);
  const [hintOpen, setHintOpen] = useState(false);
  const [claim, setClaim] = useState('');
  /** What you said your hand or crib is worth, while the answer is shown and before it's pegged. */
  const [said, setSaid] = useState<number | null>(null);
  const names = [settings.playerName.trim() || 'You', 'Computer'];
  const levelName = BOT_LEVELS.find((l) => l.level === config.level)?.name ?? '';
  // Bubby mode keeps the table simple: hands are counted for you, and there are no hints.
  const simple = settings.bubby;
  const hints = config.hints && !simple;
  const countOwn = config.countOwnHands && !simple;

  const push = (action: PlayAction) => {
    setHintOpen(false);
    setSession({ ...session, actions: [...session.actions.slice(0, applied), action] });
  };

  // The computer moves after a pause (Settings: computer speed), so you can follow what happens.
  useEffect(() => {
    if (turn.who !== 'computer') return;
    const timer = window.setTimeout(() => {
      const rng = createRng((config.seed ^ Math.imul(applied + 1, 0x2545f491)) >>> 0);
      push(computerAction(state, bot, rng));
    }, computerPause(settings.gameSpeed, turn.kind === 'discard' ? 'throw' : 'play'));
    return () => window.clearTimeout(timer);
  }, [session]);

  // Record the result once.
  useEffect(() => {
    if (state.phase !== 'gameOver' || session.recorded) return;
    const records = loadRecords();
    saveRecords({ ...records, [config.level]: addResult(records[config.level] ?? EMPTY_RECORD, state) });
    setSession({ ...session, recorded: true });
  }, [state.phase]);

  // New deal: clear the discard selection.
  useEffect(() => {
    setSelected([]);
  }, [state.dealNumber]);

  const quit = () => {
    if (state.phase === 'gameOver' || window.confirm('Quit this game? It won’t count in your record.')) setSession(null);
  };
  const backTo = takeBackIndex(session, applied, state.phase);
  const takeBack = () => {
    if (backTo === null) return;
    setHintOpen(false);
    setSelected([]);
    setSession({ ...session, actions: session.actions.slice(0, backTo) });
  };

  return (
    <div class="stack">
      <Board theme={config.theme} scores={[state.scores[HUMAN], state.scores[COMPUTER]]}
        backPegs={[state.backPegs[HUMAN], state.backPegs[COMPUTER]]} names={[names[0], `${names[1]} (${levelName})`]} dealer={state.dealer} />

      {state.phase === 'gameOver' ? (
        <GameOver state={state} session={session} names={names} simple={simple}
          onAgain={() => setSession(newSession(config.level, { ...settings, boardTheme: config.theme }))}
          onSetup={() => setSession(null)} />
      ) : (
        <div class="table">
          <TableTop state={state} names={names} />
          <TableMiddle state={state} />
          <Feed state={state} names={names} />
          {state.phase === 'discard' ? (
            <DiscardArea state={state} selected={selected} setSelected={setSelected} canThrow={turn.who === 'human'}
              hintOpen={hintOpen} hints={hints} toggleHint={() => setHintOpen(!hintOpen)}
              cut={state.dealNumber === 1 ? config.cut : null}
              onThrow={() => { push(humanDiscard(selected)); setSelected([]); }} />
          ) : null}
          {state.phase === 'pegging' ? (
            <PeggingArea state={state} myTurn={turn.who === 'human'} hints={hints} hintOpen={hintOpen}
              toggleHint={() => setHintOpen(!hintOpen)} onPlay={(c) => push({ t: 'peg', id: c.id })} />
          ) : null}
          {state.phase === 'show' ? (
            <ShowArea state={state} countOwn={countOwn} muggins={config.muggins} claim={claim} setClaim={setClaim} said={said}
              onSay={(n) => { setSaid(n); setClaim(''); }}
              onCount={() => {
                setSaid(null);
                setClaim('');
                push(said === null ? { t: 'count' } : { t: 'count', claimed: said });
              }} />
          ) : null}
          {state.phase === 'dealOver' ? (
            <DealSummary state={state} names={names} simple={simple} onNext={() => push({ t: 'next' })} />
          ) : null}
        </div>
      )}

      <div class="row between">
        <button type="button" class="btn small" onClick={takeBack} disabled={backTo === null}
          title="Take back the last card you played. Throws and counts can’t be taken back.">
          <UndoIcon /> Take back
        </button>
        <button type="button" class="btn small" onClick={quit}>{state.phase === 'gameOver' ? 'Done' : 'Quit game'}</button>
      </div>
      {simple ? null : (
        <p class="tiny muted center">
          {levelName} computer · {config.muggins && countOwn ? 'muggins on · ' : ''}{countOwn ? 'you count your own hands' : 'hands are counted for you'}
        </p>
      )}
    </div>
  );
}

// ---------- table pieces ----------

function TableTop({ state, names }: { state: GameState; names: readonly string[] }) {
  const revealed = state.phase === 'show' || state.phase === 'dealOver';
  const peg = state.phase === 'pegging' ? state.peg : null;
  const played = peg ? peg.played.filter((p) => p.player === COMPUTER).map((p) => p.card) : [];
  const hidden = peg ? peg.hands[COMPUTER].length : state.hands[COMPUTER]?.length ?? 0;
  return (
    <div class="table-top">
      <span class="player-tag">
        {names[1]}{state.dealer === COMPUTER ? <span class="dealer-chip" title="Dealer">D</span> : null}
      </span>
      <Speech state={state} />
      {revealed ? (
        <div class="opp-hand spread" aria-label="The computer’s hand">
          {state.hands[COMPUTER].map((c) => <PlayingCard key={c.id} card={c} size="xs" />)}
        </div>
      ) : (
        <div class="opp-hand" aria-label={`The computer holds ${hidden} card${hidden === 1 ? '' : 's'}`}>
          {played.map((c) => <PlayingCard key={c.id} card={c} size="xs" dim />)}
          {Array.from({ length: hidden }, (_, i) => <PlayingCard key={`b${i}`} faceDown size="xs" />)}
        </div>
      )}
    </div>
  );
}

const SAYINGS: Record<string, string> = {
  fifteen: 'Fifteen two!',
  thirtyOne: 'Thirty-one for two!',
  go: 'One for the go',
  lastCard: 'One for last',
};

/** A speech bubble when the computer scores or says Go. */
function Speech({ state }: { state: GameState }) {
  if (state.phase !== 'pegging' || !state.peg) return null;
  const events = state.peg.events;
  let text: string | null = null;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'reset') continue;
    if (e.type === 'goPoint') {
      if (e.player === COMPUTER) text = SAYINGS[e.reason.kind];
      continue;
    }
    if (e.type === 'go') {
      if (e.player === COMPUTER && text === null) text = 'Go';
      break;
    }
    if (e.player === COMPUTER && e.points > 0) {
      const main = e.reasons[0];
      const pair = e.reasons.find((r) => r.kind === 'pair');
      const run = e.reasons.find((r) => r.kind === 'run');
      const said = main.kind === 'fifteen' || main.kind === 'thirtyOne' ? SAYINGS[main.kind] : pair ? describeReason(pair) : run ? describeReason(run) : '';
      text = `${said}${e.reasons.length > 1 ? ` (${e.points} in all)` : ''}`;
    }
    break;
  }
  if (!text) return null;
  return <span class="speech" key={`${events.length}`} role="status">{text}</span>;
}

function TableMiddle({ state }: { state: GameState }) {
  const cribOwner = state.dealer === HUMAN ? 'Your crib' : 'Their crib';
  const peg = state.phase === 'pegging' ? state.peg : null;
  const sequence = peg?.sequence ?? [];
  return (
    <div class="table-mid">
      <div class="deck-spot">
        {state.starter ? <PlayingCard card={state.starter} size="sm" /> : <PlayingCard faceDown size="sm" />}
        <span>{state.starter ? 'Starter' : 'Deck'}</span>
      </div>
      <div class="pile">
        {peg && sequence.length === 0 ? <span class="small muted">{peg.toPlay === HUMAN ? 'Your lead' : 'Their lead'}</span> : null}
        {state.phase === 'discard' ? <span class="small muted center">Deal {state.dealNumber}</span> : null}
        {state.phase === 'show' || state.phase === 'dealOver' ? <span class="small muted center">The show</span> : null}
        {sequence.map((c) => {
          const mine = peg?.played.find((p) => p.card === c)?.player === HUMAN;
          return <PlayingCard key={c.id} card={c} size="sm" class={mine ? 'mine' : 'theirs'} />;
        })}
      </div>
      <div class="deck-spot">
        {peg ? (
          <div class="count-badge" aria-label={`Count ${peg.count}`}>{peg.count}<small>count</small></div>
        ) : (
          <>
            {state.crib.length > 0 && state.phase === 'discard' ? <PlayingCard faceDown size="sm" /> : <span class="empty" />}
            <span>{cribOwner}</span>
          </>
        )}
      </div>
    </div>
  );
}

function pegEventText(e: PegEvent, names: readonly string[]): string | null {
  switch (e.type) {
    case 'play': {
      const pts = e.reasons.map(describeReason).join(', ');
      return `${names[e.player]}: ${cardLabel(e.card)} (${e.count})${pts ? ` · ${pts}` : ''}`;
    }
    case 'go':
      return e.player === HUMAN ? 'You can’t play: Go' : `${names[e.player]} says Go`;
    case 'goPoint':
      return `${names[e.player]}: ${describeReason(e.reason)}`;
    case 'reset':
      return '— new count —';
  }
}

function Feed({ state, names }: { state: GameState; names: readonly string[] }) {
  let lines: string[] = [];
  if (state.phase === 'discard') {
    const whose = state.dealer === HUMAN ? 'your' : 'the computer’s';
    lines = [`${state.dealer === HUMAN ? 'You deal' : 'The computer deals'}. Throw two cards into ${whose} crib.`];
    if (state.discarded[COMPUTER]) lines.push('The computer has thrown its two cards.');
  } else if (state.peg && (state.phase === 'pegging' || (state.phase === 'show' && state.showIndex === 0))) {
    const intro: string[] = [];
    if (state.starter) {
      const heels = state.log.find((l) => l.dealNumber === state.dealNumber && l.source === 'heels');
      intro.push(`Starter: ${cardLabel(state.starter)}${heels ? ` · ${names[heels.player]} pegs 2 for his heels` : ''}`);
    }
    const events = state.peg.events.map((e) => pegEventText(e, names)).filter((t): t is string => t !== null);
    if (state.phase === 'show') {
      const [mine, theirs] = [state.peg.points[HUMAN], state.peg.points[COMPUTER]];
      lines = [...events.slice(-2), `Pegging over: you pegged ${mine}, the computer ${theirs}.`];
    } else {
      lines = [...intro, ...events].slice(-4);
    }
  }
  if (lines.length === 0) return null;
  return (
    <div class="feed" aria-live="polite">
      {lines.map((t, i) => <div key={`${i}-${t}`} class={`feed-line${/ for \d/.test(t) ? ' score' : ''}`}>{t}</div>)}
    </div>
  );
}

// ---------- discarding ----------

interface DiscardAreaProps {
  readonly state: GameState;
  readonly selected: readonly Card[];
  readonly setSelected: (cards: readonly Card[]) => void;
  readonly canThrow: boolean;
  readonly hints: boolean;
  readonly hintOpen: boolean;
  readonly toggleHint: () => void;
  /** The cut for first deal, shown on the first deal. */
  readonly cut: readonly [number, number] | null;
  readonly onThrow: () => void;
}

function DiscardArea({ state, selected, setSelected, canThrow, hints, hintOpen, toggleHint, cut, onThrow }: DiscardAreaProps) {
  const hand = [...state.hands[HUMAN]].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const toggle = (c: Card) => {
    if (selected.includes(c)) setSelected(selected.filter((x) => x !== c));
    else if (selected.length < 2) setSelected([...selected, c]);
    else setSelected([selected[1], c]);
  };
  const hint = useMemo(() => {
    if (!hintOpen) return null;
    const view = discardViewOf(state, HUMAN);
    const options = analyzeDiscards(view.hand, view.isDealer, FULL_MODEL);
    if (isEndgame(view.myScore, view.oppScore, view.target)) {
      const seed = view.hand.reduce((s, c) => (s * 53 + c.id) >>> 0, 7);
      const ranked = endgameDiscards(view, options.slice(0, 8), createRng(seed), 800);
      return { win: true, rows: ranked.slice(0, 3).map((r) => ({ option: r.option, value: r.winChance })) };
    }
    return { win: false, rows: options.slice(0, 3).map((o) => ({ option: o, value: o.net })) };
  }, [hintOpen, state]);
  const hinted = hint?.rows[0]?.option.discard ?? [];
  const whose = state.dealer === HUMAN ? 'your' : 'their';
  return (
    <div class="action-bar">
      {cut ? <CutNotice cut={cut} dealer={state.dealer} /> : null}
      <div class="hand-area six">
        {hand.map((c) => (
          <PlayingCard key={c.id} card={c} selected={selected.includes(c)} highlight={hinted.includes(c)} onClick={() => toggle(c)} />
        ))}
      </div>
      {hint ? (
        <div class="hint-box small stack tight">
          {hint.rows.map((r, i) => (
            <span key={i}>
              {i === 0 ? 'Best: ' : 'Or: '}throw <CardsText cards={r.option.discard} />
              {' '}({hint.win ? `${percent(r.value)} to win` : `worth ${signed(r.value, 1)}`})
            </span>
          ))}
          <span class="tiny muted">
            {hint.win ? 'Near the end, this aims to win the game rather than score the most.' : 'Worth = expected hand ± crib + pegging edge, in points.'}
          </span>
        </div>
      ) : null}
      <div class="row nowrap">
        {hints ? <button type="button" class="btn" onClick={toggleHint}>{hintOpen ? 'Hide hint' : 'Hint'}</button> : null}
        <button type="button" class="btn primary grow" disabled={!canThrow || selected.length !== 2} onClick={onThrow}>
          {selected.length === 2 ? `Throw into ${whose} crib` : `Pick 2 cards for ${whose} crib`}
        </button>
      </div>
    </div>
  );
}

function CutNotice({ cut, dealer }: { cut: readonly [number, number]; dealer: number }) {
  const [mine, theirs] = cut.map((id) => DECK[id]);
  return (
    <p class="notice small" style={{ margin: 0 }}>
      Cut for deal: you cut <CardText card={mine} />, the computer cut <CardText card={theirs} />. Low card deals, so{' '}
      {dealer === HUMAN ? 'you deal first and get the first crib.' : 'the computer deals first. You get to play first.'}
    </p>
  );
}

// ---------- pegging ----------

interface PeggingAreaProps {
  readonly state: GameState;
  readonly myTurn: boolean;
  readonly hints: boolean;
  readonly hintOpen: boolean;
  readonly toggleHint: () => void;
  readonly onPlay: (card: Card) => void;
}

function PeggingArea({ state, myTurn, hints, hintOpen, toggleHint, onPlay }: PeggingAreaProps) {
  const peg = state.peg;
  const hand = peg ? [...peg.hands[HUMAN]].sort((a, b) => a.rank - b.rank || a.id - b.id) : [];
  const count = peg?.count ?? 0;
  const hint: PegAnalysis | null = useMemo(() => {
    if (!hintOpen || !myTurn || !peg) return null;
    const view = pegViewOf(state, HUMAN);
    if (legalCards(view).length === 0) return null;
    const rng = createRng(peg.events.length * 7919 + state.dealNumber);
    return analyzePlays(view, { rng, method: 'full', samples: 150, endgame: isEndgame(view.myScore, view.oppScore, view.target) });
  }, [hintOpen, myTurn, state]);
  const best = hint?.choices[0];
  return (
    <div class="action-bar">
      <div class="hand-area">
        {hand.length === 0 ? <span class="muted small">You’ve played all your cards.</span> : hand.map((c) => {
          const legal = count + c.value <= 31;
          return (
            <PlayingCard key={c.id} card={c} disabled={!myTurn || !legal} highlight={best !== undefined && c.rank === best.card.rank}
              onClick={() => onPlay(c)} />
          );
        })}
      </div>
      {hint && best ? (
        <div class="hint-box small stack tight">
          <span>
            Play <strong><CardText card={best.card} /></strong>
            {hint.mode === 'win' ? ` (${percent(best.value)} to win)` : ` (${signed(best.value, 2)} pegging points from here)`}.
          </span>
          {hint.choices.length > 1 ? (
            <span class="tiny muted">
              Others: {hint.choices.slice(1).map((c) => `${cardLabel(c.card)} ${hint.mode === 'win' ? percent(c.value) : signed(c.value, 2)}`).join(' · ')}
            </span>
          ) : <span class="tiny muted">It’s your only card that fits.</span>}
        </div>
      ) : null}
      <div class="row nowrap">
        {hints && myTurn ? <button type="button" class="btn" onClick={toggleHint}>{hintOpen ? 'Hide hint' : 'Hint'}</button> : null}
        <span class={`grow small center turn-prompt${myTurn ? ' mine' : ''}`}>{myTurn ? 'Your turn: tap a card' : 'The computer is thinking…'}</span>
      </div>
    </div>
  );
}

// ---------- the show ----------

interface ShowAreaProps {
  readonly state: GameState;
  readonly countOwn: boolean;
  readonly muggins: boolean;
  /** The number being typed in. */
  readonly claim: string;
  readonly setClaim: (v: string) => void;
  /** What you said it's worth, once you've said it: the answer is shown until you peg it. */
  readonly said: number | null;
  readonly onSay: (claimed: number) => void;
  /** Peg it and move on. */
  readonly onCount: () => void;
}

function entryTitle(entry: ShowEntry): string {
  if (entry.kind === 'crib') return entry.player === HUMAN ? 'Your crib' : 'The computer’s crib';
  return entry.player === HUMAN ? 'Your hand' : 'The computer’s hand';
}

function ShowArea({ state, countOwn, muggins, claim, setClaim, said, onSay, onCount }: ShowAreaProps) {
  const entry = showOrder(state)[state.showIndex];
  const cards = [...showCards(state, entry)].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const starter = state.starter;
  if (!starter) return null;
  const score = scoreShow(cards, starter, { isCrib: entry.kind === 'crib' });
  // You count your own hand and crib: first say what it's worth, then see how it counts.
  const asking = countOwn && entry.player === HUMAN && said === null;
  const pegged = said === null ? score.total : pegsFor(said, score.total, muggins);
  return (
    <div class="action-bar">
      <div class="row between">
        <strong>{entryTitle(entry)}</strong>
        <span class="small muted">{state.showIndex === 0 ? 'The non-dealer counts first' : entry.kind === 'crib' ? 'The crib counts last' : ''}</span>
      </div>
      <div class="hand-area show" style={{ minHeight: 'auto' }}>
        {cards.map((c) => <PlayingCard key={c.id} card={c} />)}
        <span class="starter-gap" aria-hidden="true" />
        <PlayingCard card={starter} label={`Starter: ${cardLabel(starter)}`} />
      </div>
      {asking ? (
        <form class="row nowrap" onSubmit={(e) => { e.preventDefault(); if (claim !== '') onSay(Number(claim)); }}>
          <label class="grow small" for="claim">What’s it worth?</label>
          <input id="claim" class="input num-input" type="text" inputMode="numeric" pattern="[0-9]*" value={claim} autoComplete="off"
            onInput={(e) => setClaim(digitsOf(e.currentTarget, 2))} />
          <button type="submit" class="btn primary" disabled={claim === ''}>Peg it</button>
        </form>
      ) : (
        <>
          {said === null ? (
            <div class="total-line"><span class="total-big">{score.total}</span><span>{score.total === 1 ? 'point' : 'points'}</span></div>
          ) : (
            <CountVerdict said={said} actual={score.total} muggins={muggins} kind={entry.kind} />
          )}
          <ShowBreakdown score={score} />
          <button type="button" class="btn primary" onClick={onCount}>{pegged > 0 ? `Peg ${pegged}` : 'Next'}</button>
        </>
      )}
    </div>
  );
}

/** What you peg for a hand you counted yourself: never more than it's worth, and with muggins, no more than you said. */
function pegsFor(said: number, actual: number, muggins: boolean): number {
  return said >= actual || !muggins ? actual : said;
}

function CountVerdict({ said, actual, muggins, kind }: { said: number; actual: number; muggins: boolean; kind: 'hand' | 'crib' }) {
  const what = kind === 'crib' ? 'crib' : 'hand';
  if (said === actual) {
    return <p class="notice good" style={{ margin: 0 }}>Your {what} is worth <strong>{actual}</strong>. You counted it right!</p>;
  }
  if (said > actual) {
    return <p class="notice warn" style={{ margin: 0 }}>Your {what} is worth <strong>{actual}</strong>, not {said}, so you peg {actual}.</p>;
  }
  const missed = actual - said;
  return (
    <p class="notice warn" style={{ margin: 0 }}>
      Your {what} is worth <strong>{actual}</strong>; you counted {said}.{' '}
      {muggins ? `Muggins! The computer pegs the ${missed} you missed.` : `You still peg all ${actual}.`}
    </p>
  );
}

function DealSummary({ state, names, simple, onNext }: { state: GameState; names: readonly string[]; simple: boolean; onNext: () => void }) {
  const rows = [HUMAN, COMPUTER].map((p) => ({ p, pts: pointsBySource(state, p, state.dealNumber) }));
  if (simple) {
    return (
      <div class="action-bar">
        <strong>Deal {state.dealNumber} done</strong>
        <p class="deal-simple">
          {names[HUMAN] === 'You' ? 'You' : names[HUMAN]} scored <strong>{rows[0].pts.total}</strong>.{' '}
          The computer scored <strong>{rows[1].pts.total}</strong>.
        </p>
        <button type="button" class="btn primary big" onClick={onNext}>Next deal</button>
      </div>
    );
  }
  return (
    <div class="action-bar">
      <strong>Deal {state.dealNumber} done</strong>
      <table class="data-table">
        <thead><tr><th>This deal</th><th>Peg</th><th>Hand</th><th>Crib</th><th>Total</th></tr></thead>
        <tbody>
          {rows.map(({ p, pts }) => (
            <tr key={p}>
              <td>{names[p]}</td><td>{pts.peg + pts.heels}</td><td>{pts.hand}</td><td>{pts.crib}</td>
              <td><strong>{pts.total}</strong>{pts.muggins ? ` (${pts.muggins} muggins)` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" class="btn primary" onClick={onNext}>Next deal</button>
    </div>
  );
}

// ---------- game over ----------

function GameOver({ state, session, names, simple, onAgain, onSetup }: {
  state: GameState; session: Session; names: readonly string[]; simple: boolean; onAgain: () => void; onSetup: () => void;
}) {
  const result = gameResult(state);
  if (!result) return null;
  const won = result.winner === HUMAN;
  const kindText = result.kind === 'doubleSkunk' ? ' with a double skunk' : result.kind === 'skunk' ? ' with a skunk' : '';
  const totals = [HUMAN, COMPUTER].map((p) => pointsBySource(state, p));
  const title = <h1 style={{ fontSize: '1.8rem' }}>{won ? `You win${kindText}!` : `The computer wins${kindText}.`}</h1>;
  if (simple) {
    return (
      <section class="panel stack">
        {won ? <Confetti /> : null}
        {title}
        <p class="final-simple">
          {names[HUMAN]} <strong>{state.scores[HUMAN]}</strong> · {names[COMPUTER]} <strong>{state.scores[COMPUTER]}</strong>
        </p>
        <button type="button" class="btn primary big" onClick={onAgain}>Play again</button>
      </section>
    );
  }
  return (
    <div class="stack">
      <section class="panel stack">
        {won ? <Confetti /> : null}
        {title}
        <p>
          Final score: {names[HUMAN]} {state.scores[HUMAN]}, {names[COMPUTER]} {state.scores[COMPUTER]}, after {state.dealNumber} deals.
          {result.kind !== 'win'
            ? ` ${won ? 'The computer' : 'You'} finished below ${result.kind === 'doubleSkunk' ? 61 : 91}, so it counts as ${result.kind === 'doubleSkunk' ? 'four' : 'two'} games.`
            : ''}
        </p>
        <table class="data-table">
          <thead><tr><th>Points from</th><th>Pegging</th><th>Hands</th><th>Cribs</th><th>Total</th></tr></thead>
          <tbody>
            {[HUMAN, COMPUTER].map((p) => (
              <tr key={p}>
                <td>{names[p]}</td><td>{totals[p].peg + totals[p].heels}</td><td>{totals[p].hand}</td><td>{totals[p].crib}</td>
                <td>{state.scores[p]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {totals[HUMAN].muggins + totals[COMPUTER].muggins > 0 ? (
          <p class="small">Muggins: {names[HUMAN]} {totals[HUMAN].muggins}, {names[COMPUTER]} {totals[COMPUTER].muggins}.</p>
        ) : null}
        <p class="tiny muted">The game stops the moment someone reaches 121, so the winner’s points can add up to a little more than their score.</p>
        <div class="row">
          <button type="button" class="btn primary grow" onClick={onAgain}>Play again</button>
          <button type="button" class="btn grow" onClick={onSetup}>New opponent</button>
        </div>
      </section>
      <GameReviewPanel session={session} />
    </div>
  );
}

function Confetti() {
  const pieces = useMemo(() => {
    const rng = createRng(Date.now() >>> 0);
    const colors = ['#f3c242', '#e0412f', '#3a7be0', '#2f8a62', '#ff5ecf', '#ffffff'];
    return Array.from({ length: 70 }, (_, i) => ({
      left: rng() * 100, delay: rng() * 0.8, duration: 2.2 + rng() * 1.8, color: colors[i % colors.length],
      dx: (rng() - 0.5) * 160, rot: 360 + rng() * 720,
    }));
  }, []);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div class="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i key={i} style={{
          left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`,
          '--dx': `${p.dx}px`, '--rot': `${p.rot}deg`,
        }} />
      ))}
    </div>
  );
}
