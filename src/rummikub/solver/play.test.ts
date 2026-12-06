import { describe, expect, it } from 'vitest';
import { KINDS, countsOf, parseTiles } from '../core/tiles.ts';
import { bestPlay } from './play.ts';

const counts = (text: string) => countsOf(parseTiles(text));

describe('the best play', () => {
  it('adds what it can to the table once you’ve melded', () => {
    const play = bestPlay(counts('R3 R4 R5'), counts('R6 K9'), { melded: true })!;
    expect(play.playedCount).toBe(1);
    expect(play.meld).toBeNull();
  });

  it('says to draw when nothing fits', () => {
    expect(bestPlay(counts('R3 R4 R5'), counts('K9 B1'), { melded: true })).toBeNull();
  });

  it('won’t touch the table before your meld', () => {
    expect(bestPlay(counts('R3 R4 R5'), counts('R6 K1 K2 K3'), { melded: false })).toBeNull();
  });

  it('melds and then plays on the table in the same turn', () => {
    const play = bestPlay(counts('R3 R4 R5'), counts('R6 K10 K11 K12 B1'), { melded: false })!;
    expect(play.meld?.points).toBe(33);
    expect(play.playedCount).toBe(4);
  });

  it('finds a meld that the best play without the meld rule leaves out', () => {
    // Keeping jokers (each costs 1.5) the best play is the red 5 alone, but that's no meld. The meld needs
    // the joker: black 10-11-joker, then the red 5.
    const play = bestPlay(counts('R2 R3 R4'), counts('K10 K11 J R5'), { melded: false, jokerWeight: -1.5 })!;
    expect(play.meld?.points).toBeGreaterThanOrEqual(30);
    expect(play.playedCount).toBe(4);
    expect(play.score).toBeCloseTo(1.5);
  });

  it('weighs tiles as asked', () => {
    // It could play two tiles (K4, and R13 on red 10-11-12); a 13 that costs more than it scores stays.
    const weights = Array.from({ length: KINDS }, (_, k) => (k === 1 * 13 + 12 ? -0.5 : 1));
    const play = bestPlay(counts('R10 R11 R12 K1 K2 K3'), counts('R13 K4'), { melded: true, weights })!;
    expect(play.playedCount).toBe(1);
  });

  it('gives up on a table that can’t be made valid', () => {
    expect(bestPlay(counts('R3 R4'), counts('K9'), { melded: true })).toBeNull();
    // (Red 3-4 plus a red 5 from the rack is fine, though.)
    expect(bestPlay(counts('R3 R4'), counts('R5'), { melded: true })?.playedCount).toBe(1);
  });
});
