// What simulated games say about Rummikub strategy, without scoring: the first to go out wins.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useSettings } from '../../../app/settings.ts';
import { DistributionChart, TableView, WinRateBars } from '../../../cribbage/ui/components/charts.tsx';
import { Segmented, percent } from '../../../cribbage/ui/components/controls.tsx';
import { STRATEGIES, type StrategyKey } from '../../ai/bots.ts';
import { RUMMIKUB_STATS } from '../../data/simulationStats.ts';
import type { RummikubStats, TableFacts } from '../../data/statsTypes.ts';
import { MELD_POINTS } from '../../solver/meld.ts';
import { pct, verdictOf } from '../components/StrategyNote.tsx';

const SECTIONS = [
  { id: 'holdback', title: 'Should you play everything you can?' },
  { id: 'meld', title: 'Can you meld straight away?' },
  { id: 'melded', title: 'When players make their meld' },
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

/** A sensible right end for a win-rate axis: just past the largest interval, in steps of 10%. */
function axisMax(values: readonly number[]): number {
  return Math.min(1, Math.ceil((Math.max(...values) + 0.02) * 10) / 10);
}

export function LearnPage() {
  const [settings] = useSettings();
  const [players, setPlayers] = useState(settings.rummikubPlayers);
  const stats = RUMMIKUB_STATS;
  if (!stats) {
    return <p class="notice warn">The simulation statistics haven’t been generated yet (run <code>npm run build:rummikub-stats</code>).</p>;
  }
  const facts = stats.tables.find((t) => t.players === players)!;
  return (
    <div class="stack">
      <p class="muted">
        What {gamesPlayed(stats).toLocaleString('en-US')} simulated games between computer players say about playing well. No scoring: the first player to empty their rack wins.
      </p>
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
      <MeldSection stats={stats} />
      <MeldedSection stats={stats} players={players} />
      <LengthSection facts={facts} />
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

const ADVICE: Readonly<Record<Exclude<StrategyKey, 'most'>, Advice>> = {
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
    worse: 'one tile a turn is too slow: you need to race.',
  },
};

function HoldBackSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const fair = 1 / players;
  // (Strategies without results, if the statistics are older than the strategy list, are left out.)
  const rows = STRATEGIES.flatMap((s) => {
    const r = stats.strategies.find((x) => x.key === s.key && x.players === players);
    return r ? [{ key: s.key, name: s.name, rate: r.winRate, se: r.se, note: s.description, games: r.games }] : [];
  });
  const max = axisMax(rows.map((r) => r.rate + 1.96 * r.se));
  const verdicts = STRATEGIES.filter((s) => s.key !== 'most').flatMap((s) => {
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
            <strong>{s.name}</strong> ({pct(v.mine.winRate)}): {ADVICE[s.key as Exclude<StrategyKey, 'most'>][v.verdict]}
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

// ---------- the opening rack ----------

function MeldSection({ stats }: { stats: RummikubStats }) {
  const { openings } = stats;
  const buckets = openings.pointsHistogram;
  const last = buckets.length - 1;
  return (
    <Section id="meld">
      <p>
        A freshly dealt rack of 14 can make a {MELD_POINTS}-point initial meld <strong>{percent(openings.canMeld)}</strong> of the time.
        That’s the chance of melding on your very first turn.
      </p>
      <p class="small muted">The most points each rack’s own sets add up to, out of {openings.racks.toLocaleString('en-US')} deals:</p>
      <DistributionChart distribution={buckets} unit="racks" label="Best initial meld points on a fresh rack" column="Points"
        valueLabel={(v) => (v === last ? `${v * 5} or more points` : `${v * 5}–${v * 5 + 4} points`)}
        tickLabel={(v) => (v % 2 === 0 ? String(v * 5) : '')} />
      <p class="tiny muted">Bars from 30 up can meld straight away. A joker counts as the tile it stands for.</p>
    </Section>
  );
}

function MeldedSection({ stats, players }: { stats: RummikubStats; players: number }) {
  const rounds = [1, 2, 3, 4, 5, 6, 8, 10];
  return (
    <Section id="melded">
      <p class="small">
        Share of players who have made their initial meld by the end of each round (a round is one turn each), when everyone plays the most they can.
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>By round</th>{stats.tables.map((t) => <th key={t.players}>{t.players} players</th>)}</tr></thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r} class={r === 3 ? 'chosen' : ''}>
                <td>{r}</td>
                {stats.tables.map((t) => <td key={t.players}>{percent(t.meldedBy[r] ?? t.meldedBy[t.meldedBy.length - 1])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="tiny muted">
        With {players} players, {percent(stats.tables.find((t) => t.players === players)!.meldedBy[1])} meld on their first turn.
        Until you meld you can only draw, so a slow meld is the most common way to fall behind.
      </p>
    </Section>
  );
}

// ---------- game length ----------

function LengthSection({ facts }: { facts: TableFacts }) {
  const hist = facts.roundsHistogram;
  return (
    <Section id="length">
      <p>
        With {facts.players} players, a game lasts <strong>{facts.rounds.toFixed(1)} rounds</strong> on average
        (a round is one turn each). In {percent(facts.blockedRate)} of games the pool runs out before anyone goes out.
      </p>
      <DistributionChart distribution={hist} unit="games" label={`Rounds in a ${facts.players}-player game`} column="Rounds"
        valueLabel={(v) => `${v} round${v === 1 ? '' : 's'}`} />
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
  return (
    <Section id="how">
      <ul class="tight-list small">
        <li>Every game follows the rules on the Rules page: a {MELD_POINTS}-point initial meld from your own tiles, then any rearranging, with no scoring.</li>
        <li>The computer players find the play that gets the most tiles down exactly, rearranging the whole table if needed.</li>
        <li>Each strategy took every seat equally often, against players that play the most they can.</li>
        <li>{gamesPlayed(stats).toLocaleString('en-US')} games and {stats.openings.racks.toLocaleString('en-US')} opening racks, generated {stats.generated}.</li>
      </ul>
      <TableView summary="All strategy results">
        <table class="data-table">
          <thead><tr><th>Strategy</th><th>Players</th><th>Games</th><th>Wins</th></tr></thead>
          <tbody>
            {stats.strategies.map((s) => (
              <tr key={`${s.key}-${s.players}`}>
                <td>{STRATEGIES.find((x) => x.key === s.key)?.name ?? s.key}</td>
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
