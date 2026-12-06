// Builds src/cribbage/data/simulationStats.ts, the numbers behind the Learn page:
//  - average points per deal for each strategy playing itself,
//  - every skill level against every other in full games to 121,
//  - what each part of strategy is worth (one part swapped out, against the Strong baseline),
//  - which opening lead is best.
// Run with: npm run build:stats   (about 7 minutes on 12 cores)
import { writeFileSync } from 'node:fs';
import { type BotSpec, LEVEL_SPECS } from '../src/cribbage/ai/bots.ts';
import type { LeadStats, MatchStats, SimulationStats, StrategyDealStats, VariantStats } from '../src/cribbage/data/statsTypes.ts';
import { runPool, seedOf } from './lib/pool.ts';
import type { DealsResult, GamesResult, Job, LeadsResult } from './lib/simWorker.ts';

const workerUrl = new URL('./lib/simWorker.ts', import.meta.url);
const QUICK = process.argv.includes('--quick'); // tiny run, to check the script works
const scale = (n: number) => (QUICK ? Math.max(20, Math.round(n / 200)) : n);

interface Named { key: string; name: string; spec: BotSpec }
const LEVELS: Named[] = [
  { key: 'beginner', name: 'Beginner', spec: LEVEL_SPECS.beginner },
  { key: 'casual', name: 'Casual', spec: LEVEL_SPECS.casual },
  { key: 'strong', name: 'Strong', spec: LEVEL_SPECS.strong },
  { key: 'expert', name: 'Expert', spec: LEVEL_SPECS.expert },
];
const BASELINE = LEVEL_SPECS.strong;

function chunks(total: number, per: number): number[] {
  const out: number[] = [];
  for (let left = total; left > 0; left -= per) out.push(Math.min(per, left));
  return out;
}

async function dealStats(): Promise<StrategyDealStats[]> {
  const who: (Named & { deals: number })[] = [
    ...LEVELS.map((l) => ({ ...l, deals: scale(l.key === 'expert' ? 20_000 : 100_000) })),
    { key: 'handOnly', name: 'Best hand, ignoring the crib', spec: { discard: 'hand', peg: 'reply', pegSamples: 40 }, deals: scale(100_000) },
  ];
  const jobs: Job[] = [];
  const owner: number[] = [];
  who.forEach((w, i) => {
    const per = w.key === 'expert' ? 500 : 5_000;
    chunks(w.deals, per).forEach((count, c) => {
      jobs.push({ type: 'deals', specs: [w.spec, w.spec], count, seed: seedOf(21, i, c) });
      owner.push(i);
    });
  });
  const results = await runPool<Job, DealsResult>(workerUrl, jobs, 'deal averages');
  return who.map((w, i) => {
    const mine = results.filter((_, j) => owner[j] === i);
    const n = mine.reduce((s, r) => s + r.deals, 0);
    const stat = (k: keyof DealsResult['sums']) => {
      const sum = mine.reduce((s, r) => s + r.sums[k], 0);
      const sq = mine.reduce((s, r) => s + r.squares[k], 0);
      const mean = sum / n;
      return { mean, se: Math.sqrt(Math.max(0, sq / n - mean * mean) / n) };
    };
    return {
      key: w.key, name: w.name, deals: n,
      poneHand: stat('poneHand'), dealerHand: stat('dealerHand'), crib: stat('crib'),
      ponePeg: stat('ponePeg'), dealerPeg: stat('dealerPeg'), heels: stat('heels'),
    };
  });
}

async function games(pairs: { a: Named; b: Named; games: number }[], label: string): Promise<MatchStats[]> {
  const jobs: Job[] = [];
  const owner: number[] = [];
  pairs.forEach((p, i) => {
    const expensive = p.a.spec.peg === 'full' || p.b.spec.peg === 'full';
    // Chunk sizes are even so the first dealer alternates fairly within each job.
    chunks(p.games, expensive ? 50 : 500).forEach((count, c) => {
      jobs.push({ type: 'games', specs: [p.a.spec, p.b.spec], count, seed: seedOf(31, i, c, label.length) });
      owner.push(i);
    });
  });
  const results = await runPool<Job, GamesResult>(workerUrl, jobs, label);
  return pairs.map((p, i) => {
    const mine = results.filter((_, j) => owner[j] === i);
    const sum = (f: (r: GamesResult) => number) => mine.reduce((s, r) => s + f(r), 0);
    const n = sum((r) => r.games);
    const winRateA = sum((r) => r.wins[0]) / n;
    return {
      a: p.a.key, b: p.b.key, games: n, winRateA, se: Math.sqrt((winRateA * (1 - winRateA)) / n),
      skunkRate: sum((r) => r.skunks[0] + r.skunks[1]) / n,
      doubleSkunkRate: sum((r) => r.doubleSkunks[0] + r.doubleSkunks[1]) / n,
      firstDealerWinRate: sum((r) => r.firstDealerWins) / n,
      averageDeals: sum((r) => r.deals) / n,
    };
  });
}

