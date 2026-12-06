// Rummikub trainer: quick challenges with instant feedback.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { AssistIcon, ChevronIcon, TilesIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import { useSettings } from '../../../app/settings.ts';
import { createRng, randomSeed } from '../../../cribbage/core/rng.ts';
import { Segmented, percent } from '../../../cribbage/ui/components/controls.tsx';
import type { Tile } from '../../core/tiles.ts';
import { MELD_POINTS } from '../../solver/meld.ts';
import {
  type Challenge, type DrillKind, type DrillStats, type MeldChallenge, type MostChallenge, type MostGrade, gradeMost,
  loadTrainerStats, meldChallenge, mostChallenge, recordAttempt,
} from '../../trainer/drills.ts';
import { PlanView } from '../components/PlanView.tsx';
import { RackView, SORT_OPTIONS, SetView, TableSets } from '../components/Tiles.tsx';

const DRILLS = [
  { kind: 'meld' as const, path: '/rummikub/train/meld', icon: TilesIcon, title: 'Can you meld?', text: `A fresh rack of 14. Can you make your ${MELD_POINTS}-point initial meld?` },
  { kind: 'most' as const, path: '/rummikub/train/most', icon: AssistIcon, title: 'Play the most', text: 'A real table from a computer game. Which tiles can you get down?' },
];

function summary(s: DrillStats): string {
  return `${percent(s.right / s.attempts)} right of ${s.attempts} · best streak ${s.bestStreak}`;
}

