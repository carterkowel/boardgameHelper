// Running ONNX models in the browser: where they run, how they're set up and how their files are
// downloaded. Shared by the card and tile scanners' background threads (and their tests).
import type { InferenceSession } from 'onnxruntime-web';

/** Where a model runs: the graphics chip (WebGPU) or the processor (WebAssembly). */
export type Backend = 'webgpu' | 'wasm';

export function sessionOptions(backend: Backend): InferenceSession.SessionOptions {
  return {
    executionProviders: [backend],
    graphOptimizationLevel: 'all',
    // The model's weights are stored as int8 to make the download smaller. This turns them back into
    // ordinary float weights once, at load time, instead of on every picture.
    extra: { session: { disable_quant_qdq: '1' } },
  };
}

/** Download a file, reporting bytes as they arrive. */
export async function download(url: string, onBytes: (bytes: number) => void): Promise<Uint8Array> {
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

export async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return false;
  try {
    return (await gpu.requestAdapter()) != null;
  } catch {
    return false;
  }
}