async function headToHead(): Promise<MatchStats[]> {
  const pairs: { a: Named; b: Named; games: number }[] = [];
  for (let i = 0; i < LEVELS.length; i++) {
    for (let j = i; j < LEVELS.length; j++) {
      const expert = LEVELS[i].key === 'expert' || LEVELS[j].key === 'expert';
      pairs.push({ a: LEVELS[j], b: LEVELS[i], games: scale(expert ? 2_000 : 6_000) });
    }
  }
  return games(pairs, 'head-to-head games');
}

async function variants(): Promise<VariantStats[]> {
  const base: Named = { key: 'strong', name: 'Strong', spec: BASELINE };
  const list: { part: 'discard' | 'peg'; key: string; name: string; spec: BotSpec }[] = [
    { part: 'discard', key: 'random', name: 'Throw at random', spec: { ...BASELINE, discard: 'random' } },
    { part: 'discard', key: 'showing', name: 'Keep what already scores', spec: { ...BASELINE, discard: 'showing' } },
    { part: 'discard', key: 'hand', name: 'Best expected hand (ignore the crib)', spec: { ...BASELINE, discard: 'hand' } },
    { part: 'discard', key: 'crib', name: 'Hand ± crib (Strong)', spec: BASELINE },
    { part: 'discard', key: 'full', name: 'Hand ± crib + pegging (Expert)', spec: { ...BASELINE, discard: 'full' } },
    { part: 'peg', key: 'random', name: 'Play at random', spec: { ...BASELINE, peg: 'random' } },
    { part: 'peg', key: 'greedy', name: 'Most points now', spec: { ...BASELINE, peg: 'greedy' } },
    { part: 'peg', key: 'reply', name: 'Points now minus their best reply (Strong)', spec: BASELINE },
    { part: 'peg', key: 'full', name: 'Think through the whole round (Expert)', spec: { ...BASELINE, peg: 'full', pegSamples: 200 } },
  ];
  const pairs = list.map((v) => ({
    a: { key: v.key, name: v.name, spec: v.spec }, b: base,
    games: scale(v.spec.peg === 'full' ? 3_000 : 8_000),
  }));
  const results = await games(pairs, 'strategy variants');
  return list.map((v, i) => ({ part: v.part, key: v.key, name: v.name, games: results[i].games, winRate: results[i].winRateA, se: results[i].se }));
}

async function leads(): Promise<LeadStats[]> {
  const total = scale(8_000);
  const jobs: Job[] = chunks(total, 100).map((count, c) => ({ type: 'leads', count, seed: seedOf(41, c) * 1000, pegSamples: 60 }));
  const results = await runPool<Job, LeadsResult>(workerUrl, jobs, 'opening leads');
  const out: LeadStats[] = [];
  for (let rank = 1; rank <= 13; rank++) {
    const sum = results.reduce((s, r) => s + r.sum[rank], 0);
    const tries = results.reduce((s, r) => s + r.count[rank], 0);
    // Rough standard error: pegging differences have a spread of about 3.5 points.
    out.push({ rank, edge: tries ? sum / tries : 0, se: tries ? 3.5 / Math.sqrt(tries) : 0, tries });
  }
  return out;
}

const started = Date.now();
const stats: SimulationStats = {
  generated: new Date().toLocaleDateString('en-CA'), // local date, YYYY-MM-DD
  strategies: await dealStats(),
  matches: await headToHead(),
  variants: await variants(),
  leads: await leads(),
};
if (QUICK) {
  console.log(JSON.stringify(stats, null, 1).slice(0, 3000));
  console.log('Quick run: not writing the data file.');
} else {
  const file = `// Generated by \`npm run build:stats\` (scripts/simulate-stats.ts) on ${stats.generated}. Do not edit by hand.
import type { SimulationStats } from './statsTypes.ts';

export const SIM_STATS: SimulationStats | null = ${JSON.stringify(stats, (_, v) => (typeof v === 'number' ? Number(v.toFixed(4)) : v), 1)};
`;
  writeFileSync(new URL('../src/cribbage/data/simulationStats.ts', import.meta.url), file);
  console.log(`Wrote src/cribbage/data/simulationStats.ts in ${((Date.now() - started) / 60000).toFixed(1)} min`);
}
