// Deciding which cards a live scan has found. A single frame can misread a corner, so a card only counts
// once it has been seen in several recent frames. Once found it stays found, even after it leaves the
// picture, so you can move the camera along a hand that doesn't fit in one view.
import type { Card } from '../core/cards.ts';
import type { SeenCard } from './detect.ts';

export interface TrackerOptions {
  /** How many of the latest frames to look at. */
  readonly window: number;
  /** How many of those a card must be in to count as found. */
  readonly needed: number;
}

export const DEFAULT_TRACKING: TrackerOptions = { window: 5, needed: 3 };

export class CardTracker {
  private readonly options: TrackerOptions;
  private recent: Set<number>[] = [];
  private foundCards: Card[] = [];
  private readonly ignored = new Set<number>();

  constructor(options: TrackerOptions = DEFAULT_TRACKING) {
    this.options = options;
  }

  /** The cards found so far, in the order they were found. */
  get found(): readonly Card[] {
    return this.foundCards;
  }

  /**
   * Add one frame's cards (in reading order). Returns the cards this frame found. Cards that turn up in
   * the same frame are found left to right.
   */
  push(seen: readonly SeenCard[]): Card[] {
    this.recent.push(new Set(seen.map((s) => s.card.id)));
    if (this.recent.length > this.options.window) this.recent.shift();
    const fresh: Card[] = [];
    for (const { card } of seen) {
      if (this.ignored.has(card.id) || this.foundCards.includes(card)) continue;
      const hits = this.recent.filter((frame) => frame.has(card.id)).length;
      if (hits >= this.options.needed) {
        this.foundCards.push(card);
        fresh.push(card);
      }
    }
    return fresh;
  }

  /** Count cards as found straight away (from a photo, which is read only once). */
  add(cards: readonly Card[]): void {
    for (const card of cards) {
      if (!this.ignored.has(card.id) && !this.foundCards.includes(card)) this.foundCards.push(card);
    }
  }

  /** Take a card back out (a misread). It won't be found again during this scan. */
  remove(card: Card): void {
    this.foundCards = this.foundCards.filter((c) => c !== card);
    this.ignored.add(card.id);
  }

  /** Forget the recent frames, e.g. after a pause, so stale sightings don't count towards new cards. */
  clearRecent(): void {
    this.recent = [];
  }
}
