/// <reference types="node" />
// The real tile models, loaded the way the app loads them (Node runs the same WebAssembly build as browsers),
// on a photo they never saw in training.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Detection, iou, letterboxFor, rgbaToTensor } from '../../shared/vision/boxes.ts';
import { sessionOptions } from '../../shared/vision/runtime.ts';
import { JOKER_INDEX } from '../core/tiles.ts';
import { FINDER_SIZE, READER_SIZE, type TileRead, likeliest, readTable, readerSquare, readsFrom, tileBoxes } from './tiles.ts';

const WIDTH = 480;
const HEIGHT = 640;
/** The tiles in the photo, as labelled by hand: K black, R red, B blue, O orange. */
const LABELS: readonly (readonly [string, number, number, number, number])[] = [
  ['B8', 140, 142, 182, 200], ['K8', 174, 140, 217, 196], ['O8', 210, 135, 250, 192], ['R8', 241, 128, 285, 186],
  ['O3', 316, 236, 379, 296], ['R3', 348, 255, 411, 317], ['B3', 368, 289, 432, 347],
  ['B6', 161, 260, 219, 320], ['O6', 185, 284, 242, 344], ['R6', 212, 307, 270, 366],
  ['B5', 100, 350, 156, 408], ['O5', 126, 370, 182, 429], ['R5', 157, 389, 211, 447], ['K5', 184, 408, 239, 469],
  ['K9', 203, 524, 242, 581], ['K10', 240, 526, 275, 581], ['K11', 273, 524, 312, 579], ['K12', 310, 527, 348, 585],
];
const code = (kind: number) => (kind === JOKER_INDEX ? 'J' : `${'KRBO'[Math.floor(kind / 13)]}${(kind % 13) + 1}`);

let finder: ort.InferenceSession;
let reader: ort.InferenceSession;
let rgb: Uint8Array;

beforeAll(async () => {
  ort.env.wasm.numThreads = 1;
  finder = await ort.InferenceSession.create(readFileSync(new URL('./model/tile-finder-w8.onnx', import.meta.url)), sessionOptions('wasm'));
  reader = await ort.InferenceSession.create(readFileSync(new URL('./model/tile-reader.onnx', import.meta.url)), sessionOptions('wasm'));
  rgb = gunzipSync(readFileSync(new URL('./fixtures/table-480x640.rgb.gz', import.meta.url)));
}, 60_000);

/** The photo in the square finder input, centred on grey, as the app does (it's already the right height). */
async function find(): Promise<Detection[]> {
  const lb = letterboxFor(WIDTH, HEIGHT, FINDER_SIZE);
  expect([lb.width, lb.height]).toEqual([WIDTH, HEIGHT]);
  const rgba = new Uint8Array(FINDER_SIZE * FINDER_SIZE * 4).fill(114);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const from = (y * WIDTH + x) * 3;
      const to = ((y + lb.padY) * FINDER_SIZE + x + lb.padX) * 4;
      rgba.set(rgb.subarray(from, from + 3), to);
    }
  }
  const input = new ort.Tensor('float32', rgbaToTensor(rgba, FINDER_SIZE), [1, 3, FINDER_SIZE, FINDER_SIZE]);
  const result = await finder.run({ [finder.inputNames[0]]: input });
  const output = result[finder.outputNames[0]];
  expect(output.dims.slice(0, 2)).toEqual([1, 5]);
  return tileBoxes(output.data as Float32Array, output.dims[2], lb);
}

/** A square around a tile, shrunk to the reader's size with bilinear sampling (grey off the photo). */
function cut(box: Detection): Uint8Array {
  const { x, y, side } = readerSquare(box);
  const out = new Uint8Array(READER_SIZE * READER_SIZE * 4);
  const at = (px: number, py: number, c: number) => (px < 0 || py < 0 || px >= WIDTH || py >= HEIGHT ? 114 : rgb[(py * WIDTH + px) * 3 + c]);
  for (let j = 0; j < READER_SIZE; j++) {
    for (let i = 0; i < READER_SIZE; i++) {
      const sx = x + ((i + 0.5) * side) / READER_SIZE - 0.5;
      const sy = y + ((j + 0.5) * side) / READER_SIZE - 0.5;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      for (let c = 0; c < 3; c++) {
        const top = at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx;
        const bottom = at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx;
        out[(j * READER_SIZE + i) * 4 + c] = Math.round(top * (1 - fy) + bottom * fy);
      }
      out[(j * READER_SIZE + i) * 4 + 3] = 255;
    }
  }
  return out;
}

async function read(boxes: readonly Detection[]): Promise<TileRead[]> {
  const plane = READER_SIZE * READER_SIZE;
  const data = new Float32Array(boxes.length * 3 * plane);
  boxes.forEach((box, i) => data.set(rgbaToTensor(cut(box), READER_SIZE), i * 3 * plane));
  const result = await reader.run({ [reader.inputNames[0]]: new ort.Tensor('float32', data, [boxes.length, 3, READER_SIZE, READER_SIZE]) });
  return readsFrom(boxes, result.number.data as Float32Array, result.colour.data as Float32Array);
}

describe('the tile models', () => {
  it('find the tiles in a photo of a table', async () => {
    const boxes = await find();
    const matched = LABELS.filter(([, ...b]) => boxes.some((d) => iou(d, { cls: 0, score: 1, x1: b[0], y1: b[1], x2: b[2], y2: b[3] }) >= 0.5));
    expect(matched.length).toBeGreaterThanOrEqual(17);
    expect(boxes.length).toBeLessThanOrEqual(LABELS.length + 1);
  }, 30_000);

  it('read them, and the rules put every set together, slanting ones too', async () => {
    const reads = await read(LABELS.map(([, x1, y1, x2, y2]) => ({ cls: 0, score: 1, x1, y1, x2, y2 })));
    const right = reads.filter((r, i) => code(likeliest(r).kind) === LABELS[i][0]);
    expect(right.length).toBeGreaterThanOrEqual(16);
    const sets = readTable(reads).map((s) => ({ valid: s.valid, tiles: s.tiles.map((t) => code(t.kind)) }));
    expect(sets.map((s) => s.tiles).sort()).toEqual([
      ['B5', 'O5', 'R5', 'K5'], ['B6', 'O6', 'R6'], ['B8', 'K8', 'O8', 'R8'], ['K9', 'K10', 'K11', 'K12'], ['O3', 'R3', 'B3'],
    ]);
    expect(sets.every((s) => s.valid)).toBe(true);
  }, 30_000);

  it('find nothing in a blank picture', async () => {
    const lb = letterboxFor(FINDER_SIZE, FINDER_SIZE, FINDER_SIZE);
    const input = new ort.Tensor('float32', rgbaToTensor(new Uint8Array(FINDER_SIZE * FINDER_SIZE * 4).fill(114), FINDER_SIZE), [1, 3, FINDER_SIZE, FINDER_SIZE]);
    const result = await finder.run({ [finder.inputNames[0]]: input });
    const output = result[finder.outputNames[0]];
    expect(tileBoxes(output.data as Float32Array, output.dims[2], lb)).toEqual([]);
  }, 30_000);
});
