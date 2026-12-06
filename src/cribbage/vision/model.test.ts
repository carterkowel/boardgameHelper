/// <reference types="node" />
// The real card model, loaded the way the app loads it (Node runs the same WebAssembly build as browsers).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as ort from 'onnxruntime-web';
import { beforeAll, describe, expect, it } from 'vitest';
import { cardLabel } from '../core/cards.ts';
import { cardsFromDetections, detectionsFromOutput, letterboxFor, rgbaToTensor } from './detect.ts';
import { sessionOptions } from './session.ts';

const SIZE = 320;
let session: ort.InferenceSession;

beforeAll(async () => {
  ort.env.wasm.numThreads = 1;
  const model = readFileSync(new URL('./model/cards-gen3-w8.onnx', import.meta.url));
  session = await ort.InferenceSession.create(model, sessionOptions('wasm'));
}, 60_000);

/** RGB pixels into the square model input, centred on grey, as the app does. */
function letterboxed(rgb: Uint8Array, width: number, height: number) {
  const lb = letterboxFor(width, height, SIZE);
  expect([lb.width, lb.height]).toEqual([width, height]); // the fixture is already the right size
  const rgba = new Uint8Array(SIZE * SIZE * 4).fill(114);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3;
      const to = ((y + lb.padY) * SIZE + x + lb.padX) * 4;
      rgba[to] = rgb[from];
      rgba[to + 1] = rgb[from + 1];
      rgba[to + 2] = rgb[from + 2];
    }
  }
  return { rgba, lb };
}

async function read(rgba: Uint8Array, lb: ReturnType<typeof letterboxFor>) {
  const input = new ort.Tensor('float32', rgbaToTensor(rgba, SIZE), [1, 3, SIZE, SIZE]);
  const result = await session.run({ [session.inputNames[0]]: input });
  const output = result[session.outputNames[0]];
  expect(output.dims.slice(0, 2)).toEqual([1, 56]);
  return cardsFromDetections(detectionsFromOutput(output.data as Float32Array, output.dims[2], lb, 0.5));
}

describe('the card model', () => {
  it('finds the four fives in a photo of a hand', async () => {
    const rgb = gunzipSync(readFileSync(new URL('./fixtures/four-fives-320x214.rgb.gz', import.meta.url)));
    const { rgba, lb } = letterboxed(rgb, 320, 214);
    const cards = await read(rgba, lb);
    expect(cards.map((c) => cardLabel(c.card)).sort()).toEqual(['5♠', '5♣', '5♥', '5♦']);
  }, 30_000);

  it('finds nothing in a blank picture', async () => {
    const lb = letterboxFor(SIZE, SIZE, SIZE);
    expect(await read(new Uint8Array(SIZE * SIZE * 4).fill(114), lb)).toEqual([]);
  }, 30_000);
});
