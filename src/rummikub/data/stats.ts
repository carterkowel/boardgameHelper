// Reading the generated Rummikub statistics (simulationStats.ts). Strategy results come in two sets: against
// computer players that play the most they can, and against players that hold back too.
import { RUMMIKUB_STATS } from './simulationStats.ts';
import type { FirstTurnFacts, RummikubStats, StrategyResult, TableFacts } from './statsTypes.ts';

const opponentsOf = (s: StrategyResult) => s.opponents ?? 'most';
const everyoneOf = (t: TableFacts) => t.everyone ?? 'most';

/** Each strategy's results with this many players, against opponents that all play `opponents`. */
export function strategyRows(players: number, opponents = 'most', stats: RummikubStats | null = RUMMIKUB_STATS): StrategyResult[] {
  return stats?.strategies.filter((s) => s.players === players && opponentsOf(s) === opponents) ?? [];
}

export function strategyResult(key: string, players: number, opponents = 'most', stats: RummikubStats | null = RUMMIKUB_STATS): StrategyResult | undefined {
  return strategyRows(players, opponents, stats).find((s) => s.key === key);
}

/** The strategy of the opponents in the second set of results: the one that won against players who play the most. */
export function holdBackOpponents(players: number, stats: RummikubStats | null = RUMMIKUB_STATS): string | undefined {
  return stats?.strategies.find((s) => s.players === players && opponentsOf(s) !== 'most')?.opponents;
}

/** Facts from games where every player played `everyone`. */
export function tableFacts(players: number, everyone = 'most', stats: RummikubStats | null = RUMMIKUB_STATS): TableFacts | undefined {
  return stats?.tables.find((t) => t.players === players && everyoneOf(t) === everyone);
}

export function firstTurnFacts(players: number, stats: RummikubStats | null = RUMMIKUB_STATS): FirstTurnFacts | undefined {
  return stats?.firstTurns?.find((f) => f.players === players);
}

/** "1 in 71,000": a small chance as odds, rounded to 2 significant figures. */
export function oneIn(p: number): string {
  if (p <= 0) return 'never';
  const n = 1 / p;
  const digits = Math.max(0, Math.floor(Math.log10(n)) - 1);
  const rounded = Math.round(n / 10 ** digits) * 10 ** digits;
  return `1 in ${rounded.toLocaleString('en-US')}`;
}
