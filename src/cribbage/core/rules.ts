// Game setup that differs by player count. Rules: docs/cribbage-rules.md, sections 3, 6 and 8.

export type PlayerCount = 2 | 3 | 4;

export interface CribbageRules {
  readonly players: PlayerCount;
  /** Cards dealt to each player. */
  readonly handSize: number;
  /** Cards each player throws into the crib. */
  readonly discardsEach: number;
  /** Cards dealt straight from the deck into the crib (3 players). */
  readonly cribFromDeck: number;
  /** 4 players: partners sit across and share a score. */
  readonly teams: boolean;
  readonly target: number;
  /** A loser below this has been skunked (2 games). */
  readonly skunkLine: number;
  /** A loser below this has been double skunked (4 games). */
  readonly doubleSkunkLine: number;
}

export function rulesFor(players: PlayerCount): CribbageRules {
  const common = { target: 121, skunkLine: 91, doubleSkunkLine: 61 };
  switch (players) {
    case 2: return { players, handSize: 6, discardsEach: 2, cribFromDeck: 0, teams: false, ...common };
    case 3: return { players, handSize: 5, discardsEach: 1, cribFromDeck: 1, teams: false, ...common };
    case 4: return { players, handSize: 5, discardsEach: 1, cribFromDeck: 0, teams: true, ...common };
  }
}

/** Which score a player adds to: their own, or their team's in 4-player. */
export function sideOf(rules: CribbageRules, player: number): number {
  return rules.teams ? player % 2 : player;
}

export function sideCount(rules: CribbageRules): number {
  return rules.teams ? 2 : rules.players;
}

export type GameResultKind = 'win' | 'skunk' | 'doubleSkunk';

/** How the game was won: by 31+ points (skunk, 2 games) or 61+ (double skunk, 4 games). */
export function resultKind(rules: CribbageRules, loserScore: number): GameResultKind {
  if (loserScore < rules.doubleSkunkLine) return 'doubleSkunk';
  if (loserScore < rules.skunkLine) return 'skunk';
  return 'win';
}

export function gamesWorth(kind: GameResultKind): number {
  return kind === 'doubleSkunk' ? 4 : kind === 'skunk' ? 2 : 1;
}
