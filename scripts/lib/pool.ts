// Run jobs across worker threads (one per CPU core, minus one, or THREADS=n), returning results in job order.
import os from 'node:os';
import { Worker } from 'node:worker_threads';

export async function runPool<J, R>(workerUrl: URL, jobs: readonly J[], label: string): Promise<R[]> {
  const cores = Number(process.env.THREADS) || os.cpus().length - 1;
  const threads = Math.max(1, Math.min(jobs.length, cores));
  const results = new Array<R>(jobs.length);
  let next = 0;
  let done = 0;
  const started = Date.now();
  const report = () => {
    const secs = ((Date.now() - started) / 1000).toFixed(0);
    process.stdout.write(`\r  ${label}: ${done}/${jobs.length} jobs (${secs}s)   `);
  };
  const runWorker = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(workerUrl);
      worker.on('error', reject);
      const feed = () => {
        if (next >= jobs.length) {
          void worker.terminate().then(() => resolve());
          return;
        }
        const id = next++;
        worker.once('message', (result: R) => {
          results[id] = result;
          done++;
          report();
          feed();
        });
        worker.postMessage(jobs[id]);
      };
      feed();
    });
  await Promise.all(Array.from({ length: threads }, runWorker));
  process.stdout.write('\n');
  return results;
}

/** Deterministic seed from a few integers. */
export function seedOf(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/** Format numbers for a generated TypeScript file, `perLine` to a line. */
export function formatArray(values: readonly number[], perLine: number, decimals: number): string {
  const lines: string[] = [];
  for (let i = 0; i < values.length; i += perLine) {
    lines.push('  ' + values.slice(i, i + perLine).map((v) => Number(v.toFixed(decimals))).join(', ') + ',');
  }
  return `[\n${lines.join('\n')}\n]`;
}