export function TrainerPage() {
  const stats = loadTrainerStats();
  return (
    <div class="stack">
      <p class="muted">Quick challenges with instant feedback, checked by the same solver as the move finder.</p>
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

export function DrillPage({ kind }: { kind: DrillKind }) {
  const [stats, setStats] = useState(loadTrainerStats);
  const [seed, setSeed] = useState(randomSeed);
  const [challenge, setChallenge] = useState<Challenge | null>(null);

  useEffect(() => {
    setChallenge(null);
    // Let the page paint first: playing a game up to a good position takes a moment on a phone.
    const timer = window.setTimeout(() => {
      const rng = createRng(seed);
      const ch = kind === 'meld' ? meldChallenge(rng) : mostChallenge(rng);
      if (ch) setChallenge(ch);
      else setSeed(randomSeed()); // that game had no good position (rare): try another
    }, 30);
    return () => window.clearTimeout(timer);
  }, [kind, seed]);

  const onGraded = (right: boolean) => setStats(recordAttempt(stats, kind, right));
  const onNext = () => {
    setChallenge(null);
    setSeed(randomSeed());
    window.scrollTo(0, 0);
  };
  const s = stats[kind];

  let body: ComponentChildren = <p class="muted center">{kind === 'most' ? 'Setting up a table…' : 'Dealing…'}</p>;
  if (challenge?.kind === 'meld') body = <MeldDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  if (challenge?.kind === 'most') body = <MostDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;

  return (
    <div class="stack">
      <div class="drill-stats" aria-label="Your results">
        <span><strong>{s.streak}</strong>in a row</span>
        <span><strong>{s.bestStreak}</strong>best streak</span>
        <span><strong>{s.attempts ? percent(s.right / s.attempts) : '–'}</strong>right ({s.attempts})</span>
      </div>
      {body}
    </div>
  );
}

interface DrillProps<T> {
  readonly ch: T;
  readonly onGraded: (right: boolean) => void;
  readonly onNext: () => void;
}

function Verdict({ right, children }: { right: boolean; children: ComponentChildren }) {
  return (
    <div class={`notice ${right ? 'good' : 'bad'}`} role="status">
      <strong>{right ? '✓ Right.' : '✗ Not quite.'}</strong> {children}
    </div>
  );
}

function SortToggle() {
  const [settings, update] = useSettings();
  return <Segmented label="Sort tiles" value={settings.rummikubSort} options={SORT_OPTIONS} onChange={(rummikubSort) => update({ rummikubSort })} />;
}

function MeldDrill({ ch, onGraded, onNext }: DrillProps<MeldChallenge>) {
  const [settings] = useSettings();
  const [answer, setAnswer] = useState<boolean | null>(null);
  const { options } = ch;
  const answerWith = (yes: boolean) => {
    setAnswer(yes);
    onGraded(yes === options.canMeld);
  };
  const meld = options.most ?? options.fewest;
  const meldSets = meld ? setsOf(meld.arrangement.sets, ch.rack) : [];
  return (
    <section class="panel stack tight">
      <div class="row between">
        <h2 style={{ margin: 0 }}>Your rack</h2>
        <SortToggle />
      </div>
      <RackView tiles={ch.rack} sort={settings.rummikubSort} />
      <p>Can you make your initial meld: sets from these tiles worth at least {MELD_POINTS} points?</p>
      {answer === null ? (
        <div class="grid-2">
          <button type="button" class="btn primary" onClick={() => answerWith(true)}>Yes, I can meld</button>
          <button type="button" class="btn" onClick={() => answerWith(false)}>No, I’d draw</button>
        </div>
      ) : (
        <>
          <Verdict right={answer === options.canMeld}>
            {options.canMeld
              ? `You can: your sets can add up to ${options.bestPoints} points.`
              : `You can’t: the most your sets add up to is ${options.bestPoints} point${options.bestPoints === 1 ? '' : 's'}.`}
          </Verdict>
          {meldSets.length ? (
            <div>
              <p class="small" style={{ margin: '0 0 4px' }}>{options.canMeld ? 'One way to meld:' : 'Your best sets:'}</p>
              <div class="plan-sets">{meldSets.map((s, i) => <SetView key={i} set={s} size="sm" />)}</div>
            </div>
          ) : <p class="small muted">These tiles don’t make a single set.</p>}
          <button type="button" class="btn primary" onClick={onNext}>Next rack</button>
        </>
      )}
    </section>
  );
}

/** The actual tiles of solver sets, taken from the rack. */
function setsOf(sets: readonly { cells: readonly { kind: number; joker: boolean }[] }[], rack: readonly Tile[]): Tile[][] {
  const pool = rack.slice();
  return sets.map((set) => set.cells.map((cell) => {
    const i = pool.findIndex((t) => (cell.joker ? t.joker : !t.joker && t.kind === cell.kind));
    return pool.splice(i, 1)[0];
  }));
}

function MostDrill({ ch, onGraded, onNext }: DrillProps<MostChallenge>) {
  const [settings] = useSettings();
  const [selected, setSelected] = useState<readonly Tile[]>([]);
  const [grade, setGrade] = useState<MostGrade | null>(null);
  const { state } = ch;
  const rack = state.racks[state.turn];
  const best = ch.best.played.length;
  const submit = (tiles: readonly Tile[] | null) => {
    const g = gradeMost(ch, tiles);
    setGrade(g);
    onGraded(g.kind === 'best');
  };
  const toggle = (t: Tile) => setSelected(selected.includes(t) ? selected.filter((x) => x !== t) : [...selected, t]);
  return (
    <div class="stack">
      <div class="table rk-table">
        <div class="rk-meta">
          <span>{state.rules.players} players · {state.pool.length} in the pool</span>
          <span>{state.table.length} sets</span>
        </div>
        <TableSets sets={state.table} size="sm" />
      </div>
      <section class="panel stack tight">
        <div class="row between">
          <h2 style={{ margin: 0 }}>Your rack</h2>
          <SortToggle />
        </div>
        <RackView tiles={rack} sort={settings.rummikubSort} selected={selected} onTap={grade ? undefined : toggle} />
        {grade === null ? (
          <>
            <p class="small" style={{ margin: 0 }}>
              You’ve made your initial meld. Select every tile you can get onto the table this turn, rearranging the table as needed.
            </p>
            <div class="grid-2">
              <button type="button" class="btn primary" disabled={selected.length === 0} onClick={() => submit(selected)}>
                Play {selected.length || ''} tile{selected.length === 1 ? '' : 's'}
              </button>
              <button type="button" class="btn" onClick={() => submit(null)}>Nothing: I’d draw</button>
            </div>
          </>
        ) : (
          <>
            <Verdict right={grade.kind === 'best'}>
              {grade.kind === 'best' && `${grade.count} is the most you can play.`}
              {grade.kind === 'short' && `Those ${grade.count} tiles fit, but you can get ${best} down.`}
              {grade.kind === 'invalid' && `${grade.problem} You can get ${best} down.`}
              {grade.kind === 'drew' && `You can get ${best} tiles down.`}
            </Verdict>
            <h3 style={{ margin: '4px 0 0' }}>How to play {best} tiles</h3>
            <PlanView explanation={ch.best} />
            <button type="button" class="btn primary" onClick={onNext}>Next position</button>
          </>
        )}
      </section>
      <p class="tiny muted">A position from a {state.rules.players}-player game between computer players.</p>
    </div>
  );
}
