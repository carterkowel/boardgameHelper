// How the card model is run. Shared by the background thread and the tests, so the tests load the model
// exactly as the app does.
import type { Backend } from '../../shared/vision/runtime.ts';

export { type Backend, sessionOptions } from '../../shared/vision/runtime.ts';

/** Model input size for each backend: bigger pictures find smaller corners, but take longer. */
export const INPUT_SIZE: Record<Backend, number> = { webgpu: 640, wasm: 480 };
