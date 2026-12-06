// The card reader, in a background thread so the camera preview and the page stay smooth.
//
// It downloads the model and ONNX Runtime once (the service worker keeps them for next time), then reads
// one picture at a time. The phone's graphics chip (WebGPU) is used when there is one, since it's many
// times faster; otherwise the processor (WebAssembly) reads smaller pictures.
import type * as Ort from 'onnxruntime-web';
import gpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import cpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { detectionsFromOutput, rgbaToTensor } from './detect.ts';
import modelUrl from './model/cards-gen3-w8.onnx?url';
import type { FromReader, ToReader } from './readerMessages.ts';
import { type Backend, INPUT_SIZE, sessionOptions } from './session.ts';

declare const __SCAN_FILE_BYTES__: { readonly model: number; readonly cpuWasm: number; readonly gpuWasm: number };

/** Lowest score worth sending back. The page decides what counts. */
const MIN_SCORE = 0.3;

const scope = self as unknown as {
  postMessage(message: FromReader): void;
  onmessage: ((event: MessageEvent<ToReader>) => void) | null;
};
const post = (message: FromReader) => scope.postMessage(message);

interface Loaded {
  readonly ort: typeof Ort;
  readonly session: Ort.InferenceSession;
  readonly backend: Backend;
  readonly size: number;
}

let loading: Promise<Loaded> | null = null;

/** Download a file, reporting bytes as they arrive. */
async function download(url: string, onBytes: (bytes: number) => void): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return (await gpu.requestAdapter()) != null;
  } catch {
    return false;
  }
}

async function startSession(backend: Backend, model: Uint8Array, wasm: Uint8Array): Promise<Loaded> {
  const ort = backend === 'webgpu' ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which GitHub Pages can't turn on
  ort.env.wasm.proxy = false; // already off the main thread
  ort.env.wasm.wasmBinary = wasm;
  const session = await ort.InferenceSession.create(model, sessionOptions(backend));
  const size = INPUT_SIZE[backend];
  // The first run is slow (the graphics chip compiles its programs), so do it now, on a grey picture.
  const blank = new ort.Tensor('float32', new Float32Array(3 * size * size).fill(114 / 255), [1, 3, size, size]);
  const result = await session.run({ [session.inputNames[0]]: blank });
  const output = result[session.outputNames[0]];
  if (output.dims.length !== 3 || output.dims[1] !== 56) throw new Error(`Unexpected model output ${output.dims.join('×')}`);
  return { ort, session, backend, size };
}

async function load(): Promise<Loaded> {
  const gpu = await hasWebGpu();
  const sizes = __SCAN_FILE_BYTES__;
  let total = sizes.model + (gpu ? sizes.gpuWasm : sizes.cpuWasm);
  let received = 0;
  let reported = -1;
  const progress = (bytes: number) => {
    received += bytes;
    const fraction = Math.min(1, received / total);
    // Report each whole percent, not every chunk.
    if (Math.floor(fraction * 100) !== reported) {
      reported = Math.floor(fraction * 100);
      post({ type: 'progress', fraction });
    }
  };
  const [model, wasm] = await Promise.all([download(modelUrl, progress), download(gpu ? gpuWasmUrl : cpuWasmUrl, progress)]);
  if (gpu) {
    try {
      return await startSession('webgpu', model, wasm);
    } catch (error) {
      // Some graphics chips can't run the model: use the processor instead.
      console.warn('WebGPU card reader failed, using WebAssembly instead.', error);
      total += sizes.cpuWasm;
    }
  }
  const cpuWasm = gpu ? await download(cpuWasmUrl, progress) : wasm;
  return startSession('wasm', model, cpuWasm);
}

// Requests are handled one at a time, in order.
let queue: Promise<void> = Promise.resolve();

scope.onmessage = (event) => {
  const message = event.data;
  queue = queue.then(() => handle(message));
};

async function handle(message: ToReader): Promise<void> {
  if (message.type === 'load') {
    loading ??= load();
    try {
      const { backend, size } = await loading;
      post({ type: 'ready', backend, size });
    } catch (error) {
      loading = null;
      post({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  const { id, pixels, letterbox } = message;
  try {
    if (!loading) throw new Error('The card reader isn’t loaded');
    const { ort, session } = await loading;
    const size = letterbox.size;
    const started = performance.now();
    const input = new ort.Tensor('float32', rgbaToTensor(new Uint8ClampedArray(pixels), size), [1, 3, size, size]);
    const result = await session.run({ [session.inputNames[0]]: input });
    const output = result[session.outputNames[0]];
    const detections = detectionsFromOutput(output.data as Float32Array, output.dims[2], letterbox, MIN_SCORE);
    input.dispose();
    output.dispose();
    post({ type: 'detections', id, detections, ms: performance.now() - started });
  } catch (error) {
    post({ type: 'detect-failed', id, message: error instanceof Error ? error.message : String(error) });
  }
}
