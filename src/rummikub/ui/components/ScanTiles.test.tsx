// @vitest-environment jsdom
// The tile scan screen with a fake scanner that "reads" whatever each test lines up.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Detection } from '../../../shared/vision/boxes.ts';
import type { TableSet } from '../../core/sets.ts';
import { type Color, JOKER_INDEX, type Tile, kindOf, tileCode, tileOf } from '../../core/tiles.ts';
import type { PhotoScan, TileScanner } from '../../vision/scanner.ts';
import type { TileRead } from '../../vision/tiles.ts';
import { type ScanProps, ScanTilesButton } from './ScanTiles.tsx';

const fake = vi.hoisted(() => ({ reads: [] as TileRead[] }));

vi.mock('../../vision/scanner.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../vision/scanner.ts')>();
  const scanner: TileScanner = {
    status: { step: 'ready', backend: 'wasm' },
    subscribe: () => () => {},
    find: async () => [],
    read: async () => ({ numbers: new Float32Array(0), colours: new Float32Array(0) }),
  };
  const scanPhoto = async (): Promise<PhotoScan> => ({ reads: fake.reads, width: 400, height: 300, looks: 1, ms: 12 });
  return { ...real, getTileScanner: () => scanner, scanPhoto };
});

const box = (x: number, y: number): Detection => ({ cls: 0, score: 0.9, x1: x, y1: y, x2: x + 30, y2: y + 40 });

/** A tile read as `kind` (or a joker) with this chance for its number and its colour, and maybe other numbers' chances (index 0-13). */
function readAs(kind: number, at: Detection, sure = 0.97, others: Readonly<Record<number, number>> = {}): TileRead {
  const numbers = new Array<number>(14).fill((1 - sure) / 13);
  const colours = new Array<number>(4).fill((1 - sure) / 3);
  if (kind === JOKER_INDEX) {
    numbers[13] = sure;
    colours.fill(0.25);
  } else {
    numbers[kind % 13] = sure;
    colours[Math.floor(kind / 13)] = sure;
  }
  for (const [i, p] of Object.entries(others)) numbers[Number(i)] = p;
  return { box: at, numbers, colours };
}
const k = (colour: Color, n: number) => kindOf(colour, n);
const RED = 1;
const BLUE = 2;

let root: HTMLElement;

