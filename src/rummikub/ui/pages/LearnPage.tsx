// What simulated games say about Rummikub strategy, without scoring: the first to go out wins.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { rummikubRules, useSettings } from '../../../app/settings.ts';
import { DistributionChart, TableView, WinRateBars } from '../../../cribbage/ui/components/charts.tsx';
import { Segmented, percent } from '../../../cribbage/ui/components/controls.tsx';
import { RACE_AT, STRATEGIES, type StrategyKey } from '../../ai/bots.ts';
import { HOUSE_RULES } from '../../core/game.ts';
import { firstTurnFacts, holdBackOpponents, oneIn, strategyResult, strategyRows, tableFacts } from '../../data/stats.ts';
import { RUMMIKUB_STATS } from '../../data/simulationStats.ts';
import type { RummikubStats, StrategyResult, TableFacts } from '../../data/statsTypes.ts';
import { compare, pct, verdictOf } from '../components/StrategyNote.tsx';

const SECTIONS = [
  { id: 'holdback', title: 'Should you play everything you can?' },
  { id: 'race', title: 'Should you race when someone is nearly out?' },
  { id: 'slow', title: 'What if everyone holds back?' },
  { id: 'meld', title: 'Can you meld straight away?' },
  { id: 'dealt', title: 'Can you be dealt a winning rack?' },
  { id: 'beaten', title: 'Can someone win before you’ve melded?' },
  { id: 'melded', title: 'When players make their meld' },
  { id: 'pool', title: 'Can the pool run out before anyone wins?' },
  { id: 'length', title: 'How long a game lasts' },
  { id: 'first', title: 'Does going first help?' },
  { id: 'jokers', title: 'What a joker is worth' },
  { id: 'how', title: 'How these numbers were made' },
];

