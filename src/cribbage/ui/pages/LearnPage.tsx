import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { href } from '../../../app/router.ts';
import { BOT_LEVELS } from '../../ai/bots.ts';
import { winProbability } from '../../ai/winProb.ts';
import { RANK_LABELS } from '../../core/cards.ts';
import { DEALER_CRIB, PONE_CRIB, TABLE_INFO } from '../../data/discardTables.ts';
import { SIM_STATS } from '../../data/simulationStats.ts';
import type { MatchStats, SimulationStats } from '../../data/statsTypes.ts';
import { Heatmap, SignedColumns, StackedBars, TableView, WinRateBars } from '../components/charts.tsx';
import { Segmented, digitsOf, percent } from '../components/controls.tsx';

const RANKS = RANK_LABELS.slice(1);
const SECTIONS = [
  { id: 'solved', title: 'Is cribbage solved?' },
  { id: 'points', title: 'Where the points come from' },
  { id: 'levels', title: 'How strong is each computer?' },
  { id: 'matters', title: 'What matters most' },
  { id: 'lead', title: 'What to lead' },
  { id: 'crib', title: 'What each throw is worth to the crib' },
  { id: 'thumb', title: 'Rules of thumb' },
  { id: 'chances', title: 'Chance of winning from any score' },
  { id: 'how', title: 'How these numbers were made' },
];

