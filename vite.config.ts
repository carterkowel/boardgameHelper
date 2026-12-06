import { statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

const require = createRequire(import.meta.url);
const bytes = (path: string) => statSync(path).size;

// Sizes of the card reader's downloads, for its progress bar. (Servers may compress them in transit,
// so the sizes in the response headers can't be used.)
const scanFileBytes = {
  model: bytes(fileURLToPath(new URL('./src/cribbage/vision/model/cards-gen3-w8.onnx', import.meta.url))),
  cpuWasm: bytes(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')),
  gpuWasm: bytes(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm')),
};

export default defineConfig(({ mode }) => ({
  // Relative asset paths so the built site works from any folder (e.g. GitHub Pages).
  base: './',
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  define: {
    __SCAN_FILE_BYTES__: JSON.stringify(scanFileBytes),
  },
  // The card reader's background thread is an ES module (ONNX Runtime needs import.meta).
  worker: {
    format: 'es',
  },
  test: {
    // The exhaustive reference-scorer test takes about 5 minutes; run it with `npm run test:exhaustive`.
    exclude: mode === 'exhaustive' ? configDefaults.exclude : [...configDefaults.exclude, '**/*.exhaustive.test.ts'],
  },
}));