function Section({ id, children }: { id: string; children: ComponentChildren }) {
  const title = SECTIONS.find((s) => s.id === id)?.title ?? '';
  return (
    <section class="panel stack learn-section" id={`rk-learn-${id}`} aria-labelledby={`rk-learn-${id}-h`}>
      <h2 id={`rk-learn-${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

const PLAYER_OPTIONS = [
  { value: '2', label: '2 players' },
  { value: '3', label: '3 players' },
  { value: '4', label: '4 players' },
] as const;

const PLAYER_COUNTS = [2, 3, 4];
const RACING: ReadonlySet<string> = new Set(['patientRace', 'steadyRace']);
const nameOf = (key: string) => STRATEGIES.find((s) => s.key === key)?.name ?? key;
/** A share with enough decimals to show small ones. */
/** A share as a percentage; under 1%, to two significant figures (0.085%, 0.0075%). */
const share = (x: number) => (x > 0 && x < 0.01 ? `${Number((x * 100).toPrecision(2))}%` : pct(x));
/** For something that may never have happened in the simulations. */
const shareOrNever = (x: number) => (x === 0 ? 'never' : share(x));

/** A sensible right end for a win-rate axis: just past the largest interval, in steps of 10%. */
function axisMax(values: readonly number[]): number {
  return Math.min(1, Math.ceil((Math.max(...values) + 0.02) * 10) / 10);
}

function rateRows(results: readonly StrategyResult[]) {
  // (Strategies without results, if the statistics are older than the strategy list, are left out.)
  return STRATEGIES.flatMap((s) => {
    const r = results.find((x) => x.key === s.key);
    return r ? [{ key: s.key, name: s.name, rate: r.winRate, se: r.se, note: s.description, games: r.games }] : [];
  });
}

export function LearnPage() {
  const [settings] = useSettings();
  const [players, setPlayers] = useState(settings.rummikubPlayers);
  const stats = RUMMIKUB_STATS;
  if (!stats) {
    return <p class="notice warn">The simulation statistics haven’t been generated yet (run <code>npm run build:rummikub-stats</code>).</p>;
  }
  const facts = tableFacts(players, 'most', stats)!;
  const rules = rummikubRules(settings);
  const houseRules = rules.meldPoints === HOUSE_RULES.meldPoints && rules.playAfterMeld === HOUSE_RULES.playAfterMeld && rules.freeJokers === HOUSE_RULES.freeJokers;
  return (
    <div class="stack">
      <p class="muted">
        What {gamesPlayed(stats).toLocaleString('en-US')} simulated games between computer players say about playing well. No scoring: the first player to empty their rack wins.
      </p>
      {houseRules ? null : (
        <p class="notice small">
          These numbers use the house rules: a {HOUSE_RULES.meldPoints}-point meld, playing on after it, and jokers that move freely.
          Your table rules are different, so take them as a rough guide.
        </p>
      )}
      <nav class="panel learn-toc" aria-label="On this page">
        <strong class="small">On this page</strong>
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button type="button" class="link-btn" onClick={() => document.getElementById(`rk-learn-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div class="stack tight">
        <span class="small muted">Show numbers for</span>
        <Segmented label="Number of players" value={String(players)} options={PLAYER_OPTIONS} onChange={(v) => setPlayers(Number(v))} />
      </div>
      <HoldBackSection stats={stats} players={players} />
      <RaceSection stats={stats} players={players} />
      <SlowTableSection stats={stats} players={players} />
      <MeldSection stats={stats} meldPoints={rules.meldPoints} />
      <DealtSection stats={stats} players={players} playAfterMeld={rules.playAfterMeld} />
      <BeatenSection stats={stats} players={players} />
      <MeldedSection stats={stats} players={players} />
      <PoolSection stats={stats} players={players} />
      <LengthSection stats={stats} facts={facts} />
      <FirstSection facts={facts} />
      <JokerSection facts={facts} />
      <HowSection stats={stats} />
    </div>
  );
}

function gamesPlayed(stats: RummikubStats): number {
  return stats.strategies.reduce((sum, s) => sum + s.games, 0);
}

// ---------- strategies ----------

type Advice = { readonly better: string; readonly same: string; readonly worse: string };

const ADVICE: Readonly<Partial<Record<StrategyKey, Advice>>> = {
  keepJokers: {
    better: 'keep a joker unless playing it gets at least two more tiles down.',
    same: 'keeping a joker back made no real difference.',
    worse: 'don’t hoard jokers: play one whenever it gets an extra tile down.',
  },
  holdBack: {
    better: 'keep tiles that fit straight onto the table for later, and play one when you’d otherwise draw.',
    same: 'holding back tiles that fit straight onto the table made no real difference.',
    worse: 'don’t hold back tiles that fit straight onto the table: get them down now.',
  },
  oneAtATime: {
    better: 'playing one easy tile a turn beat emptying your rack fast.',
    same: 'playing one easy tile a turn made no real difference.',
    worse: 'playing one easy tile a turn is too slow: play everything you can.',
  },
  smallMeld: {
    better: 'make your initial meld with as few tiles as you can, and keep the rest.',
    same: 'the size of your initial meld made no real difference.',
    worse: 'put down as much as you can with your initial meld.',
  },
  simple: {
    better: 'surprisingly, never rearranging did better.',
    same: 'rearranging the table made no real difference.',
    worse: 'rearrange the table: a player who only adds to the ends of sets hardly ever wins.',
  },
  patient: {
    better: 'all the holding back together beats playing the most: the gains add up.',
    same: 'all the holding back together made no real difference.',
    worse: 'all the holding back together is too slow.',
  },
  steady: {
    better: 'going slow pays: after a small meld, one tile a turn while you can, then out in one go.',
    same: 'one tile a turn made no real difference.',
    worse: 'one tile a turn is too slow here: play more each turn.',
  },
};

function HoldBackSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const fair = 1 / players;
  const rows = rateRows(strategyRows(players, 'most', stats));
  const max = axisMax(rows.map((r) => r.rate + 1.96 * r.se));
  const verdicts = STRATEGIES.filter((s) => s.key !== 'most' && ADVICE[s.key]).flatMap((s) => {
    const v = verdictOf(s.key, players);
    return v ? [{ s, v }] : [];
  });
  const best = rows.reduce((a, b) => (b.rate > a.rate ? b : a));
  const most = rows.find((r) => r.key === 'most')!;
  const games = rows.find((r) => r.key !== 'most')?.games ?? 0;
  return (
    <Section id="holdback">
      <p>
        {best.key === 'most'
          ? <>With {players} players, <strong>yes</strong>: no way of holding back beat playing the most you can every turn.</>
          : <>With {players} players, <strong>not always</strong>. The best strategy, <strong>{best.name.toLowerCase()}</strong>, won {pct(best.rate)} of games, against {pct(most.rate)} for playing the most every turn.</>}
      </p>
      <p class="small">
        Each strategy played {games.toLocaleString('en-US')} games against computer players that get as many tiles down as they can every turn, sitting in every seat in turn.
        Every strategy goes out the moment it can. A strategy no better or worse than the others would win a fair share: 1 game in {players} ({pct(fair)}).
      </p>
      <WinRateBars rows={rows} label={`Win rates of each strategy in ${players}-player games`} baseline={fair} max={max} column="Strategy"
        intro={`The line is a fair share (${pct(fair)}). Bars to its right won more often. Tap a bar for what the strategy does.`} />
      <ul class="tight-list small">
        {verdicts.map(({ s, v }) => (
          <li key={s.key}>
            <strong>{s.name}</strong> ({pct(v.mine.winRate)}): {ADVICE[s.key]![v.verdict]}
          </li>
        ))}
      </ul>
      <h3>Why holding back works</h3>
      <ul class="tight-list small">
        <li>A tile you keep is a move for a later turn, so you won’t have to draw then.</li>
        <li>Everything you put down is something the other players can rearrange and build on. With more players, more of them get to use it before your next turn, so patience pays more the more players there are.</li>
        <li>A joker you put down becomes anyone’s: it can be moved around the table, though never back to a rack.</li>
        <li>You still have to go out: the patient strategies play everything the moment that empties their rack, which a well-stocked table makes likely.</li>
      </ul>
      <p class="tiny muted">
        “No real difference” means within about two standard errors, which is about what chance alone gives. The whiskers show 95% ranges.
        The Expert computer and the hints use the best strategy for the number of players.
      </p>
    </Section>
  );
}

