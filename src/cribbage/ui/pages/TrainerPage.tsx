import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ChevronIcon, CountIcon, DiscardIcon, PegIcon, TrainIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import type { DiscardOption } from '../../ai/discard.ts';
import { type Card, cardLabel, cardName } from '../../core/cards.ts';
import { describeReason } from '../../core/pegging.ts';
import { createRng, randomSeed } from '../../core/rng.ts';
import {
  type Challenge, type CountChallenge, type DiscardChallenge, type DiscardGrade, type DrillKind, type DrillStats, type Grade,
  type PegChallenge, type PegGrade, type PegPointsChallenge, gradeCount, gradeDiscard, gradePeg, gradePegPoints,
  loadTrainerStats, makeChallenge, recordAttempt, saveTrainerStats,
} from '../../trainer/drills.ts';
import { Keypad, percent, signed } from '../components/controls.tsx';
import { CardText, CardsText, PlayingCard } from '../components/PlayingCard.tsx';
import { ShowBreakdown } from '../components/ShowBreakdown.tsx';

const DRILLS: readonly { kind: DrillKind; path: string; icon: () => JSX.Element; title: string; text: string }[] = [
  { kind: 'count', path: '/train/count', icon: CountIcon, title: 'Count the hand', text: 'A hand or crib and the starter. What’s it worth?' },
  { kind: 'discard', path: '/train/discard', icon: DiscardIcon, title: 'Best throw', text: 'Six cards. Which two go in the crib?' },
  { kind: 'peg', path: '/train/pegging', icon: PegIcon, title: 'Best pegging play', text: 'Positions from real hands. Which card should you play?' },
  { kind: 'pegPoints', path: '/train/pegpoints', icon: TrainIcon, title: 'Pegging points', text: 'A card goes down. How many points does it score?' },
];

function summary(s: DrillStats): string {
  return `${percent(s.best / s.attempts)} right of ${s.attempts} · best streak ${s.bestStreak}`;
}

export function TrainerPage() {
  const stats = loadTrainerStats();
  return (
    <div class="stack">
      <p class="muted">
        Quick challenges with instant feedback. Every one is a fresh position, checked against the same analysis the Expert computer uses.
      </p>
      <nav class="nav-list">
        {DRILLS.map((d) => (
          <a key={d.kind} class="nav-item" href={href(d.path)}>
            <span class="nav-icon"><d.icon /></span>
            <span class="nav-text">
              <strong>{d.title}</strong>
              <span>{d.text}</span>
              {stats[d.kind].attempts > 0 ? <span class="drill-stat">{summary(stats[d.kind])}</span> : null}
            </span>
            <span class="chev"><ChevronIcon /></span>
          </a>
        ))}
      </nav>
      <p class="tiny muted">Your results stay on this device. Reset them in Settings.</p>
    </div>
  );
}

// ---------- one drill ----------

interface DrillProps<T> {
  readonly ch: T;
  readonly onGraded: (grade: Grade, loss?: number) => void;
  readonly onNext: () => void;
}

