import { describe, expect, it } from 'vitest';
import { chooseMove } from '../ai/bots.ts';
import { SLOW_POSITIONS } from '../data/slowPositions.ts';
import { bestPlayUnder } from '../solver/rules.ts';
import { bestAnswer, slowChallengeFrom } from './slowDrill.ts';

describe('the "Play it slow?" positions', () => {
  it('still match what the computer players do (regenerate them if a strategy changed)', () => {
    for (const p of SLOW_POSITIONS) {
      const ch = slowChallengeFrom(p);
      const { state } = ch;
      expect(ch.most.played).toHaveLength(p.mostPlayed.length);
      expect(ch.slow?.played.length ?? 0).toBe(p.slowPlayed.length);
      expect(bestPlayUnder(state.table, state.racks[0], true, state.rules)?.playedCount).toBe(p.mostPlayed.length);
      const move = chooseMove(state, p.slow);
      const before = new Set(state.table.flat());
      const played = move.type === 'play' ? move.table.flat().filter((t) => !before.has(t)).map((t) => t.id) : [];
      expect(played.sort((a, b) => a - b)).toEqual([...p.slowPlayed].sort((a, b) => a - b));
      // A real choice, with a clear winner.
      expect(p.slowPlayed.length).toBeLessThanOrEqual(p.mostPlayed.length - 2);
      expect(p.mostPlayed.length).toBeLessThan(p.rack.length);
      expect(Math.abs(p.slowWinRate - p.mostWinRate)).toBeGreaterThanOrEqual(0.02);
      expect(bestAnswer(p)).toBe(p.slowWinRate > p.mostWinRate ? 'slow' : 'most');
    }
  });

  it('use every tile at most once', () => {
    for (const p of SLOW_POSITIONS) {
      const ids = [...p.table.flat(), ...p.rack];
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length + p.others.reduce((a, b) => a + b, 0) + p.pool).toBe(106);
    }
  });
});