function Section({ id, children }: { id: string; children: ComponentChildren }) {
  const title = SECTIONS.find((s) => s.id === id)?.title ?? '';
  return (
    <section class="panel stack learn-section" id={`learn-${id}`} aria-labelledby={`learn-${id}-h`}>
      <h2 id={`learn-${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

export function LearnPage() {
  const stats = SIM_STATS;
  return (
    <div class="stack">
      <p class="muted">
        What “perfect play” means in cribbage, and what more than a million simulated deals between the computer players say about good play.
      </p>
      <nav class="panel learn-toc" aria-label="On this page">
        <strong class="small">On this page</strong>
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button type="button" class="link-btn" onClick={() => document.getElementById(`learn-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <Solved stats={stats} />
      {stats ? (
        <>
          <PointsSection stats={stats} />
          <LevelsSection stats={stats} />
          <MattersSection stats={stats} />
          <LeadSection stats={stats} />
        </>
      ) : (
        <p class="notice warn">The simulation statistics haven’t been generated yet (run <code>npm run build:stats</code>).</p>
      )}
      <CribSection />
      <ThumbSection stats={stats} />
      <ChancesSection stats={stats} />
      <HowSection stats={stats} />
    </div>
  );
}

// ---------- is it solved ----------

function Solved({ stats }: { stats: SimulationStats | null }) {
  const expertVsStrong = stats?.matches.find((m) => m.a === 'expert' && m.b === 'strong');
  return (
    <Section id="solved">
      <p>
        <strong>No.</strong> You can’t see your opponent’s cards or the starter, so no strategy wins every time. “Perfect play” means
        the choice that does best on average. Each decision can be worked out very precisely, though:
      </p>
      <ul class="tight-list">
        <li>
          <strong>Throwing:</strong> your hand’s value is exact, because there are only 46 possible starters. The crib also depends on
          what your opponent throws, so its value comes from simulations.
        </li>
        <li>
          <strong>Pegging:</strong> with every card known, pegging can be solved to the end of the hand. You don’t know their cards,
          so the Expert tries hundreds of guesses at their hand (using what they’ve played and thrown) and solves each one.
        </li>
        <li>
          <strong>The score matters:</strong> what counts is winning, not points. Near 121 the best play changes: hold back a risky
          card, or take a small sure score. Close to the end, the advice in this app switches to “best chance to win”.
        </li>
        <li>
          <strong>It depends on your opponent:</strong> these tools assume a sensible opponent. Against someone with habits (always
          throwing 5s, never leading low), you can do better by exploiting them. Against strong players, small edges add up
          {expertVsStrong ? <>: the Expert beats the Strong computer {percent(expertVsStrong.winRateA)} of the time</> : null}.
        </li>
      </ul>
    </Section>
  );
}

// ---------- points per deal ----------

function PointsSection({ stats }: { stats: SimulationStats }) {
  const s = stats.strategies.find((x) => x.key === 'strong');
  const fd = stats.matches.find((m) => m.a === 'strong' && m.b === 'strong');
  if (!s) return null;
  const pone = s.poneHand.mean + s.ponePeg.mean;
  const dealer = s.dealerHand.mean + s.crib.mean + s.dealerPeg.mean + s.heels.mean;
  return (
    <Section id="points">
      <p>
        One deal between two Strong players: the dealer averages <strong>{dealer.toFixed(1)}</strong> points, the non-dealer{' '}
        <strong>{pone.toFixed(1)}</strong>. The crib is most of the difference, and the dealer also pegs more, since they play second.
      </p>
      <StackedBars
        label="Average points per deal for the non-dealer and the dealer, by source"
        unit="points"
        parts={[
          { key: 'hand', name: 'Hand', slot: 1 },
          { key: 'crib', name: 'Crib', slot: 2 },
          { key: 'peg', name: 'Pegging', slot: 3 },
          { key: 'heels', name: 'His heels', slot: 4 },
        ]}
        bars={[
          { name: 'Non-dealer', values: { hand: s.poneHand.mean, peg: s.ponePeg.mean } },
          { name: 'Dealer', values: { hand: s.dealerHand.mean, crib: s.crib.mean, peg: s.dealerPeg.mean, heels: s.heels.mean } },
        ]}
      />
      <p class="small">
        The deal alternates, so this evens out over a game, except that the first dealer tends to get one extra crib. That’s why the
        first dealer wins {fd ? percent(fd.firstDealerWinRate) : 'about 56%'} of games between equal players.
      </p>
    </Section>
  );
}

// ---------- computer levels ----------

function winRate(matches: readonly MatchStats[], a: string, b: string): number | null {
  const m = matches.find((x) => x.a === a && x.b === b);
  if (m) return m.winRateA;
  const r = matches.find((x) => x.a === b && x.b === a);
  return r ? 1 - r.winRateA : null;
}

function LevelsSection({ stats }: { stats: SimulationStats }) {
  const levels = BOT_LEVELS.filter((l) => stats.strategies.some((s) => s.key === l.level));
  const rows = stats.strategies;
  return (
    <Section id="levels">
      <p>Each computer level played every other level. Read across: how often that row’s level beats the column’s.</p>
      <div class="table-scroll">
        <table class="data-table matrix">
          <thead>
            <tr><th>Wins vs →</th>{levels.map((l) => <th key={l.level}>{l.name}</th>)}</tr>
          </thead>
          <tbody>
            {levels.map((a) => (
              <tr key={a.level}>
                <td>{a.name}</td>
                {levels.map((b) => {
                  const r = winRate(stats.matches, a.level, b.level);
                  return <td key={b.level} class={a.level === b.level ? 'muted' : r !== null && r > 0.5 ? 'win' : ''}>{r === null ? '–' : percent(r, r < 0.01 || r > 0.99 ? 1 : 0)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="tiny muted">
        {stats.matches.map((m) => m.games).reduce((a, b) => a + b, 0).toLocaleString()} games in all; each result is within about ±1–2%.
        A level against itself is about 50%, as it should be.
      </p>
      <h3>Points per deal, playing itself</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>Strategy</th><th>Hand</th><th>Crib</th><th>Pegging</th><th>Per deal</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              const hand = (s.poneHand.mean + s.dealerHand.mean) / 2;
              const peg = (s.ponePeg.mean + s.dealerPeg.mean) / 2;
              const perDeal = (s.poneHand.mean + s.ponePeg.mean + s.dealerHand.mean + s.crib.mean + s.dealerPeg.mean + s.heels.mean) / 2;
              return (
                <tr key={s.key}>
                  <td>{s.name}</td><td>{hand.toFixed(2)}</td><td>{s.crib.mean.toFixed(2)}</td><td>{peg.toFixed(2)}</td><td><strong>{perDeal.toFixed(2)}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="small">
        Hand and pegging are averaged over both seats; the crib is per crib. More points doesn’t mean stronger: greedy pegging scores
        more for <em>both</em> players, and keeping the best hand while ignoring the crib feeds the other player’s crib. The win rates
        above are the real test.
      </p>
    </Section>
  );
}

// ---------- what matters ----------

function MattersSection({ stats }: { stats: SimulationStats }) {
  const discard = stats.variants.filter((v) => v.part === 'discard');
  const peg = stats.variants.filter((v) => v.part === 'peg');
  const toRows = (list: typeof discard) => list.map((v) => ({ key: v.key, name: v.name, rate: v.winRate, se: v.se, note: `${v.games.toLocaleString()} games` }));
  return (
    <Section id="matters">
      <p>
        Start from the Strong computer and change one thing. Each bar is how often that version beats the normal Strong computer, so
        50% means no better and no worse.
      </p>
      <h3>Throwing (pegging stays the same)</h3>
      <WinRateBars rows={toRows(discard)} label="Win rate against the Strong computer for each way of throwing" />
      <h3>Pegging (throwing stays the same)</h3>
      <WinRateBars rows={toRows(peg)} label="Win rate against the Strong computer for each way of pegging" />
      <p class="small">
        The biggest steps: think about every possible starter (not just what’s showing), count the crib for or against you, and in
        pegging don’t hand your opponent an easy reply. Looking ahead through the whole round is worth a few more percent.
      </p>
    </Section>
  );
}

// ---------- opening lead ----------

function LeadSection({ stats }: { stats: SimulationStats }) {
  const items = stats.leads.map((l) => ({
    key: String(l.rank),
    label: RANKS[l.rank - 1],
    value: l.edge,
    detail: `Leading a${l.rank === 1 || l.rank === 8 ? 'n' : ''} ${RANKS[l.rank - 1]}: the dealer out-pegs the non-dealer by ${(-l.edge).toFixed(2)} points on average (${l.tries.toLocaleString()} deals).`,
  }));
  const best = [...stats.leads].sort((a, b) => b.edge - a.edge)[0];
  const five = stats.leads.find((l) => l.rank === 5);
  return (
    <Section id="lead">
      <p>
        The non-dealer leads, and the dealer always comes out ahead in pegging. Each card in a hand was tried as the lead, and the hand
        played out between Strong players. Shorter bars are better leads.
      </p>
      <SignedColumns items={items} label="Pegging points for the non-dealer minus the dealer, by the rank led"
        format={(v) => v.toFixed(1)} intro="All bars are below zero: the dealer always out-pegs the non-dealer. Tap a bar." />
      <p class="small">
        Lead low: A to 4 cost the least (best: {RANKS[best.rank - 1]}). No single card can make 15 on top of them. A 5 is the worst
        lead by far{five ? ` (${five.edge.toFixed(1)})` : ''}: any ten-card makes 15 for the dealer.
      </p>
    </Section>
  );
}

// ---------- crib heatmap ----------

function CribSection() {
  const [whose, setWhose] = useState<'mine' | 'theirs'>('mine');
  const table = whose === 'mine' ? DEALER_CRIB : PONE_CRIB;
  if (!table) return null;
  const into = whose === 'mine' ? 'your' : 'their';
  return (
    <Section id="crib">
      <p>
        Average crib points by the two cards you throw, with your opponent throwing sensibly too. Into your own crib, high is good;
        into theirs, look for low.
      </p>
      <Segmented label="Whose crib" value={whose} onChange={setWhose}
        options={[{ value: 'mine', label: 'Your crib (you dealt)' }, { value: 'theirs', label: 'Their crib' }]} />
      <Heatmap values={table} labels={RANKS} label={`Expected crib points by the two ranks thrown into ${into} crib`}
        describe={(r, c, v) => `${RANKS[r]} and ${RANKS[c]} into ${into} crib: ${v.toFixed(2)} points on average.`} />
      <TableView>
        <table class="data-table heat-table">
          <thead><tr><th></th>{RANKS.map((r) => <th key={r}>{r}</th>)}</tr></thead>
          <tbody>
            {RANKS.map((r, i) => (
              <tr key={r}><td><strong>{r}</strong></td>{RANKS.map((_, j) => <td key={j}>{table[i * 13 + j].toFixed(1)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </TableView>
      <p class="small">
        Their crib scores more than yours for the same two cards: you throw your best crib cards to your own crib, and your worst to
        theirs, and so do they.
      </p>
    </Section>
  );
}

// ---------- rules of thumb ----------

function ThumbSection({ stats }: { stats: SimulationStats | null }) {
  const ss = stats?.matches.find((m) => m.a === 'strong' && m.b === 'strong');
  return (
    <Section id="thumb">
      <ol class="tight-list">
        <li><strong>Your crib:</strong> throw 5s, pairs and touching cards (2-3, 7-8, 5-6). A pair of 5s is worth almost 9 points.</li>
        <li><strong>Their crib:</strong> never give them a 5 if you can help it. Throw cards far apart, ideally high: K-10, K-9, Q-9 and K-6 are the safest.</li>
        <li><strong>Hand first, mostly:</strong> keep the four cards with the best average over every starter, then let the crib break ties and near-ties.</li>
        <li><strong>Lead:</strong> a card below 5 (a 4 or a 3 is classic). Leading from a pair is fine: if they pair you, you can make three of a kind.</li>
        <li><strong>Pegging:</strong> take points now unless the card sets up a bigger reply. Avoid leaving the count at 5 or 21, where one ten-card scores.</li>
        <li><strong>Near the end:</strong> play to win, not for points. Use the win chances below to see whether to play safe or take risks.</li>
        {ss ? <li><strong>Skunks:</strong> between equal players about {percent(ss.skunkRate)} of games end in a skunk; double skunks are very rare.</li> : null}
      </ol>
      <p class="small">Want to practice these? Try the <a href={href('/train')}>trainer</a>.</p>
    </Section>
  );
}

// ---------- win chance calculator ----------

function ChancesSection({ stats }: { stats: SimulationStats | null }) {
  const [mine, setMine] = useState('90');
  const [theirs, setTheirs] = useState('100');
  const [dealer, setDealer] = useState<'me' | 'them'>('me');
  const clamp = (v: string) => Math.max(0, Math.min(120, Number(v) || 0));
  const p = winProbability(clamp(mine), clamp(theirs), dealer === 'me');
  const start = winProbability(0, 0, true);
  const late = winProbability(100, 100, true);
  // How many points the non-dealer would need to be ahead at the start to be as likely to win as the dealer.
  let headStart = 0;
  while (headStart < 30 && winProbability(headStart, 0, false) < start) headStart++;
  const ss = stats?.matches.find((m) => m.a === 'strong' && m.b === 'strong');
  return (
    <Section id="chances">
      <p class="small">Between two strong players, at the start of a deal. The score tracker uses the same numbers.</p>
      <div class="row">
        <label class="field"><span>Your score</span>
          <input class="input num-input" type="text" inputMode="numeric" pattern="[0-9]*" value={mine}
            onInput={(e) => setMine(digitsOf(e.currentTarget, 3, 120))} />
        </label>
        <label class="field"><span>Their score</span>
          <input class="input num-input" type="text" inputMode="numeric" pattern="[0-9]*" value={theirs}
            onInput={(e) => setTheirs(digitsOf(e.currentTarget, 3, 120))} />
        </label>
      </div>
      <Segmented label="Who deals next" value={dealer} onChange={setDealer}
        options={[{ value: 'me', label: 'I deal next' }, { value: 'them', label: 'They deal next' }]} />
      <div class="stack tight" aria-live="polite">
        <div class="row between"><span>You win</span><strong style={{ fontSize: '1.3rem' }}>{percent(p, 1)}</strong></div>
        <div class="meter" aria-hidden="true"><div style={{ width: `${p * 100}%`, background: 'var(--accent)' }} /></div>
      </div>
      <p class="small">
        At 0–0 the dealer wins {percent(start)}{ss ? ` (in the simulated games: ${percent(ss.firstDealerWinRate)})` : ''}, about the
        same as a {headStart}-point head start. Near the end the deal matters far more: at 100–100 the dealer wins {percent(late)},
        because they count hand and crib this deal and get to peg second.
      </p>
    </Section>
  );
}

// ---------- methodology ----------

function HowSection({ stats }: { stats: SimulationStats | null }) {
  const leadTries = stats ? stats.leads.reduce((s, l) => s + l.tries, 0) : 0;
  const deals = stats ? stats.strategies.reduce((s, x) => s + x.deals, 0) : 0;
  const games = stats ? [...stats.matches, ...stats.variants].reduce((s, x) => s + x.games, 0) : 0;
  return (
    <Section id="how">
      <ul class="tight-list small">
        <li><strong>Hand values</strong> are exact: every one of the 46 possible starters is counted.</li>
        <li>
          <strong>Crib values</strong>: {TABLE_INFO.cribSamplesPerPair.toLocaleString()} simulated cribs for each pair of ranks, with the
          other two cards thrown by the Strong computer from a random hand.
        </li>
        <li>
          <strong>Pegging edge</strong> of each kept hand: {TABLE_INFO.pegSamplesPerKeep.toLocaleString()} simulated pegging rounds per
          hand, against sensible opposing hands, both sides playing perfectly with all cards known.
        </li>
        {stats ? (
          <>
            <li><strong>Points per deal</strong>: {deals.toLocaleString()} deals in all.</li>
            <li><strong>Win rates</strong>: {games.toLocaleString()} full games to 121, alternating who deals first.</li>
            <li><strong>Opening leads</strong>: {leadTries.toLocaleString()} leads, each hand played out once per different card it could lead.</li>
          </>
        ) : null}
        <li>
          <strong>Win chances</strong> come from the point distributions of 400,000 simulated deals, solved exactly for every score.
          They treat pegging, hand and crib as independent, which is close but not exact.
        </li>
      </ul>
      <p class="tiny muted">
        Generated {stats?.generated ?? TABLE_INFO.generated}. Rules: two players, 121 points, skunk below 91, double skunk below 61, muggins
        optional.{' '}
        <a href="https://github.com/carterkowel/boardgameHelper/blob/main/docs/cribbage-rules.md" target="_blank" rel="noreferrer">Full rules</a>
      </p>
    </Section>
  );
}
