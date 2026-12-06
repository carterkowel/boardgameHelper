// Shapes of the generated simulation statistics (src/cribbage/data/simulationStats.ts).

export interface Stat {
  readonly mean: number;
  /** Standard error of the mean. */
  readonly se: number;
}

/** Average points per deal when a strategy plays itself. */
export interface StrategyDealStats {
  readonly key: string;
  readonly name: string;
  readonly deals: number;
  readonly poneHand: Stat;
  readonly dealerHand: Stat;
  readonly crib: Stat;
  readonly ponePeg: Stat;
  readonly dealerPeg: Stat;
  readonly heels: Stat;
}

/** Results of full games between two strategies (first dealer alternates). */
export interface MatchStats {
  readonly a: string;
  readonly b: string;
  readonly games: number;
  /** Share of games won by `a`. */
  readonly winRateA: number;
  readonly se: number;
  /** Share of games that ended in a skunk / double skunk (by either player). */
  readonly skunkRate: number;
  readonly doubleSkunkRate: number;
  readonly firstDealerWinRate: number;
  readonly averageDeals: number;
}

/** One strategy component swapped out, played against the Strong baseline. */
export interface VariantStats {
  readonly part: 'discard' | 'peg';
  readonly key: string;
  readonly name: string;
  readonly games: number;
  readonly winRate: number;
  readonly se: number;
}

export interface LeadStats {
  readonly rank: number;
  /** Average pegging points for the non-dealer minus the dealer, after leading this rank. */
  readonly edge: number;
  readonly se: number;
  readonly tries: number;
}

export interface SimulationStats {
  readonly generated: string;
  readonly strategies: readonly StrategyDealStats[];
  readonly matches: readonly MatchStats[];
  readonly variants: readonly VariantStats[];
  readonly leads: readonly LeadStats[];
}
