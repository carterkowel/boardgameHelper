// Bubby mode, one screen: the whole game on one screen with no scrolling, no tabs and few words.
// The scores at the top, the table in the middle (shrunk to fit if need be), and your cards and the one button at the bottom.
import type { ComponentChildren } from 'preact';
import { FitBox, useOneScreenGame } from '../../../app/OneScreen.tsx';
import { type Card, cardLabel } from '../../core/cards.ts';
import { type GameState, gameResult, showCards, showOrder } from '../../core/game.ts';
import { scoreShow } from '../../core/scoring.ts';
import { COMPUTER, HUMAN, pointsBySource } from '../../play/session.ts';
import { Confetti } from '../components/Confetti.tsx';
import { NumberPad } from '../components/NumberPad.tsx';
import { PlayingCard } from '../components/PlayingCard.tsx';
import { ShowBreakdown, countAloud } from '../components/ShowBreakdown.tsx';
import { entryTitle, pegsFor, tableNews } from '../components/tableText.ts';

export interface OneScreenTableProps {
  readonly state: GameState;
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

export function OneScreenTable(props: OneScreenTableProps) {
  useOneScreenGame();
  const { state, names, onQuit } = props;
  const over = state.phase === 'gameOver';
  const [main, bottom] = phaseParts(props);
  return (
    <div class="os-game table" data-phase={state.phase}>
      <header class="os-top">
        <button type="button" class="btn os-quit" onClick={onQuit}>{over ? 'Done' : 'Quit'}</button>
        <div class="os-scores">
          {[HUMAN, COMPUTER].map((p) => (
            <div key={p} class={`os-score${p === HUMAN ? ' me' : ''}`}>
              <span class="os-name">
                {p === HUMAN ? names[HUMAN] : 'Computer'}
                {state.dealer === p && !over ? <span class="dealer-chip" title="Dealer">D</span> : null}
              </span>
              <strong>{state.scores[p]}</strong>
              <span class="os-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (state.scores[p] / 121) * 100)}%` }} /></span>
            </div>
          ))}
        </div>
      </header>
      <FitBox class={`os-main${state.phase === 'dealOver' || over ? ' center' : ''}`}>{main}</FitBox>
      <div class="os-bottom">{bottom}</div>
    </div>
  );
}

function phaseParts(props: OneScreenTableProps): Parts {
  const { state } = props;
  switch (state.phase) {
    case 'discard':
      return discardParts(props);
    case 'pegging':
      return peggingParts(props);
    case 'show':
      return showParts(props);
    case 'dealOver':
      return dealOverParts(props);
    case 'gameOver':
      return gameOverParts(props);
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

function dealOverParts({ state, names, onNext }: OneScreenTableProps): Parts {
  const [mine, theirs] = [HUMAN, COMPUTER].map((p) => pointsBySource(state, p, state.dealNumber).total);
  const main = (
    <div class="os-stack os-center">
      <p class="os-say">Deal {state.dealNumber} done</p>
      <p class="deal-simple">
        {names[HUMAN]} scored <strong>{mine}</strong>.<br />The computer scored <strong>{theirs}</strong>.
      </p>
    </div>
  );
  return [main, <button type="button" class="btn primary big os-go" onClick={onNext}>Next deal</button>];
}

function gameOverParts({ state, names, onAgain }: OneScreenTableProps): Parts {
  const result = gameResult(state);
  const won = result?.winner === HUMAN;
  const main = (
    <div class="os-stack os-center">
      {won ? <Confetti /> : null}
      <h1 class="os-title">{won ? 'You win!' : 'The computer wins.'}</h1>
      <p class="final-simple">{names[HUMAN]} <strong>{state.scores[HUMAN]}</strong> · Computer <strong>{state.scores[COMPUTER]}</strong></p>
    </div>
  );
  return [main, <button type="button" class="btn primary big os-go" onClick={onAgain}>Play again</button>];
}