function mount(props: ScanProps) {
  root = document.createElement('div');
  document.body.appendChild(root);
  act(() => {
    render(<ScanTilesButton {...props} />, root);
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

/** Choose a photo; the fake scanner then "reads" fake.reads. */
async function takePhoto(): Promise<void> {
  const input = root.querySelector<HTMLInputElement>('input[type=file]:not([capture])');
  if (!input) throw new Error('No photo input');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] });
  await act(async () => {
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

/** The tiles in the check, as codes, set by set. */
const checked = () => [...root.querySelectorAll('.scan-set')].map((set) => [...set.querySelectorAll('.rtile')].map((t) => t.getAttribute('aria-label')));
const codes = (tiles: readonly Tile[]) => tiles.map(tileCode);

beforeEach(() => {
  fake.reads = [];
  vi.stubGlobal('createImageBitmap', async () => ({ width: 400, height: 300, close: () => {} }));
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  act(() => render(null, root));
  root.remove();
  vi.unstubAllGlobals();
});

describe('scanning tiles', () => {
  it('reads a rack left to right and uses it', async () => {
    const onUse = vi.fn<(rack: readonly Tile[]) => void>();
    mount({ mode: 'rack', rack: [], table: [], onUse });
    fake.reads = [readAs(JOKER_INDEX, box(80, 2)), readAs(k(RED, 5), box(0, 0)), readAs(k(RED, 6), box(40, 1))];
    await takePhoto();
    expect(checked()).toEqual([['red 5', 'red 6', 'joker']]);
    expect(root.textContent).toContain('Found 3 tiles');
    click(button(/Use these tiles/));
    expect(codes(onUse.mock.calls[0][0])).toEqual(['R5', 'R6', 'J']);
  });

  it('marks a tile it isn’t sure of, and lets you change it', async () => {
    const onUse = vi.fn<(rack: readonly Tile[]) => void>();
    mount({ mode: 'rack', rack: [], table: [], onUse });
    const unsure = readAs(k(BLUE, 8), box(40, 0), 0.6, { 2: 0.3 }); // or maybe a 3
    fake.reads = [readAs(k(RED, 5), box(0, 0)), unsure];
    await takePhoto();
    expect(root.textContent).toContain('check the 1 marked ?');
    expect(root.querySelectorAll('.scan-tile.check')).toHaveLength(1);
    click(button(/blue 8, check this one/));
    click(button(/Change to blue 3/));
    expect(checked()).toEqual([['red 5', 'blue 3']]);
    expect(root.querySelectorAll('.scan-tile.check')).toHaveLength(0);
    click(button(/Use these tiles/));
    expect(codes(onUse.mock.calls[0][0])).toEqual(['R5', 'B3']);
  });

  it('reads the table into valid sets, fixing a misread the rules rule out', async () => {
    const onUse = vi.fn<(table: readonly TableSet[]) => void>();
    mount({ mode: 'table', rack: [], table: [], onUse });
    const nine = readAs(k(RED, 9), box(60, 0), 0.8, { 5: 0.15 }); // a 6 seen upside down
    fake.reads = [
      readAs(k(RED, 4), box(0, 0)), readAs(k(RED, 5), box(30, 0)), nine,
      readAs(k(BLUE, 7), box(0, 100)), readAs(k(RED, 7), box(30, 100)), readAs(k(0, 7), box(60, 100)),
    ];
    await takePhoto();
    expect(checked()).toEqual([['red 4', 'red 5', 'red 6, check this one'], ['blue 7', 'red 7', 'black 7']]);
    click(button(/Put these sets on the table/));
    expect(onUse.mock.calls[0][0].map(codes)).toEqual([['R4', 'R5', 'R6'], ['K7', 'R7', 'B7']]);
  });

  it('won’t use an invalid set until it’s fixed, e.g. by splitting two sets that touch', async () => {
    const onUse = vi.fn<(table: readonly TableSet[]) => void>();
    mount({ mode: 'table', rack: [], table: [], onUse });
    fake.reads = [
      readAs(k(RED, 1), box(0, 0)), readAs(k(RED, 2), box(30, 0)), readAs(k(RED, 3), box(60, 0)),
      readAs(k(BLUE, 9), box(90, 0)), readAs(k(RED, 9), box(120, 0)), readAs(k(0, 9), box(150, 0)),
    ];
    await takePhoto();
    expect(root.textContent).toContain('✗ not a valid set');
    expect(button(/Put these sets on the table/).disabled).toBe(true);
    click(button(/^blue 9/));
    click(button(/Start a new set here/));
    expect(checked()).toEqual([['red 1', 'red 2', 'red 3'], ['blue 9', 'red 9', 'black 9']]);
    expect(button(/Put these sets on the table/).disabled).toBe(false);
    click(button(/Put these sets on the table/));
    expect(onUse.mock.calls[0][0].map(codes)).toEqual([['R1', 'R2', 'R3'], ['K9', 'R9', 'B9']]);
  });

  it('can add to the rack, but not a third copy of a tile', async () => {
    const onUse = vi.fn<(rack: readonly Tile[]) => void>();
    mount({ mode: 'rack', rack: [tileOf(RED, 5, 0), tileOf(RED, 5, 1)], table: [], onUse });
    fake.reads = [readAs(k(RED, 5), box(0, 0)), readAs(k(BLUE, 2), box(40, 0))];
    await takePhoto();
    click(button(/Add to your rack/));
    expect(onUse).not.toHaveBeenCalled();
    expect(root.textContent).toContain('only two of each tile');
    click(button(/Replace your rack/));
    expect(codes(onUse.mock.calls[0][0])).toEqual(['R5', 'B2']);
  });

  it('says so when the photo has no tiles', async () => {
    mount({ mode: 'rack', rack: [], table: [], onUse: vi.fn() });
    await takePhoto();
    expect(root.textContent).toContain('No tiles found');
  });
});
