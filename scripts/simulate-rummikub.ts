// Builds src/rummikub/data/simulationStats.ts, the numbers behind the Rummikub Learn page:
//  - each strategy against computer players that play the most they can, with 2, 3 and 4 players,
//  - each strategy against computer players that hold back too: the strategy that won the first part,
//  - facts about games where everyone plays the same way (length, first-player edge, jokers, melding,
//    the pool running out), for a table that plays the most and one that holds back,
//  - how often someone goes out on their first turn, from the first round of many deals,
//  - how often a freshly dealt rack can make its initial meld, or go out at once.
// No scoring: a game is won by emptying your rack first. The house rules throughout (DEFAULT_RULES).
// Run with: npm run build:rummikub-stats   (add --quick for a tiny run that checks the script works)
// Each part's results are printed as one JSON line as soon as it's done.
import { writeFileSync } from 'node:fs';
import { STRATEGIES, type StrategyKey } from '../src/rummikub/ai/bots.ts';
import type { FirstTurnFacts, OpeningFacts, RummikubStats, StrategyResult, TableFacts } from '../src/rummikub/data/statsTypes.ts';
import { runPool, seedOf } from './lib/pool.ts';
import { type FirstRoundsResult, type GamesResult, type Job, MAX_ROUNDS, type OpeningsResult } from './lib/rummikubWorker.ts';

const workerUrl = new URL('./lib/rummikubWorker.ts', import.meta.url);
const QUICK = process.argv.includes('--quick');
const scale = (n: number) => (QUICK ? Math.max(20, Math.round(n / 500)) : n);
const PLAYERS = [2, 3, 4];

function chunks(total: number, per: number): number[] {
  const out: number[] = [];
  for (let left = total; left > 0; left -= per) out.push(Math.min(per, left));
  return out;
}

const sum = (rows: readonly number[][], i: number) => rows.reduce((s, r) => s + r[i], 0);
const sumArrays = (rows: readonly number[][]) => rows[0].map((_, i) => sum(rows, i));
const total = <T>(rows: readonly T[], value: (r: T) => number) => rows.reduce((t, r) => t + value(r), 0);
const log = (part: string, data: unknown) => console.log(JSON.stringify({ part, data }));

interface GamesConfig {
  readonly players: number;
  readonly hero: StrategyKey;
  readonly opponents: StrategyKey;
  readonly games: number;
  readonly seed: (chunk: number) => number;
}

interface Played extends GamesConfig {
  readonly results: GamesResult[];
}

async function play(configs: readonly GamesConfig[], label: string): Promise<Played[]> {
  const jobs: Job[] = [];
  const owner: number[] = [];
  configs.forEach((cfg, i) => {
    // Chunks are a multiple of the player count, so the hero sits in each seat equally often.
    chunks(cfg.games, 300 * cfg.players).forEach((count, c) => {
      jobs.push({ type: 'games', players: cfg.players, hero: cfg.hero, opponents: cfg.opponents, count, seed: cfg.seed(c) });
      owner.push(i);
    });
  });
  const results = await runPool<Job, GamesResult>(workerUrl, jobs, label);
  return configs.map((cfg, i) => ({ ...cfg, results: results.filter((_, j) => owner[j] === i) }));
}

function strategyResult(p: Played): StrategyResult {
  const games = total(p.results, (r) => r.games);
  const winRate = total(p.results, (r) => r.heroWins) / games;
  return { key: p.hero, players: p.players, opponents: p.opponents, games, winRate, se: Math.sqrt((winRate * (1 - winRate)) / games) };
}

/** Facts about games where everyone played the same strategy. */
function tableFacts(p: Played): TableFacts {
  const { players, results } = p;
  const games = total(results, (r) => r.games);
  const rounds = sumArrays(results.map((r) => r.rounds));
  const firstPlayerWinRate = total(results, (r) => r.firstWins) / games;
  const jokerPlayers = sumArrays(results.map((r) => r.jokerPlayers));
  const jokerWins = sumArrays(results.map((r) => r.jokerWins));
  const meldRounds = sumArrays(results.map((r) => r.meldRounds));
  const everyone = games * players;
  let melded = 0;
  const meldedBy = meldRounds.slice(0, MAX_ROUNDS + 1).map((n) => (melded += n) / everyone);
  const never = meldRounds[MAX_ROUNDS + 1];
  // Every strategy melds on its first turn when its opening rack can, so round 1 counts the racks that could.
  const slowStarts = everyone - meldRounds[1];
  return {
    players,
    ...(p.hero === 'most' ? {} : { everyone: p.hero }),
    games,
    rounds: rounds.reduce((t, n, r) => t + n * r, 0) / games,
    roundsHistogram: rounds.map((n) => n / games),
    blockedRate: total(results, (r) => r.blocked) / games,
    firstPlayerWinRate,
    firstPlayerSe: Math.sqrt((firstPlayerWinRate * (1 - firstPlayerWinRate)) / games),
    jokerWinRate: jokerWins.map((w, j) => (jokerPlayers[j] ? w / jokerPlayers[j] : 0)),
    jokerPlayers,
    meldedBy,
    poolOutRate: total(results, (r) => r.poolOut) / games,
    neverMeldedRate: never / everyone,
    neverMeldedSlowStartRate: slowStarts ? never / slowStarts : 0,
  };
}

