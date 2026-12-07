// The page's side of the card reader: starts the background thread, hands it pictures and gets back the
// card corners it found. Also grabs pictures from the camera preview or a photo.
import type { Frame } from '../../shared/vision/frames.ts';
import type { Detection } from './detect.ts';
import type { FromReader, ToReader } from './readerMessages.ts';
import type { Backend } from './session.ts';

export type { Backend } from './session.ts';

export type ReaderStatus =
  | { readonly step: 'loading'; readonly fraction: number }
  | { readonly step: 'ready'; readonly backend: Backend; readonly size: number }
  | { readonly step: 'failed'; readonly message: string };

export interface DetectResult {
  readonly detections: readonly Detection[];
  /** How long the reader took. */
  readonly ms: number;
}

export interface CardReader {
  readonly status: ReaderStatus;
  /** Be told whenever the status changes. Returns a function that stops it. */
  subscribe(listener: (status: ReaderStatus) => void): () => void;
  /** Find card corners in a picture from `grabSquare` or `grabWhole`. Needs the reader to be ready. */
  detect(frame: Frame): Promise<DetectResult>;
}

export { type Frame, grabSquare, grabWhole, squareOf } from '../../shared/vision/frames.ts';

class WorkerReader implements CardReader {
  status: ReaderStatus = { step: 'loading', fraction: 0 };
  private readonly worker: Worker;
  private readonly listeners = new Set<(status: ReaderStatus) => void>();
  private readonly pending = new Map<number, { resolve: (r: DetectResult) => void; reject: (e: Error) => void }>();
  private nextId = 1;

  constructor() {
    this.worker = new Worker(new URL('./scanWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<FromReader>) => this.receive(event.data);
    this.worker.onerror = (event) => this.fail(event.message || 'The card reader stopped');
    this.send({ type: 'load' });
  }

  subscribe(listener: (status: ReaderStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  detect(frame: Frame): Promise<DetectResult> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ type: 'detect', id, pixels: frame.pixels, letterbox: frame.letterbox }, [frame.pixels]);
    });
  }

  private send(message: ToReader, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  private setStatus(status: ReaderStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  private fail(message: string): void {
    this.setStatus({ step: 'failed', message });
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
    this.worker.terminate();
    if (shared === this) shared = null; // the next scan starts a fresh reader
  }

  private receive(message: FromReader): void {
    switch (message.type) {
      case 'progress':
        this.setStatus({ step: 'loading', fraction: message.fraction });
        break;
      case 'ready':
        this.setStatus({ step: 'ready', backend: message.backend, size: message.size });
        break;
      case 'failed':
        this.fail(message.message);
        break;
      case 'detections':
      case 'detect-failed': {
        const request = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (!request) break;
        if (message.type === 'detections') request.resolve({ detections: message.detections, ms: message.ms });
        else request.reject(new Error(message.message));
        break;
      }
    }
  }
}

let shared: CardReader | null = null;

/** The card reader, started on first use and kept for the rest of the visit (loading it takes a while). */
export function getCardReader(): CardReader {
  shared ??= new WorkerReader();
  return shared;
}

/** Wait until the reader is ready. Rejects if it fails to load. */
export function whenReady(reader: CardReader): Promise<{ readonly backend: Backend; readonly size: number }> {
  return new Promise((resolve, reject) => {
    const check = (status: ReaderStatus): boolean => {
      if (status.step === 'ready') resolve(status);
      else if (status.step === 'failed') reject(new Error(status.message));
      else return false;
      return true;
    };
    if (check(reader.status)) return;
    const stop = reader.subscribe((status) => {
      if (check(status)) stop();
    });
  });
}
