// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mountCribbageCounter } from './counter-ui';

let root: HTMLElement;

function tap(selector: string): void {
  const el = root.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`No element ${selector}`);
  el.click();
}

/** Enter a card through the picker, e.g. pick('5', 'H'). */
function pick(rank: string, suit: string): void {
  const rankValue = { A: 1, J: 11, Q: 12, K: 13 }[rank] ?? Number(rank);
  tap(`[data-action="rank"][data-rank="${rankValue}"]`);
  tap(`[data-action="suit"][data-suit="${suit}"]`);
}

const total = () => root.querySelector('.total__value')?.textContent;

beforeEach(() => {
  document.body.innerHTML = '<main id="app"></main>';
  root = document.querySelector<HTMLElement>('#app')!;
  mountCribbageCounter(root);
});

describe('cribbage counter UI', () => {
  it('asks for cards until all five are entered', () => {
    expect(root.querySelector('[data-role="result"]')?.textContent).toContain('Pick 5 more cards');
    pick('5', 'H');
    expect(root.querySelector('[data-role="result"]')?.textContent).toContain('Pick 4 more cards');
  });

  it('fills slots in order and shows the score with a breakdown', () => {
    pick('5', 'H');
    pick('5', 'C');
    pick('5', 'S');
    pick('J', 'D');
    pick('5', 'D'); // starter
    expect(total()).toBe('29');
    expect(root.querySelectorAll('.breakdown__group')[0].querySelectorAll('li')).toHaveLength(8);
  });

  it('disables cards that are already used', () => {
    pick('5', 'H');
    tap('[data-action="rank"][data-rank="5"]');
    expect(root.querySelector<HTMLButtonElement>('[data-action="suit"][data-suit="H"]')!.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>('[data-action="suit"][data-suit="S"]')!.disabled).toBe(false);
  });

  it('switching to crib drops a 4-card flush that misses the starter', () => {
    pick('2', 'H');
    pick('4', 'H');
    pick('6', 'H');
    pick('8', 'H');
    pick('K', 'S');
    expect(total()).toBe('4');
    tap('[data-action="mode"][data-mode="crib"]');
    expect(total()).toBe('0');
    expect(root.querySelector('.note')?.textContent).toContain('crib flush');
  });

  it('lets you tap a slot to replace its card', () => {
    pick('5', 'H');
    pick('5', 'C');
    pick('5', 'S');
    pick('J', 'D');
    pick('5', 'D');
    tap('[data-action="slot"][data-slot="3"]'); // the Jack
    pick('Q', 'D');
    expect(total()).toBe('28'); // loses nobs
  });
});
