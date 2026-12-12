import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, bubbyPatch, computerPause, isOneScreen } from './settings.ts';

describe('the computer’s speed', () => {
  it('pauses longest when slow and shortest when fast, in both games', () => {
    for (const move of ['throw', 'play', 'rummikubTurn'] as const) {
      expect(computerPause('slow', move)).toBeGreaterThan(computerPause('normal', move));
      expect(computerPause('normal', move)).toBeGreaterThan(computerPause('fast', move));
    }
  });

  it('is a little slower than before at normal speed (it used to be 0.9 s a card)', () => {
    expect(computerPause('normal', 'play')).toBeGreaterThan(900);
  });
});

describe('Bubby mode', () => {
  it('slows the computer down when it’s turned on, and back to normal when it’s turned off', () => {
    const on = bubbyPatch(true, DEFAULT_SETTINGS);
    expect(on).toEqual({ bubby: true, gameSpeed: 'slow' });
    expect(bubbyPatch(false, { ...DEFAULT_SETTINGS, ...on })).toEqual({ bubby: false, gameSpeed: 'normal' });
    // A speed chosen while in Bubby mode stays.
    expect(bubbyPatch(false, { ...DEFAULT_SETTINGS, bubby: true, gameSpeed: 'fast' })).toEqual({ bubby: false });
  });

  it('has two styles to try, and the one-screen style counts only while Bubby mode is on', () => {
    expect(DEFAULT_SETTINGS.bubbyStyle).toBe('big');
    expect(isOneScreen({ ...DEFAULT_SETTINGS, bubby: true, bubbyStyle: 'oneScreen' })).toBe(true);
    expect(isOneScreen({ ...DEFAULT_SETTINGS, bubby: false, bubbyStyle: 'oneScreen' })).toBe(false);
    expect(isOneScreen({ ...DEFAULT_SETTINGS, bubby: true })).toBe(false);
  });
});