const VERDICT_WORDS = { better: 'won more', same: 'made no real difference', worse: 'won less' } as const;

function RaceSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const pairs = (['patient', 'steady'] as const).flatMap((base) => {
    const race = `${base}Race`;
    const b = strategyResult(base, players, 'most', stats);
    const r = strategyResult(race, players, 'most', stats);
    return b && r ? [{ base, race, b, r, verdict: compare(r, b) }] : [];
  });
  if (pairs.length === 0) {
    return <Section id="race"><p class="small muted">These results aren’t in the statistics yet.</p></Section>;
  }
  const rows = strategyRows(players, 'most', stats);
  const best = rows.reduce((a, b) => (b.winRate > a.winRate ? b : a));
  const helped = pairs.filter((p) => p.verdict === 'better');
  return (
    <Section id="race">
      <p>
        {RACING.has(best.key)
          ? <>With {players} players, <strong>yes</strong>: {nameOf(best.key).toLowerCase()} won the most of any strategy.</>
          : helped.length === 0
            ? <>With {players} players, <strong>no</strong>. Holding back still paid even when another player was down to their last {RACE_AT} tiles.</>
            : <>With {players} players, <strong>not by enough to matter</strong>. Racing helped {helped.map((p) => nameOf(p.base).toLowerCase()).join(' and ')}, but {nameOf(best.key).toLowerCase()} without racing still won the most.</>}
      </p>
      <p class="small">
        Racing here means playing it slow until any other player has {RACE_AT} tiles or fewer, then playing the most you can every turn.
        Against players who play the most:
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Strategy</th><th>Slow all game</th><th>Then racing</th></tr></thead>
          <tbody>
            {pairs.map((p) => (
              <tr key={p.base}>
                <td>{nameOf(p.base)}</td>
                <td>{pct(p.b.winRate)}</td>
                <td>{pct(p.r.winRate)} ({VERDICT_WORDS[p.verdict]})</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="small">
        {players === 4
          ? 'In a separate test, racing sooner, from 3 to 6 tiles left, did even worse: the sooner the switch, the more it cost.'
          : 'In a separate test, racing sooner, from 3 to 6 tiles left, made little difference either way.'}
        {' '}A likely reason: whatever you put down gives the player who is nearly out more sets to finish on, and you rarely get all the way out before them anyway.
      </p>
    </Section>
  );
}

function SlowTableSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const opponents = holdBackOpponents(players, stats);
  const rows = opponents ? rateRows(strategyRows(players, opponents, stats)) : [];
  if (!opponents || rows.length === 0) {
    return <Section id="slow"><p class="small muted">These results aren’t in the statistics yet.</p></Section>;
  }
  const fair = 1 / players;
  const best = rows.reduce((a, b) => (b.rate > a.rate ? b : a));
  const most = rows.find((r) => r.key === 'most');
  const sameAgainstMost = strategyResult(best.key, players, 'most', stats);
  const slowFacts = tableFacts(players, opponents, stats);
  const mostFacts = tableFacts(players, 'most', stats);
  const name = nameOf(opponents).toLowerCase();
  return (
    <Section id="slow">
      <p>
        The results above are against players who play the most they can. Here the other {players - 1 === 1 ? 'player plays' : `${players - 1} players play`}{' '}
        <strong>{name}</strong>, the strategy that beat them.{' '}
        {best.key === 'most'
          ? <>Then <strong>playing the most</strong> did best ({pct(best.rate)}).</>
          : <>The best answer was <strong>{best.name.toLowerCase()}</strong>, winning {pct(best.rate)}{most ? <>, against {pct(most.rate)} for playing the most</> : null}.</>}
        {sameAgainstMost && best.key !== 'most' ? <> Against players who play the most, it won {pct(sameAgainstMost.winRate)}.</> : null}
      </p>
      <WinRateBars rows={rows} label={`Win rates against ${name} players, ${players} players`} baseline={fair}
        max={axisMax(rows.map((r) => r.rate + 1.96 * r.se))} column="Strategy"
        intro={`Against ${players - 1} ${name} player${players === 2 ? '' : 's'}. The line is a fair share (${pct(fair)}). Tap a bar for what the strategy does.`} />
      {slowFacts && mostFacts ? (
        <p class="small">
          When everyone plays {name}, a {players}-player game lasts {slowFacts.rounds.toFixed(1)} rounds on average, against {mostFacts.rounds.toFixed(1)} when everyone plays the most.
        </p>
      ) : null}
      <p class="tiny muted">Real players are somewhere in between: most people play most of what they can, and some hold back.</p>
    </Section>
  );
}

// ---------- the opening rack ----------

function MeldSection({ stats, meldPoints }: { stats: RummikubStats; meldPoints: number }) {
  const { openings } = stats;
  const buckets = openings.pointsHistogram;
  const last = buckets.length - 1;
  // The share of racks whose sets reach your meld points, from the 5-point buckets (exact when it's a multiple of 5).
  const yours = meldPoints % 5 === 0 ? buckets.slice(meldPoints / 5).reduce((a, b) => a + b, 0) : null;
  return (
    <Section id="meld">
      <p>
        A freshly dealt rack of 14 can make a {HOUSE_RULES.meldPoints}-point initial meld <strong>{percent(openings.canMeld)}</strong> of the time.
        That’s the chance of melding on your very first turn.
        {meldPoints !== HOUSE_RULES.meldPoints && yours !== null ? <> With your {meldPoints}-point meld, it’s {percent(yours)}.</> : null}
      </p>
      <p class="small muted">The most points each rack’s own sets add up to, out of {openings.racks.toLocaleString('en-US')} deals:</p>
      <DistributionChart distribution={buckets} unit="racks" label="Best initial meld points on a fresh rack" column="Points"
        valueLabel={(v) => (v === last ? `${v * 5} or more points` : `${v * 5}–${v * 5 + 4} points`)}
        tickLabel={(v) => (v % 2 === 0 ? String(v * 5) : '')} />
      <p class="tiny muted">Bars from {HOUSE_RULES.meldPoints} up can meld straight away. A joker counts as the tile it stands for.</p>
    </Section>
  );
}

const SEAT_NAMES = ['1st', '2nd', '3rd', '4th'];

function DealtSection({ stats, players, playAfterMeld }: { stats: RummikubStats; players: number; playAfterMeld: boolean }) {
  const goOut = stats.openings.canGoOut;
  const first = firstTurnFacts(players, stats);
  if (goOut === undefined) {
    return <Section id="dealt"><p class="small muted">These results aren’t in the statistics yet.</p></Section>;
  }
  return (
    <Section id="dealt">
      <p>
        <strong>Almost never.</strong> About <strong>{oneIn(goOut)}</strong> freshly dealt racks can go down all at once: every tile in a set, worth at least {HOUSE_RULES.meldPoints} points.
        That’s the only way to win on your first turn when you go first.
      </p>
      {first ? (
        <>
          <p class="small">
            Players after you have a little more help: once their meld is down, they can add tiles to the sets already on the table, on the same turn.
            In {first.deals.toLocaleString('en-US')} deals with {players} players where everyone played the most they could, someone went out on their first turn in{' '}
            <strong>{oneIn(first.outRate)}</strong> games.
          </p>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Plays</th><th>Out on their first turn</th></tr></thead>
              <tbody>
                {first.bySeat.map((p, seat) => (
                  // Going first, only a rack that goes down all at once wins: the 20 million racks above measure that best.
                  <tr key={seat}><td>{SEAT_NAMES[seat]}</td><td>{oneIn(seat === 0 ? goOut : p)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      {playAfterMeld ? null : (
        <p class="tiny muted">At your table nothing else goes down on the turn of your meld, so only the racks that go down all at once count.</p>
      )}
    </Section>
  );
}

function BeatenSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const facts = tableFacts(players, 'most', stats);
  const opponents = holdBackOpponents(players, stats);
  const slow = opponents ? tableFacts(players, opponents, stats) : undefined;
  if (facts?.neverMeldedRate === undefined) {
    return <Section id="beaten"><p class="small muted">These results aren’t in the statistics yet.</p></Section>;
  }
  return (
    <Section id="beaten">
      <p>
        {facts.neverMeldedRate < 0.01 ? <>Rarely with {players} players. </> : <>Yes, with {players} players it happens. </>}
        When everyone plays the most they can, <strong>{share(facts.neverMeldedRate)}</strong> of players ({oneIn(facts.neverMeldedRate)}) still hadn’t made their initial meld when someone else went out.
        {facts.neverMeldedSlowStartRate !== undefined
          ? <> If your opening rack can’t meld, which is about half of them, it’s <strong>{share(facts.neverMeldedSlowStartRate)}</strong>.</>
          : null}
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Players</th><th>Never melded</th><th>…if the opening rack couldn’t meld</th></tr></thead>
          <tbody>
            {PLAYER_COUNTS.map((n) => {
              const t = tableFacts(n, 'most', stats);
              return t?.neverMeldedRate === undefined ? null : (
                <tr key={n} class={n === players ? 'chosen' : ''}>
                  <td>{n}</td>
                  <td>{share(t.neverMeldedRate)}</td>
                  <td>{t.neverMeldedSlowStartRate === undefined ? '–' : share(t.neverMeldedSlowStartRate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="small">
        With more players the table fills faster, so games end sooner and a slow start is more often fatal.
        {slow?.neverMeldedRate !== undefined && opponents
          ? slow.neverMeldedRate > 0
            ? <> When everyone plays {nameOf(opponents).toLowerCase()}, games last longer and it’s {share(slow.neverMeldedRate)} of players.</>
            : <> When everyone plays {nameOf(opponents).toLowerCase()}, games last longer and it never happened.</>
          : null}
      </p>
    </Section>
  );
}

function MeldedSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const rounds = [1, 2, 3, 4, 5, 6, 8, 10];
  const tables = PLAYER_COUNTS.flatMap((n) => tableFacts(n, 'most', stats) ?? []);
  return (
    <Section id="melded">
      <p class="small">
        Share of players who have made their initial meld by the end of each round (a round is one turn each), when everyone plays the most they can.
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>By round</th>{tables.map((t) => <th key={t.players}>{t.players} players</th>)}</tr></thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r} class={r === 3 ? 'chosen' : ''}>
                <td>{r}</td>
                {tables.map((t) => <td key={t.players}>{percent(t.meldedBy[r] ?? t.meldedBy[t.meldedBy.length - 1])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="tiny muted">
        With {players} players, {percent(tableFacts(players, 'most', stats)!.meldedBy[1])} meld on their first turn.
        Until you meld you can only draw, so a slow meld is the most common way to fall behind.
      </p>
    </Section>
  );
}

// ---------- the pool and game length ----------

function PoolSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const opponents = holdBackOpponents(players, stats);
  const rows = PLAYER_COUNTS.map((n) => {
    const theirs = holdBackOpponents(n, stats);
    return { n, most: tableFacts(n, 'most', stats), slow: theirs ? tableFacts(n, theirs, stats) : undefined };
  });
  const mine = rows.find((r) => r.n === players)!;
  if (mine.most?.poolOutRate === undefined) {
    return <Section id="pool"><p class="small muted">These results aren’t in the statistics yet.</p></Section>;
  }
  const pool = 106 - 14 * players;
  const { most, slow } = mine;
  const poolOut = most.poolOutRate ?? 0;
  const games = most.games.toLocaleString('en-US');
  return (
    <Section id="pool">
      <p>
        {poolOut > 0
          ? <><strong>It can, but it’s rare.</strong> With {players} players the pool starts with {pool} tiles.
            When everyone plays the most they can, it ran out in <strong>{share(poolOut)}</strong> of games ({oneIn(poolOut)})
            {most.blockedRate > 0 ? <>, and {share(most.blockedRate)} ({oneIn(most.blockedRate)}) ended with nobody able to go out</> : null}.</>
          : <><strong>It can, but it never did</strong> in {games} simulated {players}-player games where everyone played the most they could. The pool starts with {pool} tiles.</>}
        {slow?.poolOutRate !== undefined && opponents
          ? slow.poolOutRate > 0
            ? <> When everyone plays {nameOf(opponents).toLowerCase()} instead, it ran out in {share(slow.poolOutRate)} ({oneIn(slow.poolOutRate)}).</>
            : <> When everyone plays {nameOf(opponents).toLowerCase()} instead, it never did either.</>
          : null}
      </p>
      <p class="small">
        Once the pool is empty, a player who can’t play passes. Someone often still goes out later; if nobody can play at all, the game ends and the lowest rack total wins.
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Players</th><th>Pool ran out</th><th>Nobody could go out</th><th>Pool ran out, everyone holding back</th></tr></thead>
          <tbody>
            {rows.map((r) => (r.most?.poolOutRate === undefined ? null : (
              <tr key={r.n} class={r.n === players ? 'chosen' : ''}>
                <td>{r.n}</td>
                <td>{shareOrNever(r.most.poolOutRate)}</td>
                <td>{shareOrNever(r.most.blockedRate)}</td>
                <td>{r.slow?.poolOutRate === undefined ? '–' : shareOrNever(r.slow.poolOutRate)}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      <p class="tiny muted">“Everyone holding back” plays the strategy that won for that number of players.</p>
    </Section>
  );
}

function LengthSection({ stats, facts }: { stats: RummikubStats; facts: TableFacts }) {
  const hist = facts.roundsHistogram;
  const opponents = holdBackOpponents(facts.players, stats);
  const slow = opponents ? tableFacts(facts.players, opponents, stats) : undefined;
  return (
    <Section id="length">
      <p>
        With {facts.players} players, a game lasts <strong>{facts.rounds.toFixed(1)} rounds</strong> on average
        (a round is one turn each), when everyone plays the most they can.
        {slow && opponents ? <> When everyone plays {nameOf(opponents).toLowerCase()}, it’s {slow.rounds.toFixed(1)} rounds.</> : null}
      </p>
      <DistributionChart distribution={hist} unit="games" label={`Rounds in a ${facts.players}-player game`} column="Rounds"
        valueLabel={(v) => (v === hist.length - 1 ? `${v} rounds or more` : `${v} round${v === 1 ? '' : 's'}`)} />
      <p class="tiny muted">Between computer players that play the most they can every turn.</p>
    </Section>
  );
}

function FirstSection({ facts }: { facts: TableFacts }) {
  const fair = 1 / facts.players;
  const diff = facts.firstPlayerWinRate - fair;
  const real = Math.abs(diff) > 2 * facts.firstPlayerSe;
  return (
    <Section id="first">
      <p>
        The player who goes first wins <strong>{pct(facts.firstPlayerWinRate)}</strong> of {facts.players}-player games, against a fair share of {pct(fair)}.
        {real ? (diff > 0 ? ' Going first is a real edge: you get a turn more than some players.' : ' Going first is a slight disadvantage here.') : ' That’s within chance: going first barely matters.'}
      </p>
    </Section>
  );
}

const JOKER_NAMES = ['No joker', 'One joker', 'Both jokers'];

function JokerSection({ facts }: { facts: TableFacts }) {
  const fair = 1 / facts.players;
  const rows = facts.jokerWinRate.map((rate, j) => {
    const n = facts.jokerPlayers[j];
    return { key: String(j), name: JOKER_NAMES[j], rate, se: n ? Math.sqrt((rate * (1 - rate)) / n) : 0, note: `${n.toLocaleString('en-US')} players were dealt this` };
  }).filter((_, j) => facts.jokerPlayers[j] > 0);
  return (
    <Section id="jokers">
      <p class="small">How often players won by the number of jokers in the 14 tiles they were dealt, in {facts.players}-player games.</p>
      <WinRateBars rows={rows} label={`Win rate by jokers dealt, ${facts.players} players`} baseline={fair} column="Dealt"
        max={axisMax(rows.map((r) => r.rate + 1.96 * r.se))}
        intro={`The line is a fair share (${pct(fair)}). Tap a bar for details.`} />
      <p class="tiny muted">Jokers drawn later aren’t counted here, only the ones in the opening rack.</p>
    </Section>
  );
}

function HowSection({ stats }: { stats: RummikubStats }) {
  const firstDeals = (stats.firstTurns ?? []).reduce((t, f) => t + f.deals, 0);
  return (
    <Section id="how">
      <ul class="tight-list small">
        <li>
          Every game follows the house rules on the Rules page: a {HOUSE_RULES.meldPoints}-point initial meld from your own tiles, then any rearranging
          (on the same turn too), jokers that move freely, and no scoring.
        </li>
        <li>The computer players find the play that gets the most tiles down exactly, rearranging the whole table if needed.</li>
        <li>Each strategy took every seat equally often: once against players that play the most they can, and again against players that hold back.</li>
        <li>
          {gamesPlayed(stats).toLocaleString('en-US')} games{firstDeals ? `, the first round of ${firstDeals.toLocaleString('en-US')} more deals` : ''} and{' '}
          {stats.openings.racks.toLocaleString('en-US')} opening racks, generated {stats.generated}.
        </li>
      </ul>
      <TableView summary="All strategy results">
        <table class="data-table">
          <thead><tr><th>Strategy</th><th>Against</th><th>Players</th><th>Games</th><th>Wins</th></tr></thead>
          <tbody>
            {stats.strategies.map((s) => (
              <tr key={`${s.key}-${s.players}-${s.opponents ?? 'most'}`}>
                <td>{nameOf(s.key)}</td>
                <td>{nameOf(s.opponents ?? 'most')}</td>
                <td>{s.players}</td>
                <td>{s.games.toLocaleString('en-US')}</td>
                <td>{pct(s.winRate)} ± {(1.96 * s.se * 100).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </Section>
  );
}