/** Part 1: every strategy against players who play the most. Same seeds as before, so old strategies repeat their results. */
async function againstMost(): Promise<{ strategies: StrategyResult[]; tables: TableFacts[] }> {
  const configs: GamesConfig[] = [];
  PLAYERS.forEach((players, pi) => {
    STRATEGIES.forEach((s, si) => {
      // Playing the most is also the baseline for the table facts, so it gets more games.
      const games = scale(s.key === 'most' ? 40_000 : 12_000);
      configs.push({ players, hero: s.key, opponents: 'most', games, seed: (c) => seedOf(51, pi, si, c) });
    });
  });
  const played = await play(configs, 'against players who play the most');
  return {
    strategies: played.map(strategyResult),
    tables: played.filter((p) => p.hero === 'most').map(tableFacts),
  };
}

/** The strategy with the best win rate for each player count. */
function winners(strategies: readonly StrategyResult[]): Map<number, StrategyKey> {
  const best = new Map<number, StrategyResult>();
  for (const s of strategies) {
    const b = best.get(s.players);
    if (!b || s.winRate > b.winRate) best.set(s.players, s);
  }
  return new Map([...best].map(([players, s]) => [players, s.key as StrategyKey]));
}

/** Part 2: every strategy against players who hold back too, playing the strategy that won part 1. */
async function againstWinners(best: Map<number, StrategyKey>): Promise<{ strategies: StrategyResult[]; tables: TableFacts[] }> {
  const configs: GamesConfig[] = [];
  PLAYERS.forEach((players, pi) => {
    const opponents = best.get(players)!;
    STRATEGIES.forEach((s, si) => {
      // Everyone playing the winner is the baseline for the second table's facts.
      const games = scale(s.key === opponents ? 24_000 : 9_000);
      configs.push({ players, hero: s.key, opponents, games, seed: (c) => seedOf(52, pi, si, c) });
    });
  });
  const played = await play(configs, 'against players who hold back');
  return {
    strategies: played.map(strategyResult),
    tables: played.filter((p) => p.hero === p.opponents).map(tableFacts),
  };
}

async function firstTurns(): Promise<FirstTurnFacts[]> {
  const jobs: Job[] = [];
  PLAYERS.forEach((players, pi) => {
    chunks(scale(1_000_000), 20_000).forEach((count, c) => jobs.push({ type: 'firstRounds', players, count, seed: seedOf(71, pi, c) }));
  });
  const results = await runPool<Job, FirstRoundsResult>(workerUrl, jobs, 'first rounds');
  return PLAYERS.map((players) => {
    const mine = results.filter((r) => r.outBySeat.length === players);
    const deals = total(mine, (r) => r.deals);
    const bySeat = sumArrays(mine.map((r) => r.outBySeat));
    return { players, deals, outRate: bySeat.reduce((a, b) => a + b, 0) / deals, bySeat: bySeat.map((n) => n / deals) };
  });
}

async function openingFacts(): Promise<OpeningFacts> {
  const jobs: Job[] = chunks(scale(20_000_000), 50_000).map((count, c) => ({ type: 'openings', count, seed: seedOf(61, c) }));
  const results = await runPool<Job, OpeningsResult>(workerUrl, jobs, 'opening racks');
  const racks = total(results, (r) => r.racks);
  return {
    racks,
    canMeld: total(results, (r) => r.canMeld) / racks,
    canGoOut: total(results, (r) => r.canGoOut) / racks,
    pointsHistogram: sumArrays(results.map((r) => r.points)).map((n) => n / racks),
  };
}

const started = Date.now();
const openings = await openingFacts();
log('openings', { ...openings, canGoOutRacks: Math.round((openings.canGoOut ?? 0) * openings.racks) });
const first = await firstTurns();
log('firstTurns', first);
const most = await againstMost();
log('againstMost', most);
const best = winners(most.strategies);
log('winners', Object.fromEntries(best));
const slow = await againstWinners(best);
log('againstWinners', slow);

const stats: RummikubStats = {
  generated: new Date().toLocaleDateString('en-CA'), // local date, YYYY-MM-DD
  strategies: [...most.strategies, ...slow.strategies],
  tables: [...most.tables, ...slow.tables],
  firstTurns: first,
  openings,
};
const minutes = ((Date.now() - started) / 60000).toFixed(1);
if (QUICK) {
  console.log(`Quick run in ${minutes} min: not writing the data file.`);
} else {
  const file = `// Generated by \`npm run build:rummikub-stats\` (scripts/simulate-rummikub.ts) on ${stats.generated}. Do not edit by hand.
import type { RummikubStats } from './statsTypes.ts';

export const RUMMIKUB_STATS: RummikubStats | null = ${JSON.stringify(stats, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(4)) : v), 1)};
`;
  writeFileSync(new URL('../src/rummikub/data/simulationStats.ts', import.meta.url), file);
  console.log(`Wrote src/rummikub/data/simulationStats.ts in ${minutes} min`);
}
