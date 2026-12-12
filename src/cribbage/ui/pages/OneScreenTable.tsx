// Bubby mode, one screen: the whole game on one screen with no scrolling, no tabs and few words.
// The scores at the top, the table in the middle (shrunk to fit if need be), and your cards and the one button at the bottom.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { FitBox, useOneScreenGame } from '../../../app/OneScreen.tsx';
import { type Card, cardLabel } from '../../core/cards.ts';
import { type GameState, type ScoreLine, gameResult, showCards, showOrder } from '../../core/game.ts';
import { scoreShow } from '../../core/scoring.ts';
import { COMPUTER, HUMAN, pointsBySource } from '../../play/session.ts';
import { Board } from '../components/Board.tsx';
import { type BoardThemeId, boardTheme } from '../components/boardThemes.ts';
import { Confetti } from '../components/Confetti.tsx';
import { NumberPad } from '../components/NumberPad.tsx';
import { PlayingCard } from '../components/PlayingCard.tsx';
import { ShowBreakdown, countAloud } from '../components/ShowBreakdown.tsx';
import { entryTitle, pegsFor, tableNews } from '../components/tableText.ts';

export interface OneScreenTableProps {
  readonly state: GameState;
  /** The board, shown after the pegging, after the counts and at the end. */
  readonly theme: BoardThemeId;
  readonly names: readonly string[];
  /** Your move: your throw, or your card in the pegging. */
  readonly myTurn: boolean;
  readonly muggins: boolean;
  readonly selected: readonly Card[];
  readonly setSelected: (cards: readonly Card[]) => void;
  /** The number being typed in for your hand or crib. */
  readonly claim: string;
  readonly setClaim: (v: string) => void;
  /** What you said your hand or crib is worth, while the answer shows. */
  readonly said: number | null;
  readonly onSay: (n: number) => void;
  readonly onCount: () => void;
  readonly onThrow: () => void;
  readonly onPlay: (card: Card) => void;
  readonly onNext: () => void;
  readonly canTakeBack: boolean;
  readonly onTakeBack: () => void;
  readonly onQuit: () => void;
  readonly onAgain: () => void;
}

type Parts = [main: ComponentChildren, bottom: ComponentChildren];

const byRank = (a: Card, b: Card) => a.rank - b.rank || a.id - b.id;

/** What the board shows at one moment: where the pegs are, and what just moved them. */
interface Frame {
  readonly scores: readonly number[];
  readonly backPegs: readonly number[];
  readonly caption: string;
}

/** The board moving its pegs, one step after another: after the pegging, after the counts, at the end. */
interface Story {
  readonly key: string;
  readonly kind: 'pegging' | 'counts' | 'end';
  readonly frames: readonly Frame[];
}

/** Before the first step, then between steps; the pegs take up to 1.5 s to travel. */
const FIRST_STEP_MS = 700;
const STEP_MS = 1500;
/** How long the board stays after the pegging, once the pegs have stopped, before the counting starts. */
const PEGGING_HOLD_MS = 1500;

