// Rummikub trainer: quick challenges with instant feedback.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { AssistIcon, ChevronIcon, SlowIcon, TilesIcon } from '../../../app/icons.tsx';
import { href } from '../../../app/router.ts';
import { rummikubRules, useSettings } from '../../../app/settings.ts';
import { createRng, randomSeed } from '../../../cribbage/core/rng.ts';
import { Segmented, percent } from '../../../cribbage/ui/components/controls.tsx';
import { STRATEGIES } from '../../ai/bots.ts';
import type { Tile } from '../../core/tiles.ts';
import { listTiles } from '../../play/session.ts';
import {
  type Challenge, type DrillKind, type DrillStats, type MeldChallenge, type MostChallenge, type MostGrade, gradeMost,
  loadTrainerStats, meldChallenge, mostChallenge, recordAttempt,
} from '../../trainer/drills.ts';
import { type SlowAnswer, type SlowChallenge, bestAnswer, slowChallenge } from '../../trainer/slowDrill.ts';
import { pct } from '../components/StrategyNote.tsx';
import { PlanView } from '../components/PlanView.tsx';
import { RackView, SORT_OPTIONS, SetView, TableSets } from '../components/Tiles.tsx';

const DRILLS = [
  { kind: 'meld' as const, path: '/rummikub/train/meld', icon: TilesIcon, title: 'Can you meld?', text: 'A fresh rack of 14. Can you make your initial meld?' },
  { kind: 'most' as const, path: '/rummikub/train/most', icon: AssistIcon, title: 'Play the most', text: 'A real table from a computer game. Which tiles can you get down?' },
  { kind: 'slow' as const, path: '/rummikub/train/slow', icon: SlowIcon, title: 'Play it slow?', text: 'You could get several tiles down. Play them all, or hold some back? Checked by playing the game out.' },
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
  const [settings] = useSettings();
  const rules = rummikubRules(settings);
  const [stats, setStats] = useState(loadTrainerStats);
  const [seed, setSeed] = useState(randomSeed);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    setChallenge(null);
    let cancelled = false;
    // Let the page paint first: playing a game up to a good position takes a moment on a phone.
    const timer = window.setTimeout(() => {
      const rng = createRng(seed);
      if (kind === 'slow') {
        // The positions are a few dozen kilobytes, so they load only when this drill opens.
        void import('../../data/slowPositions.ts').then(({ SLOW_POSITIONS }) => {
          if (cancelled) return;
          if (SLOW_POSITIONS.length === 0) setMissing(true);
          else setChallenge(slowChallenge(rng, SLOW_POSITIONS, settings.rummikubPlayers));
        });
        return;
      }
      const ch = kind === 'meld' ? meldChallenge(rng, rules.meldPoints) : mostChallenge(rng, rules);
      if (ch) setChallenge(ch);
      else setSeed(randomSeed()); // that game had no good position (rare): try another
    }, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kind, seed, rules.meldPoints, rules.playAfterMeld, rules.freeJokers]);

  const onGraded = (right: boolean) => setStats(recordAttempt(stats, kind, right));
  const onNext = () => {
    setChallenge(null);
    setSeed(randomSeed());
    window.scrollTo(0, 0);
  };
  const s = stats[kind];

  let body: ComponentChildren = <p class="muted center">{kind === 'meld' ? 'Dealing…' : 'Setting up a table…'}</p>;
  if (missing) body = <p class="notice warn">The positions for this drill haven’t been generated yet (run <code>npm run build:rummikub-drill</code>).</p>;
  if (challenge?.kind === 'meld') body = <MeldDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  if (challenge?.kind === 'most') body = <MostDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;
  if (challenge?.kind === 'slow') body = <SlowDrill key={seed} ch={challenge} onGraded={onGraded} onNext={onNext} />;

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
      <p>Can you make your initial meld: sets from these tiles worth at least {ch.meldPoints} points?</p>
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
              {state.rules.freeJokers ? '' : ' A joker on the table only comes free when you swap in the tile it stands for.'}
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

function SlowDrill({ ch, onGraded, onNext }: DrillProps<SlowChallenge>) {
  const [settings] = useSettings();
  const [answer, setAnswer] = useState<SlowAnswer | null>(null);
  const { position: p, state } = ch;
  const all = ch.most.played.length;
  const best = bestAnswer(p);
  const slowName = STRATEGIES.find((s) => s.key === p.slow)?.name.toLowerCase() ?? p.slow;
  const slowLabel = ch.slow ? `Play only your ${listTiles(ch.slow.played)}` : 'Hold it all back and draw';
  const choose = (a: SlowAnswer) => {
    setAnswer(a);
    onGraded(a === best);
  };
  return (
    <div class="stack">
      <div class="table rk-table">
        <div class="rk-meta">
          <span>{p.players} players · {p.pool} in the pool</span>
          <span>The others have {p.others.join(', ')} tiles</span>
        </div>
        <TableSets sets={state.table} size="sm" />
      </div>
      <section class="panel stack tight">
        <div class="row between">
          <h2 style={{ margin: 0 }}>Your rack</h2>
          <SortToggle />
        </div>
        <RackView tiles={state.racks[0]} sort={settings.rummikubSort} />
        {answer === null ? (
          <>
            <p class="small" style={{ margin: 0 }}>
              You’ve made your initial meld and can get {all} tiles down this turn. Play them all, or play it slow?
            </p>
            <div class="stack tight">
              <button type="button" class="btn" onClick={() => choose('most')}>Play all {all}</button>
              <button type="button" class="btn" onClick={() => choose('slow')}>{slowLabel}</button>
            </div>
          </>
        ) : (
          <>
            <Verdict right={answer === best}>
              {best === 'slow' ? 'Playing it slow won more often here.' : `Playing all ${all} won more often here.`}
            </Verdict>
            <p class="small" style={{ margin: 0 }}>
              The rest of this game was played out {p.playouts.toLocaleString('en-US')} times each way, with the tiles you can’t see shuffled every time.
              You won <strong>{pct(p.slowWinRate)}</strong> of them playing it slow and <strong>{pct(p.mostWinRate)}</strong> playing all {all}.
            </p>
            <h3 style={{ margin: '4px 0 0' }}>{ch.slow ? `Playing it slow: ${ch.slow.played.length === 1 ? '1 tile' : `${ch.slow.played.length} tiles`}` : 'Playing it slow: draw'}</h3>
            {ch.slow ? <PlanView explanation={ch.slow} table={false} /> : <p class="small">Keep everything and draw a tile.</p>}
            <h3 style={{ margin: '4px 0 0' }}>Playing all {all}</h3>
            <PlanView explanation={ch.most} table={false} />
            <button type="button" class="btn primary" onClick={onNext}>Next position</button>
          </>
        )}
      </section>
      <p class="tiny muted">
        A position from a {p.players}-player game between computer players that play the most they can. In every playout you then played {slowName}, they played the most,
        and the house rules applied.
      </p>
    </div>
  );
}
