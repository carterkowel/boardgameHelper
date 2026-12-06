// @vitest-environment jsdom
// The scan screen with a fake camera and a fake card reader that "sees" whatever each test lines up.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Card, cardLabel, parseCard } from '../../core/cards.ts';
import { CARD_CLASSES, type Detection, letterboxFor } from '../../vision/detect.ts';
import type { CardReader, ReaderStatus } from '../../vision/reader.ts';
import { fitScan, ScanButton } from './ScanButton.tsx';

const fake = vi.hoisted(() => ({ frames: [] as Detection[][], reader: null as unknown as CardReader }));

vi.mock('../../vision/reader.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../vision/reader.ts')>();
  const frame = () => ({ pixels: new ArrayBuffer(4), letterbox: letterboxFor(100, 100, 100) });
  return { ...real, getCardReader: () => fake.reader, grabSquare: frame, grabWhole: frame };
});

/** Corners of these cards, left to right, all read surely. */
function corners(...names: string[]): Detection[] {
  return names.map((name, i) => ({ cls: CARD_CLASSES.indexOf(name as (typeof CARD_CLASSES)[number]), score: 0.9, x1: i * 10, y1: 0, x2: i * 10 + 5, y2: 5 }));
}

function readyReader(): CardReader {
  const status: ReaderStatus = { step: 'ready', backend: 'wasm', size: 100 };
  let last: Detection[] = [];
  return {
    status,
    subscribe: () => () => {},
    detect: async () => {
      last = fake.frames.shift() ?? last;
      await new Promise((resolve) => setTimeout(resolve, 1));
      return { detections: last, ms: 5 };
    },
  };
}

/** Scanning paces itself (a few looks a second), so give it time. */
const WAIT = { timeout: 5000 };

let root: HTMLElement;
let onCards: ReturnType<typeof vi.fn<(slots: (Card | null)[]) => void>>;
let stopped: number;

function mount(slotCount: number, starterSlot: number | null) {
  root = document.createElement('div');
  document.body.appendChild(root);
  act(() => {
    render(<ScanButton slotCount={slotCount} starterSlot={starterSlot} onCards={onCards} />, root);
  });
  click(button(/Scan/));
}

function button(pattern: RegExp): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find((b) => pattern.test(b.textContent ?? '') || pattern.test(b.getAttribute('aria-label') ?? ''));
  if (!found) throw new Error(`No button ${pattern}`);
  return found;
}

function click(el: Element): void {
  act(() => {
    (el as HTMLElement).click();
  });
}

const used = () => onCards.mock.calls.at(-1)?.[0].map((c) => (c ? cardLabel(c) : '-'));
const reviewed = () => [...root.querySelectorAll('.scan-found-card .pcard')].map((c) => c.getAttribute('aria-label'));

beforeEach(() => {
  onCards = vi.fn();
  stopped = 0;
  fake.frames = [];
  fake.reader = readyReader();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped++ }] }) },
  });
  HTMLMediaElement.prototype.play = async () => {};
});

afterEach(() => {
  act(() => {
    render(null, root);
  });
  root.remove();
  vi.unstubAllGlobals();
});

describe('scanning with the camera', () => {
  it('finds the hand, then the starter, and fills the slots', async () => {
    fake.frames = [
      ...Array(3).fill(corners('AH', 'KH', 'QH', 'JH')),
      ...Array(3).fill(corners('AH', 'KH', 'QH', 'JH', '10H')),
    ];
    mount(5, 4);
    await vi.waitFor(() => expect(reviewed()).toHaveLength(5), WAIT);
    expect(root.textContent).toContain('Starter');
    click(button(/Use these cards/));
    expect(used()).toEqual(['A♥', 'K♥', 'Q♥', 'J♥', '10♥']);
    expect(stopped).toBe(1); // the camera is turned off
  });

  it('lets you tap a different card as the starter', async () => {
    fake.frames = Array(3).fill(corners('2C', '3C', '4C', '5C', '6C'));
    mount(5, 4);
    await vi.waitFor(() => expect(reviewed()).toHaveLength(5), WAIT);
    click(root.querySelectorAll('.scan-found-card .pcard')[1]);
    click(button(/Use these cards/));
    expect(used()).toEqual(['2♣', '4♣', '5♣', '6♣', '3♣']);
  });

  it('asks you to remove extra cards before using them', async () => {
    fake.frames = Array(3).fill(corners('AS', '2S', '3S', '4S', '5S', '6S', '7S'));
    mount(6, null);
    await vi.waitFor(() => expect(reviewed()).toHaveLength(7), WAIT);
    expect(root.textContent).toContain('Remove one');
    expect(button(/Use these cards/).disabled).toBe(true);
    click(button(/Remove 7 of spades/));
    click(button(/Use these cards/));
    expect(used()).toEqual(['A♠', '2♠', '3♠', '4♠', '5♠', '6♠']);
  });

  it('uses what it has found when you tap Done', async () => {
    fake.frames = [...Array(3).fill(corners('9D', '9S')), ...Array(50).fill(corners('9D', '9S'))];
    mount(6, null);
    await vi.waitFor(() => expect(root.textContent).toContain('Found 2 of 6'), WAIT);
    click(button(/^Done$/));
    click(button(/Use these cards/));
    expect(used()).toEqual(['9♦', '9♠', '-', '-', '-', '-']);
  });

  it('turns the camera off if the sheet is closed while it is starting', async () => {
    let giveStream: (stream: unknown) => void = () => {};
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => new Promise((resolve) => { giveStream = resolve; }) },
    });
    mount(5, 4);
    click(button(/Close/));
    giveStream({ getTracks: () => [{ stop: () => stopped++ }] });
    await vi.waitFor(() => expect(stopped).toBe(1), WAIT);
  });

  it('offers a photo when there is no camera', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    fake.frames = [corners('5D', '5C', '5H', '5S')];
    mount(5, 4);
    await vi.waitFor(() => expect(root.textContent).toContain('You can take a photo of your cards instead'), WAIT);
    const input = root.querySelector('input[type=file]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'cards.jpg')] });
    act(() => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await vi.waitFor(() => expect(reviewed()).toHaveLength(4), WAIT);
    click(button(/Use these cards/));
    expect(used()).toEqual(['5♦', '5♣', '5♥', '5♠', '-']);
  });
});

describe('fitting scanned cards into slots', () => {
  const cards = (text: string) => text.split(' ').map(parseCard);
  const labels = (slots: (Card | null)[]) => slots.map((c) => (c ? cardLabel(c) : '-'));

  it('puts the starter in its slot and the rest in order', () => {
    expect(labels(fitScan(cards('AH 2H 3H 4H 5H'), parseCard('2H'), 5, 4))).toEqual(['A♥', '3♥', '4♥', '5♥', '2♥']);
  });

  it('puts a fifth card in the starter slot when no starter was chosen', () => {
    expect(labels(fitScan(cards('AH 2H 3H 4H 5H'), null, 5, 4))).toEqual(['A♥', '2♥', '3♥', '4♥', '5♥']);
    expect(labels(fitScan(cards('AH 2H'), null, 5, 4))).toEqual(['A♥', '2♥', '-', '-', '-']);
  });

  it('fills slots in order when there is no starter slot', () => {
    expect(labels(fitScan(cards('KS QS'), parseCard('KS'), 6, null))).toEqual(['K♠', 'Q♠', '-', '-', '-', '-']);
  });
});
