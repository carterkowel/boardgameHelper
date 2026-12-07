// The tile scanner, in a background thread so the page stays smooth while it works.
//
// It downloads its two models and ONNX Runtime once (the service worker keeps them for next time). The finder
// says where the tiles are in a picture; the reader reads each tile from a small square cut around it. The
// phone's graphics chip (WebGPU) is used when there is one; otherwise the processor (WebAssembly).
import type * as Ort from 'onnxruntime-web';
import gpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import cpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { rgbaToTensor } from '../../shared/vision/boxes.ts';
import { type Backend, download, hasWebGpu, sessionOptions } from '../../shared/vision/runtime.ts';
import finderUrl from './model/tile-finder-w8.onnx?url';
import readerUrl from './model/tile-reader.onnx?url';
import type { FromScanner, ToScanner } from './scannerMessages.ts';
import { FINDER_SIZE, READER_SIZE, tileBoxes } from './tiles.ts';

declare const __TILE_SCAN_BYTES__: { readonly finder: number; readonly reader: number; readonly cpuWasm: number; readonly gpuWasm: number };

const scope = self as unknown as {
  postMessage(message: FromScanner, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToScanner>) => void) | null;
};
const post = (message: FromScanner, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

interface Loaded {
  readonly ort: typeof Ort;
  readonly finder: Ort.InferenceSession;
  readonly reader: Ort.InferenceSession;
  readonly backend: Backend;
}

let loading: Promise<Loaded> | null = null;

async function startSessions(backend: Backend, finderModel: Uint8Array, readerModel: Uint8Array, wasm: Uint8Array): Promise<Loaded> {
  const ort = backend === 'webgpu' ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which GitHub Pages can't turn on
  ort.env.wasm.proxy = false; // already off the main thread
  ort.env.wasm.wasmBinary = wasm;
  const finder = await ort.InferenceSession.create(finderModel, sessionOptions(backend));
  const reader = await ort.InferenceSession.create(readerModel, sessionOptions(backend));
  // The first run is slow (the graphics chip compiles its programs), so do it now, on grey pictures.
  const blank = new ort.Tensor('float32', new Float32Array(3 * FINDER_SIZE * FINDER_SIZE).fill(114 / 255), [1, 3, FINDER_SIZE, FINDER_SIZE]);
  const found = await finder.run({ [finder.inputNames[0]]: blank });
  const output = found[finder.outputNames[0]];
  if (output.dims.length !== 3 || output.dims[1] !== 5) throw new Error(`Unexpected finder output ${output.dims.join('×')}`);
  const crop = new ort.Tensor('float32', new Float32Array(3 * READER_SIZE * READER_SIZE).fill(0.5), [1, 3, READER_SIZE, READER_SIZE]);
  const read = await reader.run({ [reader.inputNames[0]]: crop });
  if (read.number?.dims[1] !== 14 || read.colour?.dims[1] !== 4) throw new Error('Unexpected reader output');
  return { ort, finder, reader, backend };
}

async function load(): Promise<Loaded> {
  const gpu = await hasWebGpu();
  const sizes = __TILE_SCAN_BYTES__;
  let total = sizes.finder + sizes.reader + (gpu ? sizes.gpuWasm : sizes.cpuWasm);
  let received = 0;
  let reported = -1;
  const progress = (bytes: number) => {
    received += bytes;
    const fraction = Math.min(1, received / total);
    if (Math.floor(fraction * 100) !== reported) {
      reported = Math.floor(fraction * 100);
      post({ type: 'progress', fraction });
    }
  };
  const [finderModel, readerModel, wasm] = await Promise.all([
    download(finderUrl, progress), download(readerUrl, progress), download(gpu ? gpuWasmUrl : cpuWasmUrl, progress),
  ]);
  if (gpu) {
    try {
      return await startSessions('webgpu', finderModel, readerModel, wasm);
    } catch (error) {
      // Some graphics chips can't run the models: use the processor instead.
      console.warn('WebGPU tile scanner failed, using WebAssembly instead.', error);
      total += sizes.cpuWasm;
    }
  }
  const cpuWasm = gpu ? await download(cpuWasmUrl, progress) : wasm;
  return startSessions('wasm', finderModel, readerModel, cpuWasm);
}

// Requests are handled one at a time, in order.
let queue: Promise<void> = Promise.resolve();

scope.onmessage = (event) => {
  const message = event.data;
  queue = queue.then(() => handle(message));
};

async function handle(message: ToScanner): Promise<void> {
  if (message.type === 'load') {
    loading ??= load();
    try {
      const { backend } = await loading;
      post({ type: 'ready', backend });
    } catch (error) {
      loading = null;
      post({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  const { id } = message;
  try {
    if (!loading) throw new Error('The tile scanner isn’t loaded');
    const { ort, finder, reader } = await loading;
    const started = performance.now();
    if (message.type === 'find') {
      const size = message.letterbox.size;
      const input = new ort.Tensor('float32', rgbaToTensor(new Uint8ClampedArray(message.pixels), size), [1, 3, size, size]);
      const result = await finder.run({ [finder.inputNames[0]]: input });
      const output = result[finder.outputNames[0]];
      const boxes = tileBoxes(output.data as Float32Array, output.dims[2], message.letterbox);
      input.dispose();
      output.dispose();
      post({ type: 'found', id, boxes, ms: performance.now() - started });
      return;
    }
    const { count } = message;
    const plane = READER_SIZE * READER_SIZE;
    const rgba = new Uint8ClampedArray(message.pixels);
    const data = new Float32Array(count * 3 * plane);
    for (let i = 0; i < count; i++) data.set(rgbaToTensor(rgba.subarray(i * plane * 4, (i + 1) * plane * 4), READER_SIZE), i * 3 * plane);
    const input = new ort.Tensor('float32', data, [count, 3, READER_SIZE, READER_SIZE]);
    const result = await reader.run({ [reader.inputNames[0]]: input });
    const numbers = new Float32Array(result.number.data as Float32Array);
    const colours = new Float32Array(result.colour.data as Float32Array);
    input.dispose();
    result.number.dispose();
    result.colour.dispose();
    post({ type: 'read', id, numbers, colours, ms: performance.now() - started }, [numbers.buffer, colours.buffer]);
  } catch (error) {
    post({ type: 'request-failed', id, message: error instanceof Error ? error.message : String(error) });
  }
}
