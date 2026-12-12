// Words for the game table against the computer, shared by the usual table and the one-screen one.
import { cardLabel } from '../../core/cards.ts';
import type { GameState, ShowEntry } from '../../core/game.ts';
import { type PegEvent, describeReason } from '../../core/pegging.ts';
import { COMPUTER, HUMAN } from '../../play/session.ts';

export function entryTitle(entry: ShowEntry): string {
  if (entry.kind === 'crib') return entry.player === HUMAN ? 'Your crib' : 'The computer’s crib';
  return entry.player === HUMAN ? 'Your hand' : 'The computer’s hand';
}

/** What you peg for a hand you counted yourself: never more than it's worth, and with muggins, no more than you said. */
export function pegsFor(said: number, actual: number, muggins: boolean): number {
  return said >= actual || !muggins ? actual : said;
}

/** One line for something that happened in the pegging. */
export function pegEventText(e: PegEvent, names: readonly string[]): string | null {
  switch (e.type) {
    case 'play': {
      const pts = e.reasons.map(describeReason).join(', ');
      return `${names[e.player]}: ${cardLabel(e.card)} (${e.count})${pts ? ` · ${pts}` : ''}`;
    }
    case 'go':
      return e.player === HUMAN ? 'You can’t play: Go' : `${names[e.player]} says Go`;
    case 'goPoint':
      return `${names[e.player]}: ${describeReason(e.reason)}`;
    case 'reset':
      return '— new count —';
  }
}

/** What's happening at the table, most recent last: whose deal and the throw, or the pegging so far. */
export function tableNews(state: GameState, names: readonly string[]): string[] {
  let lines: string[] = [];
  if (state.phase === 'discard') {
    const whose = state.dealer === HUMAN ? 'your' : 'the computer’s';
    lines = [`${state.dealer === HUMAN ? 'You deal' : 'The computer deals'}. Throw two cards into ${whose} crib.`];
    if (state.discarded[COMPUTER]) lines.push('The computer has thrown its two cards.');
  } else if (state.peg && (state.phase === 'pegging' || (state.phase === 'show' && state.showIndex === 0))) {
    const intro: string[] = [];
    if (state.starter) {
      const heels = state.log.find((l) => l.dealNumber === state.dealNumber && l.source === 'heels');
      intro.push(`Starter: ${cardLabel(state.starter)}${heels ? ` · ${names[heels.player]} pegs 2 for his heels` : ''}`);
    }
    const events = state.peg.events.map((e) => pegEventText(e, names)).filter((t): t is string => t !== null);
    if (state.phase === 'show') {
      const [mine, theirs] = [state.peg.points[HUMAN], state.peg.points[COMPUTER]];
      lines = [...events.slice(-2), `Pegging over: you pegged ${mine}, the computer ${theirs}.`];
    } else {
      lines = [...intro, ...events].slice(-4);
    }
  }
  return lines;
}
