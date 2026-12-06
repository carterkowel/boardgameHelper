// How the card model is run. Shared by the background thread and the tests, so the tests load the model
// exactly as the app does.
import type { InferenceSession } from 'onnxruntime-web';

/** Where the model runs: the graphics chip (WebGPU) or the processor (WebAssembly). */
export type Backend = 'webgpu' | 'wasm';

/** Model input size for each backend: bigger pictures find smaller corners, but take longer. */
export const INPUT_SIZE: Record<Backend, number> = { webgpu: 640, wasm: 480 };

export function sessionOptions(backend: Backend): InferenceSession.SessionOptions {
  return {
    executionProviders: [backend],
    graphOptimizationLevel: 'all',
    // The model's weights are stored as int8 to make the download smaller. This turns them back into
    // ordinary float weights once, at load time, instead of on every picture.
    extra: { session: { disable_quant_qdq: '1' } },
  };
}
