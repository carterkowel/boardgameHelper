// "How you played": a look back at a finished game against the computer.
import { useEffect, useState } from 'preact/hooks';
import { describeReason } from '../../core/pegging.ts';
import { type Choice, type GameReview, reviewGame, summarize } from '../../play/review.ts';
import type { Session } from '../../play/session.ts';
import { MiniCards } from './ShowBreakdown.tsx';

const points = (x: number) => `${x.toFixed(1)} point${x.toFixed(1) === '1.0' ? '' : 's'}`;
const chance = (x: number) => `${Math.max(1, Math.round(x * 100))}%`;

/** "Deal 4" for a throw; "Deal 6, count 12 after 5♦ 7♣" or "Deal 6, leading" for a play. */
function When({ c }: { c: Choice }) {
  if (c.kind === 'throw') return <>Deal {c.deal}</>;
  if (c.sequence.length === 0) return <>Deal {c.deal}, leading</>;
  return <>Deal {c.deal}, count {c.count} after <MiniCards cards={c.sequence} /></>;
}

function What({ c }: { c: Choice }) {
  return c.kind === 'throw'
    ? <>you threw <MiniCards cards={c.chosen} /> into {c.yourCrib ? 'your' : 'the computer’s'} crib</>
    : <>you played <MiniCards cards={c.chosen} /></>;
}

function Mistake({ c }: { c: Choice }) {
  const by = c.mode === 'win' ? `about ${chance(c.cost)} more likely to win` : `worth about ${points(c.cost)} more on average`;
  return (
    <li>
      <When c={c} />: <What c={c} />. Best was <MiniCards cards={c.best} />, {by}
      {c.mode === 'win' ? ' (near the end, playing to win)' : ''}.
    </li>
  );
}

function Find({ c }: { c: Choice }) {
  const by = c.mode === 'win' ? `${chance(c.margin)} better chance to win` : points(c.margin);
  return (
    <li>
      <When c={c} />: <What c={c} />, the best {c.kind} by {by}.
    </li>
  );
}

function Tally({ label, made, best, cost, noun }: { label: string; made: number; best: number; cost: number; noun: string }) {
  if (made === 0) return null;
  return (
    <p class="small" style={{ margin: 0 }}>
      <strong>{label}:</strong> the best {noun} {best} of {made} times
      {best < made && cost >= 0.05 ? `. The rest cost about ${points(cost)} in all.` : best === made ? '. Every one!' : '.'}
    </p>
  );
}

export function GameReviewPanel({ session }: { readonly session: Session }) {
  const [review, setReview] = useState<GameReview | null>(null);
  // Once the result is on screen: looking back over a whole game takes a moment on a phone.
  useEffect(() => {
    const timer = window.setTimeout(() => setReview(reviewGame(session)), 60);
    return () => window.clearTimeout(timer);
  }, [session.config.seed, session.config.startedAt]);

  return (
    <section class="panel stack tight review">
      <h2>How you played</h2>
      {review ? <ReviewBody review={review} muggins={session.config.muggins} /> : <p class="small muted">Looking back over your game…</p>}
    </section>
  );
}

function ReviewBody({ review, muggins }: { review: GameReview; muggins: boolean }) {
  const s = summarize(review);
  const { bestShow, bestPeg } = review;
  return (
    <>
      <Tally label="Throws" noun="throw" {...s.throws} />
      <Tally label="Pegging" noun="card" {...s.plays} />
      {s.counting ? (
        <p class="small" style={{ margin: 0 }}>
          <strong>Counting:</strong> {s.counting.right} of {s.counting.counted} hands and cribs right.
          {s.counting.missed > 0
            ? muggins
              ? ` The computer took the ${s.counting.missed} point${s.counting.missed === 1 ? '' : 's'} you missed.`
              : ` You counted ${s.counting.missed} point${s.counting.missed === 1 ? '' : 's'} short, but without muggins you pegged them anyway.`
            : ''}
        </p>
      ) : null}

      {s.mistakes.length ? (
        <>
          <h3>Costliest mistakes</h3>
          <ol class="review-list">{s.mistakes.map((c, i) => <Mistake key={i} c={c} />)}</ol>
        </>
      ) : (
        <p class="small" style={{ margin: 0 }}>No mistakes worth half a point. Well played!</p>
      )}

      {s.finds.length ? (
        <>
          <h3>Best moves</h3>
          <ol class="review-list">{s.finds.map((c, i) => <Find key={i} c={c} />)}</ol>
        </>
      ) : null}

      {bestShow || (bestPeg && bestPeg.points >= 2) ? <h3>Highlights</h3> : null}
      {bestShow ? (
        <p class="small" style={{ margin: 0 }}>
          Your best {bestShow.kind}: <strong>{bestShow.points} points</strong> in deal {bestShow.deal},{' '}
          <MiniCards cards={bestShow.cards} /> with <MiniCards cards={[bestShow.starter]} /> turned up.
        </p>
      ) : null}
      {bestPeg && bestPeg.points >= 2 ? (
        <p class="small" style={{ margin: 0 }}>
          Your best pegging play: <MiniCards cards={[bestPeg.card]} /> in deal {bestPeg.deal},{' '}
          {bestPeg.reasons.map(describeReason).join(' and ')}.
        </p>
      ) : null}
      <p class="tiny muted" style={{ margin: 0 }}>
        Judged like the hints: on average over every starter card and every hand the computer might hold, and by your
        chance to win near the end. Points “on average” are what a choice is worth over many deals like it.
      </p>
    </>
  );
}