export function DrillPage({ kind }: { kind: DrillKind }) {
  const [stats, setStats] = useState(loadTrainerStats);
  const [seed, setSeed] = useState(randomSeed);
  const [challenge, setChallenge] = useState<Challenge | null>(null);

  useEffect(() => {
    setChallenge(null);
    // Let the page paint first: finding a good pegging position can take a moment on a phone.
    const timer = window.setTimeout(() => {
      try {
        setChallenge(makeChallenge(kind, createRng(seed)));
      } catch {
        setSeed(randomSeed()); // no good position from this seed (very rare): try another
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [kind, seed]);

  const onGraded = (grade: Grade, loss = 0) => {
    const next = recordAttempt(stats, kind, grade, loss);
    setStats(next);
    saveTrainerStats(next);
  };
  const onNext = () => {
    // Clear the answered position in the same update, so it never comes back unanswered (and gradable) for a frame.
    setChallenge(null);
    setSeed(randomSeed());
    window.scrollTo(0, 0);
  };
  const s = stats[kind];

  let body: ComponentChildren = <p class="muted center">Dealing…</p>;
  if (challenge?.kind === 'count') body = <CountDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  else if (challenge?.kind === 'discard') body = <DiscardDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  else if (challenge?.kind === 'peg') body = <PegDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  else if (challenge?.kind === 'pegPoints') body = <PegPointsDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;

  return (
    <div class="stack">
      <div class="drill-stats" aria-label="Your results">
        <span><strong>{s.streak}</strong>in a row</span>
        <span><strong>{s.bestStreak}</strong>best streak</span>
        <span><strong>{s.attempts ? percent(s.best / s.attempts) : '–'}</strong>right ({s.attempts})</span>
      </div>
      {body}
    </div>
  );
}

function Verdict({ grade, children }: { grade: Grade; children: ComponentChildren }) {
  const tone = grade === 'best' ? 'good' : grade === 'close' ? 'warn' : 'bad';
  const head = grade === 'best' ? '✓ Right.' : grade === 'close' ? '≈ Close.' : '✗ Not quite.';
  return (
    <div class={`notice ${tone}`} role="status">
      <strong>{head}</strong> {children}
    </div>
  );
}

// ---------- count the hand ----------

function CountDrill({ ch, onGraded, onNext }: DrillProps<CountChallenge>) {
  const [value, setValue] = useState('');
  const [answer, setAnswer] = useState<number | null>(null);
  const total = ch.score.total;
  const submit = () => {
    if (value === '' || answer !== null) return;
    const n = Number(value);
    setAnswer(n);
    onGraded(gradeCount(ch, n));
  };
  return (
    <>
      <section class="panel stack tight">
        <h2>{ch.isCrib ? 'Count your crib' : 'Count your hand'}</h2>
        <div class="drill-hand">
          {ch.cards.map((c) => <PlayingCard key={c.id} card={c} />)}
          <span class="starter-gap" aria-hidden="true" />
          <PlayingCard card={ch.starter} label={`Starter: ${cardName(ch.starter)}`} />
        </div>
        <p class="tiny muted center">
          The card on the right is the starter.{ch.isCrib ? ' A crib only scores a flush when all five cards match.' : ''}
        </p>
      </section>
      {answer === null ? (
        <section class="panel">
          <Keypad value={value} onChange={setValue} onSubmit={submit} submitLabel="Check" />
        </section>
      ) : (
        <section class="panel stack">
          <Verdict grade={gradeCount(ch, answer)}>
            {answer === total ? `It’s worth ${total}.` : `It’s worth ${total}, not ${answer}.`}
          </Verdict>
          <ShowBreakdown score={ch.score} />
          <button type="button" class="btn primary big" onClick={onNext}>Next hand</button>
        </section>
      )}
    </>
  );
}

// ---------- best throw ----------

function differenceReason(best: DiscardOption, mine: DiscardOption, isDealer: boolean): string {
  const parts = [
    { key: 'hand', value: best.hand - mine.hand },
    { key: 'crib', value: isDealer ? best.crib - mine.crib : mine.crib - best.crib },
    { key: 'peg', value: best.peg - mine.peg },
  ].sort((a, b) => b.value - a.value);
  const top = parts[0];
  const v = top.value.toFixed(1);
  if (top.key === 'hand') return `Most of the difference is your hand: the best throw keeps cards worth ${v} more on average.`;
  if (top.key === 'crib') {
    return isDealer
      ? `Most of the difference is the crib: the best throw puts about ${v} more points in your own crib.`
      : `Most of the difference is the crib: your throw hands their crib about ${v} more points.`;
  }
  return `Most of the difference is pegging: the cards the best throw keeps peg about ${v} points better.`;
}

function DiscardDrill({ ch, onGraded, onNext }: DrillProps<DiscardChallenge>) {
  const [selected, setSelected] = useState<readonly Card[]>([]);
  const [result, setResult] = useState<DiscardGrade | null>(null);
  const best = ch.options[0];
  const toggle = (c: Card) => {
    if (selected.includes(c)) setSelected(selected.filter((x) => x !== c));
    else if (selected.length < 2) setSelected([...selected, c]);
    else setSelected([selected[1], c]);
  };
  const check = () => {
    if (selected.length !== 2 || result) return;
    const g = gradeDiscard(ch, selected);
    setResult(g);
    onGraded(g.grade, g.loss);
  };
  return (
    <>
      <section class="panel stack tight">
        <h2>{ch.isDealer ? 'Your deal: the crib is yours' : 'Their deal: the crib is theirs'}</h2>
        <div class="drill-hand">
          {ch.hand.map((c) => (
            <PlayingCard key={c.id} card={c} selected={selected.includes(c)} highlight={result !== null && best.discard.includes(c)}
              onClick={result ? undefined : () => toggle(c)} />
          ))}
        </div>
        {result === null ? (
          <button type="button" class="btn primary big" disabled={selected.length !== 2} onClick={check}>
            {selected.length === 2 ? 'Throw these two' : 'Pick two cards to throw'}
          </button>
        ) : <p class="tiny muted center">Gold outline: the best throw.</p>}
      </section>
      {result ? (
        <section class="panel stack">
          <Verdict grade={result.grade}>
            {result.grade === 'best'
              ? <>Throwing <CardsText cards={result.option.discard} /> is the top choice.</>
              : <>The best throw is <CardsText cards={best.discard} />. Yours ranks {result.rank} of 15 and gives up about {result.loss.toFixed(2)} points per deal.</>}
          </Verdict>
          {result.grade !== 'best' ? <p class="small">{differenceReason(best, result.option, ch.isDealer)}</p> : null}
          <DiscardTable options={ch.options} chosen={result.option} isDealer={ch.isDealer} />
          <p class="tiny muted">
            Hand: average points in the four cards you keep, over all 46 possible starters. Crib: average points in the crib
            ({ch.isDealer ? 'yours, so it counts for you' : 'theirs, so it counts against you'}). Peg: how much better the kept cards
            peg than an average hand.
          </p>
          <button type="button" class="btn primary big" onClick={onNext}>Next hand</button>
        </section>
      ) : null}
    </>
  );
}

function DiscardTable({ options, chosen, isDealer }: { options: readonly DiscardOption[]; chosen: DiscardOption; isDealer: boolean }) {
  const top = options.slice(0, 5);
  const rows = top.includes(chosen) ? top : [...top, chosen];
  return (
    <div class="table-scroll">
      <table class="data-table">
        <thead><tr><th>Throw</th><th>Hand</th><th>Crib</th><th>Peg</th><th>Worth</th></tr></thead>
        <tbody>
          {rows.map((o) => {
            const rank = 1 + options.filter((x) => x.net > o.net + 1e-9).length;
            return (
              <tr key={o.discard.map((c) => c.id).join('-')} class={`${o === options[0] ? 'best' : ''}${o === chosen ? ' chosen' : ''}`}>
                <td>{rank}. <CardsText cards={o.discard} />{o === chosen ? <small> (you)</small> : null}</td>
                <td>{o.hand.toFixed(1)}</td>
                <td>{signed(isDealer ? o.crib : -o.crib, 1)}</td>
                <td>{signed(o.peg, 1)}</td>
                <td><strong>{o.net.toFixed(1)}</strong></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------- best pegging play ----------

function PegDrill({ ch, onGraded, onNext }: DrillProps<PegChallenge>) {
  const [result, setResult] = useState<PegGrade | null>(null);
  const { view, analysis } = ch;
  const best = analysis.choices[0];
  const earlier = view.played.slice(0, view.played.length - view.sequence.length);
  const hand = [...view.hand].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const play = (c: Card) => {
    if (result) return;
    const g = gradePeg(ch, c);
    setResult(g);
    onGraded(g.grade, g.loss);
  };
  return (
    <>
      <div class="table">
        <div class="table-top">
          <span class="player-tag">{view.isDealer ? 'You dealt' : 'They dealt'}</span>
          <div class="opp-hand" aria-label={`They hold ${view.oppCardsLeft} card${view.oppCardsLeft === 1 ? '' : 's'}`}>
            {Array.from({ length: view.oppCardsLeft }, (_, i) => <PlayingCard key={i} faceDown size="xs" />)}
          </div>
        </div>
        <div class="table-mid">
          <div class="deck-spot"><PlayingCard card={view.starter} size="sm" /><span>Starter</span></div>
          <div class="pile">
            {view.sequence.length === 0 ? <span class="small muted">You lead</span> : view.sequence.map((c) => {
              const mine = view.played.find((p) => p.card === c)?.mine;
              return <PlayingCard key={c.id} card={c} size="sm" class={mine ? 'mine' : 'theirs'} />;
            })}
          </div>
          <div class="count-badge" aria-label={`Count ${view.count}`}>{view.count}<small>count</small></div>
        </div>
        <div class="feed small">
          {earlier.length > 0 ? (
            <div>Earlier: {earlier.map((p, i) => <span key={p.card.id}>{i > 0 ? ', ' : ''}{p.mine ? 'you' : 'they'} <CardText card={p.card} /></span>)}</div>
          ) : null}
          {view.oppGoCounts.length > 0 ? <div>They said Go at {view.oppGoCounts.join(' and ')}.</div> : null}
          <div class="muted">You threw <CardsText cards={view.discards} /> in {view.isDealer ? 'your' : 'their'} crib.</div>
        </div>
        <div class="hand-area">
          {hand.map((c) => {
            const legal = view.count + c.value <= 31;
            return (
              <PlayingCard key={c.id} card={c} disabled={!legal || result !== null} highlight={result !== null && c.rank === best.card.rank}
                onClick={() => play(c)} />
            );
          })}
        </div>
        {result === null ? <p class="small center" style={{ margin: 0 }}>Your turn: which card?</p> : null}
      </div>
      {result ? (
        <section class="panel stack">
          <Verdict grade={result.grade}>
            {result.grade === 'best'
              ? <><CardText card={result.choice.card} /> is the best play here.</>
              : <>Best is <CardText card={best.card} />. Yours gives up about {result.loss.toFixed(2)} pegging points over the rest of the hand.</>}
          </Verdict>
          {result.grade !== 'best' ? <p class="small">{pegReason(best, result.choice)}</p> : null}
          <table class="data-table">
            <thead><tr><th>Card</th><th>Scores now</th><th>Rest of hand</th></tr></thead>
            <tbody>
              {analysis.choices.map((c) => (
                <tr key={c.card.id} class={`${c === best ? 'best' : ''}${c === result.choice ? ' chosen' : ''}`}>
                  <td><CardText card={c.card} />{c === result.choice ? <small> (you)</small> : null}</td>
                  <td>{c.immediate > 0 ? `+${c.immediate}` : '0'}</td>
                  <td>{signed(c.value, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="tiny muted">
            Rest of hand: your pegging points minus theirs from this card to the end of the hand, averaged over 300 guesses at
            their cards (using what you’ve seen), with both sides playing their best.
          </p>
          <button type="button" class="btn primary big" onClick={onNext}>Next position</button>
        </section>
      ) : null}
    </>
  );
}

function pegReason(best: PegGrade['choice'], mine: PegGrade['choice']): string {
  if (best.immediate > mine.immediate) return `${cardLabel(best.card)} scores ${best.immediate} right away.`;
  if (mine.immediate > best.immediate) {
    return `${cardLabel(mine.card)} scores ${mine.immediate} now, but it sets up a better reply for them, or leaves you worse placed later.`;
  }
  return `Neither scores now. The difference is what each card lets them do next, and what you have left afterwards.`;
}

// ---------- pegging points ----------

function PegPointsDrill({ ch, onGraded, onNext }: DrillProps<PegPointsChallenge>) {
  const [value, setValue] = useState('');
  const [answer, setAnswer] = useState<number | null>(null);
  const before = ch.count - ch.card.value;
  const submit = () => {
    if (value === '' || answer !== null) return;
    const n = Number(value);
    setAnswer(n);
    onGraded(gradePegPoints(ch, n));
  };
  return (
    <>
      <div class="table">
        <div class="row between">
          <span class="small">Cards in this count, in order:</span>
          <span class="small">Count {before}</span>
        </div>
        <div class="pile drill-pile">
          {ch.sequence.map((c) => <PlayingCard key={c.id} card={c} size="sm" />)}
        </div>
        <div class="row nowrap" style={{ justifyContent: 'center', gap: '14px' }}>
          <span>Next card:</span>
          <PlayingCard card={ch.card} />
          <span>Count {ch.count}</span>
        </div>
        <p class="small center" style={{ margin: 0 }}>How many points does it score? (Leave out the go and last card.)</p>
      </div>
      {answer === null ? (
        <section class="panel">
          <Keypad value={value} onChange={setValue} onSubmit={submit} submitLabel="Check" />
        </section>
      ) : (
        <section class="panel stack">
          <Verdict grade={gradePegPoints(ch, answer)}>
            {answer === ch.answer ? `${ch.answer} ${ch.answer === 1 ? 'point' : 'points'}.` : `It scores ${ch.answer}, not ${answer}.`}
          </Verdict>
          <p>
            {ch.reasons.length === 0
              ? 'Nothing: no fifteen or 31, no pair and no run.'
              : ch.reasons.map((r) => describeReason(r)).join(' + ')}
          </p>
          {ch.reasons.some((r) => r.kind === 'run') ? (
            <p class="small muted">Runs count the most recent cards in an unbroken row, in any order.</p>
          ) : null}
          <button type="button" class="btn primary big" onClick={onNext}>Next</button>
        </section>
      )}
    </>
  );
}
