import { describe, expect, it } from 'vitest';
import { cardLabel, parseCard } from '../core/cards.ts';
import type { SeenCard } from './detect.ts';
import { CardTracker } from './tracker.ts';

const seen = (...names: string[]): SeenCard[] => names.map((name, i) => ({ card: parseCard(name), score: 0.8, x: i * 100, y: 0 }));
const labels = (tracker: CardTracker) => tracker.found.map(cardLabel);

describe('finding cards over several frames', () => {
  it('finds a card once it’s in 3 of the last 5 frames', () => {
    const tracker = new CardTracker();
    expect(tracker.push(seen('5H'))).toEqual([]);
    expect(tracker.push(seen())).toEqual([]);
    expect(tracker.push(seen('5H')).map(cardLabel)).toEqual([]);
    expect(tracker.push(seen('5H')).map(cardLabel)).toEqual(['5♥']);
    expect(labels(tracker)).toEqual(['5♥']);
  });

  it('ignores a misread that flickers in now and then', () => {
    const tracker = new CardTracker();
    for (let i = 0; i < 20; i++) tracker.push(i % 3 === 0 ? seen('5H', '6C') : seen('5H'));
    expect(labels(tracker)).toEqual(['5♥']);
  });

  it('keeps cards found after they leave the picture, and adds new ones in the order found', () => {
    const tracker = new CardTracker();
    for (let i = 0; i < 3; i++) tracker.push(seen('AS', '2S'));
    for (let i = 0; i < 3; i++) tracker.push(seen('KD'));
    expect(labels(tracker)).toEqual(['A♠', '2♠', 'K♦']);
  });

  it('finds cards that appear together left to right', () => {
    const tracker = new CardTracker();
    tracker.push(seen('9C', '3H'));
    tracker.push(seen('9C', '3H'));
    expect(tracker.push(seen('9C', '3H')).map(cardLabel)).toEqual(['9♣', '3♥']);
  });

  it('doesn’t find a removed card again', () => {
    const tracker = new CardTracker();
    for (let i = 0; i < 3; i++) tracker.push(seen('QH', 'QD'));
    tracker.remove(parseCard('QD'));
    for (let i = 0; i < 5; i++) tracker.push(seen('QH', 'QD'));
    tracker.add([parseCard('QD'), parseCard('4S')]);
    expect(labels(tracker)).toEqual(['Q♥', '4♠']);
  });

  it('forgets recent sightings after a pause', () => {
    const tracker = new CardTracker();
    tracker.push(seen('8S'));
    tracker.push(seen('8S'));
    tracker.clearRecent();
    tracker.push(seen('8S'));
    expect(labels(tracker)).toEqual([]);
  });
});
