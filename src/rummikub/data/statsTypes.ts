// Shapes of the generated Rummikub statistics (src/rummikub/data/simulationStats.ts).

/** One strategy playing against computer players that play the most they can every turn. */
export interface StrategyResult {
  readonly key: string;
  readonly players: number;
  readonly games: number;
  /** Share of games it won (a tie counts as a share of a win). An even share is 1 / players. */
  readonly winRate: number;
  /** Standard error of the win rate. */
  readonly se: number;
}

/** Facts from games where everyone plays the most they can every turn. */
export interface TableFacts {
  readonly players: number;
  readonly games: number;
  /** Average rounds until someone goes out (a round is everyone having a turn). */
  readonly rounds: number;
  /** Share of games ending in each round (index = round). */
  readonly roundsHistogram: readonly number[];
  /** Share of games where the pool ran out and nobody could play. */
  readonly blockedRate: number;
  /** Share of games the player who went first won. */
  readonly firstPlayerWinRate: number;
  readonly firstPlayerSe: number;
  /** Win rate of players dealt 0, 1 and 2 jokers, and how many players that was. */
  readonly jokerWinRate: readonly number[];
  readonly jokerPlayers: readonly number[];
  /** Share of players who had made their initial meld by the end of each round (index = round). */
  readonly meldedBy: readonly number[];
}

/** What a freshly dealt rack of 14 tiles can meld. */
export interface OpeningFacts {
  readonly racks: number;
  /** Share of racks that can make a 30-point meld straight away. */
  readonly canMeld: number;
  /** Share of racks by the most points their own sets add up to, in steps of 5 (index i: 5i to 5i + 4). */
  readonly pointsHistogram: readonly number[];
}

export interface RummikubStats {
  readonly generated: string;
  readonly strategies: readonly StrategyResult[];
  readonly tables: readonly TableFacts[];
  readonly openings: OpeningFacts;
}