export function OneScreenTable(props: OneScreenTableProps) {
  useOneScreenGame();
  const { state, names, onQuit, theme } = props;
  const over = state.phase === 'gameOver';
  // The deal whose pegging the board has shown. Opening the page in the middle of the counting doesn't show it again.
  const [pegShown, setPegShown] = useState(state.phase === 'show' ? state.dealNumber : 0);
  const story = storyOf(state, pegShown);
  const [step, setStep] = useState({ key: '', at: 0 });
  const at = story && step.key === story.key ? step.at : 0;
  const last = story ? story.frames.length - 1 : 0;
  useEffect(() => {
    if (!story) return undefined;
    if (at < last) {
      const timer = window.setTimeout(() => setStep({ key: story.key, at: at + 1 }), at === 0 ? FIRST_STEP_MS : STEP_MS);
      return () => window.clearTimeout(timer);
    }
    if (story.kind !== 'pegging') return undefined;
    const timer = window.setTimeout(() => setPegShown(state.dealNumber), PEGGING_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [story?.key, at, last]);

  const frame = story?.frames[at] ?? null;
  // The scores at the top are always the real ones; the board replays the moves to catch up with them.
  const scores = state.scores;
  const pegColors = boardTheme(theme).colors.pegs;
  // Every move so far, newest last.
  const moves = story ? <Moves lines={story.frames.slice(1, at + 1).map((f) => f.caption)} /> : null;
  const board = frame ? (
    <div class="os-board">
      <Board theme={theme} scores={frame.scores} backPegs={frame.backPegs} names={[names[HUMAN], 'Computer']} legend={false} />
    </div>
  ) : null;
  const done = at >= last;
  const [main, bottom] = story?.kind === 'pegging' && frame
    ? peggingOverParts(board, moves, () => setPegShown(state.dealNumber))
    : phaseParts(props, board, moves, done);
  return (
    <div class="os-game table" data-phase={state.phase}>
      <header class="os-top">
        <button type="button" class="btn os-quit" onClick={onQuit}>{over ? 'Done' : 'Quit'}</button>
        <div class="os-scores">
          {[HUMAN, COMPUTER].map((p) => (
            <div key={p} class={`os-score${p === HUMAN ? ' me' : ''}`}>
              <span class="os-name">
                <span class="os-name-text">{p === HUMAN ? names[HUMAN] : 'Computer'}</span>
                {state.dealer === p && !over ? <span class="dealer-chip" title="Dealer">D</span> : null}
              </span>
              <span class="os-num-row">
                <strong>{scores[p]}</strong>
                <span class="os-bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, (scores[p] / 121) * 100)}%`, background: pegColors[p] }} />
                </span>
              </span>
            </div>
          ))}
        </div>
      </header>
      <FitBox class={`os-main${story ? ' center' : ''}`}>{main}</FitBox>
      <div class="os-bottom">{bottom}</div>
    </div>
  );
}

const TARGET = 121;

/** Where the pegs stand after the first `upto` lines of the score log. */
function pegsAfter(log: readonly ScoreLine[], upto: number): { scores: number[]; backPegs: number[] } {
  const scores = [0, 0];
  const backPegs = [0, 0];
  for (let i = 0; i < upto; i++) {
    const line = log[i];
    backPegs[line.side] = scores[line.side];
    scores[line.side] = Math.min(TARGET, scores[line.side] + line.points);
  }
  return { scores, backPegs };
}

const isPegging = (line: ScoreLine) => line.source === 'peg' || line.source === 'heels';

/** A deal's pegging, one step for each player: their pegs move by everything they pegged. */
function peggingFrames(log: readonly ScoreLine[], deal: number): Frame[] {
  const start = log.findIndex((l) => l.dealNumber === deal && isPegging(l));
  if (start < 0) return [];
  let end = start;
  while (end < log.length && log[end].dealNumber === deal && isPegging(log[end])) end++;
  const first = pegsAfter(log, start);
  const frames: Frame[] = [{ ...first, caption: '' }];
  let { scores, backPegs } = first;
  const sides = [...new Set(log.slice(start, end).map((l) => l.side))];
  for (const side of sides) {
    const points = log.slice(start, end).filter((l) => l.side === side).reduce((sum, l) => sum + l.points, 0);
    backPegs = backPegs.map((b, i) => (i === side ? scores[side] : b));
    scores = scores.map((v, i) => (i === side ? Math.min(TARGET, v + points) : v));
    frames.push({ scores, backPegs, caption: `${side === HUMAN ? 'You' : 'The computer'} pegged ${points}` });
  }
  return frames;
}

function countCaption(line: ScoreLine): string {
  const yours = line.side === HUMAN;
  switch (line.source) {
    case 'hand':
      return `${yours ? 'Your' : 'The computer’s'} hand: ${line.points}`;
    case 'crib':
      return `${yours ? 'Your' : 'The computer’s'} crib: ${line.points}`;
    case 'muggins':
      return `Muggins: ${yours ? 'you peg' : 'the computer pegs'} ${line.points}`;
    default:
      return `${yours ? 'You' : 'The computer'} pegged ${line.points}`;
  }
}

/** A deal's counts, one step for each hand or crib that scored. */
function countFrames(log: readonly ScoreLine[], deal: number): Frame[] {
  const start = log.findIndex((l) => l.dealNumber === deal && !isPegging(l));
  if (start < 0) return [];
  let end = start;
  while (end < log.length && log[end].dealNumber === deal) end++;
  const frames: Frame[] = [{ ...pegsAfter(log, start), caption: '' }];
  for (let i = start; i < end; i++) frames.push({ ...pegsAfter(log, i + 1), caption: countCaption(log[i]) });
  return frames;
}

function storyOf(state: GameState, pegShown: number): Story | null {
  const deal = state.dealNumber;
  const still = (): Frame[] => [{ ...pegsAfter(state.log, state.log.length), caption: '' }];
  switch (state.phase) {
    case 'show': {
      if (pegShown === deal || state.showIndex !== 0) return null;
      const frames = peggingFrames(state.log, deal);
      return frames.length > 1 ? { key: `peg-${deal}`, kind: 'pegging', frames } : null;
    }
    case 'dealOver': {
      const frames = countFrames(state.log, deal);
      return { key: `counts-${deal}`, kind: 'counts', frames: frames.length ? frames : still() };
    }
    case 'gameOver': {
      // The last moves of the game: the counts if it ended in them, or else the pegging.
      const counts = countFrames(state.log, deal);
      const frames = counts.length ? counts : peggingFrames(state.log, deal);
      return { key: `end-${deal}`, kind: 'end', frames: frames.length ? frames : still() };
    }
    default:
      return null;
  }
}

/** What moved the pegs, one line per move, the newest highlighted. */
function Moves({ lines }: { lines: readonly string[] }) {
  return (
    <div class="os-moves" aria-live="polite">
      {lines.map((line, i) => <div key={`${i}-${line}`} class={i === lines.length - 1 ? 'new' : ''}>{line}</div>)}
    </div>
  );
}

/** After the pegging: the board for a few seconds, then the counting starts by itself. */
function peggingOverParts(board: ComponentChildren, moves: ComponentChildren, onSkip: () => void): Parts {
  const main = (
    <div class="os-stack os-center">
      <p class="os-say">The pegging is over</p>
      {board}
      {moves}
    </div>
  );
  return [main, <button type="button" class="btn primary big os-go" onClick={onSkip}>Count the hands</button>];
}

function phaseParts(props: OneScreenTableProps, board: ComponentChildren, moves: ComponentChildren, done: boolean): Parts {
  const { state } = props;
  switch (state.phase) {
    case 'discard':
      return discardParts(props);
    case 'pegging':
      return peggingParts(props);
    case 'show':
      return showParts(props);
    case 'dealOver':
      return dealOverParts(props, board, moves, done);
    case 'gameOver':
      return gameOverParts(props, board, moves);
  }
}

function discardParts({ state, myTurn, selected, setSelected, onThrow }: OneScreenTableProps): Parts {
  const hand = [...state.hands[HUMAN]].sort(byRank);
  const mine = state.dealer === HUMAN;
  const toggle = (c: Card) => {
    if (selected.includes(c)) setSelected(selected.filter((x) => x !== c));
    else if (selected.length < 2) setSelected([...selected, c]);
    else setSelected([selected[1], c]);
  };
  const main = (
    <div class="os-stack">
      <p class="os-say">{mine ? 'Your deal.' : 'The computer’s deal.'} Pick 2 cards for {mine ? 'your' : 'its'} crib.</p>
      <div class="os-cards six">
        {hand.map((c) => <PlayingCard key={c.id} card={c} selected={selected.includes(c)} onClick={() => toggle(c)} />)}
      </div>
    </div>
  );
  const bottom = (
    <button type="button" class="btn primary big os-go" disabled={!myTurn || selected.length !== 2} onClick={onThrow}>
      {!myTurn ? 'The computer is throwing…' : selected.length === 2 ? 'Throw them' : selected.length === 1 ? 'Pick 1 more card' : 'Pick 2 cards'}
    </button>
  );
  return [main, bottom];
}

function peggingParts({ state, names, myTurn, onPlay, canTakeBack, onTakeBack }: OneScreenTableProps): Parts {
  const peg = state.peg!;
  const hidden = peg.hands[COMPUTER].length;
  const hand = [...peg.hands[HUMAN]].sort(byRank);
  const news = tableNews(state, names).filter((t) => !t.startsWith('—')).slice(-2);
  const main = (
    <div class="os-stack">
      <div class="os-opp" aria-label={`The computer holds ${hidden} card${hidden === 1 ? '' : 's'}`}>
        <span>Computer</span>
        <span class="opp-hand">{Array.from({ length: hidden }, (_, i) => <PlayingCard key={i} faceDown size="xs" />)}</span>
      </div>
      <div class="table-mid os-mid">
        <div class="deck-spot">
          {state.starter ? <PlayingCard card={state.starter} size="sm" /> : null}
          <span>Starter</span>
        </div>
        <div class="pile">
          {peg.sequence.length === 0 ? <span class="muted">{peg.toPlay === HUMAN ? 'You lead' : 'Computer leads'}</span> : null}
          {peg.sequence.map((c) => {
            const mine = peg.played.find((p) => p.card === c)?.player === HUMAN;
            return <PlayingCard key={c.id} card={c} size="sm" class={mine ? 'mine' : 'theirs'} />;
          })}
        </div>
        <div class="count-badge" aria-label={`Count ${peg.count}`}>{peg.count}<small>count</small></div>
      </div>
      <div class="os-news" aria-live="polite">
        {news.map((t, i) => <div key={`${i}-${t}`} class={/ for \d/.test(t) ? 'score' : ''}>{t}</div>)}
      </div>
    </div>
  );
  const bottom = (
    <>
      <div class="os-cards four">
        {hand.length === 0 ? <span class="muted">You’ve played all your cards.</span> : hand.map((c) => (
          <PlayingCard key={c.id} card={c} disabled={!myTurn || peg.count + c.value > 31} onClick={() => onPlay(c)} />
        ))}
      </div>
      <div class="os-prompt-row">
        <p class={`os-prompt${myTurn ? ' mine' : ''}`}>{myTurn ? 'Your turn: tap a card' : 'The computer is thinking…'}</p>
        {/* Takes back your last card, for a slip of the finger. */}
        {canTakeBack ? <button type="button" class="btn os-undo" onClick={onTakeBack}>Undo</button> : null}
      </div>
    </>
  );
  return [main, bottom];
}

function showParts({ state, muggins, claim, setClaim, said, onSay, onCount }: OneScreenTableProps): Parts {
  const entry = showOrder(state)[state.showIndex];
  const cards = [...showCards(state, entry)].sort(byRank);
  const starter = state.starter!;
  const score = scoreShow(cards, starter, { isCrib: entry.kind === 'crib' });
  const yours = entry.player === HUMAN;
  const asking = yours && said === null;
  const pegged = said === null ? score.total : pegsFor(said, score.total, muggins);
  const main = (
    <div class="os-stack">
      <p class="os-say"><strong>{entryTitle(entry)}</strong></p>
      <div class="os-cards show">
        {cards.map((c) => <PlayingCard key={c.id} card={c} />)}
        <span class="starter-gap" aria-hidden="true" />
        <PlayingCard card={starter} label={`Starter: ${cardLabel(starter)}`} />
      </div>
      {asking ? (
        <NumberPad value={claim} onChange={setClaim} label="What’s it worth?" />
      ) : (
        <>
          <Verdict said={said} actual={score.total} muggins={muggins} />
          {/* The line-by-line count, unless it's a big hand: then the one-sentence count, so it fits without shrinking. */}
          {score.items.length > 0 && score.items.length <= 7 ? <ShowBreakdown score={score} /> : <p class="os-count">{countAloud(score)}</p>}
        </>
      )}
    </div>
  );
  const bottom = asking ? (
    <button type="button" class="btn primary big os-go" disabled={claim === ''} onClick={() => onSay(Number(claim))}>
      {claim === '' ? 'Type what it’s worth' : 'OK'}
    </button>
  ) : (
    <button type="button" class="btn primary big os-go" onClick={onCount}>{yours && pegged > 0 ? `Peg ${pegged}` : 'Next'}</button>
  );
  return [main, bottom];
}

/** How it came out: just the total for the computer's hands; for yours, whether you counted it right. */
function Verdict({ said, actual, muggins }: { said: number | null; actual: number; muggins: boolean }) {
  const points = `${actual} ${actual === 1 ? 'point' : 'points'}`;
  if (said === null) return <p class="os-total"><strong>{actual}</strong> {actual === 1 ? 'point' : 'points'}</p>;
  if (said === actual) return <p class="os-verdict good">Right! It’s worth {points}.</p>;
  if (said > actual) return <p class="os-verdict warn">It’s worth {points}, not {said}.</p>;
  return (
    <p class="os-verdict warn">
      It’s worth {points}. You said {said}.{muggins ? ` Muggins: the computer pegs the ${actual - said} you missed.` : ''}
    </p>
  );
}

function dealOverParts({ state, names, onNext }: OneScreenTableProps, board: ComponentChildren, moves: ComponentChildren, done: boolean): Parts {
  const [mine, theirs] = [HUMAN, COMPUTER].map((p) => pointsBySource(state, p, state.dealNumber).total);
  const main = (
    <div class="os-stack os-center">
      <p class="os-say">Deal {state.dealNumber} done</p>
      {board}
      {moves}
      {/* The totals once the pegs have finished moving. */}
      <p class="deal-simple" style={{ visibility: done ? 'visible' : 'hidden' }}>
        {names[HUMAN]} scored <strong>{mine}</strong>.<br />The computer scored <strong>{theirs}</strong>.
      </p>
    </div>
  );
  return [main, <button type="button" class="btn primary big os-go" onClick={onNext}>Next deal</button>];
}

function gameOverParts({ state, names, onAgain }: OneScreenTableProps, board: ComponentChildren, moves: ComponentChildren): Parts {
  const result = gameResult(state);
  const won = result?.winner === HUMAN;
  const main = (
    <div class="os-stack os-center">
      {won ? <Confetti /> : null}
      <h1 class="os-title">{won ? 'You win!' : 'The computer wins.'}</h1>
      {board}
      {moves}
      <p class="final-simple">{names[HUMAN]} <strong>{state.scores[HUMAN]}</strong> · Computer <strong>{state.scores[COMPUTER]}</strong></p>
    </div>
  );
  return [main, <button type="button" class="btn primary big os-go" onClick={onAgain}>Play again</button>];
}
