// The page's side of the card reader: starts the background thread, hands it pictures and gets back the
// card corners it found. Also grabs pictures from the camera preview or a photo.
import { type Detection, type Letterbox, letterboxFor } from './detect.ts';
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

/** A picture ready for the reader: the square model input and how the original was fitted into it. */
export interface Frame {
  readonly pixels: ArrayBuffer;
  readonly letterbox: Letterbox;
}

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

let canvas: HTMLCanvasElement | null = null;

function draw(size: number, paint: (ctx: CanvasRenderingContext2D) => void): ArrayBuffer {
  canvas ??= document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Can’t read pictures in this browser');
  ctx.fillStyle = 'rgb(114, 114, 114)'; // the grey the model was trained with around pictures
  ctx.fillRect(0, 0, size, size);
  paint(ctx);
  return ctx.getImageData(0, 0, size, size).data.buffer;
}

/** The largest centred square of the camera picture: what the viewfinder shows. Boxes come back in its pixels. */
export function squareOf(width: number, height: number): { readonly x: number; readonly y: number; readonly side: number } {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

/** Grab the viewfinder square from the camera preview. Returns null until the camera is showing a picture. */
export function grabSquare(video: HTMLVideoElement, size: number): Frame | null {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  const { x, y, side } = squareOf(video.videoWidth, video.videoHeight);
  const pixels = draw(size, (ctx) => ctx.drawImage(video, x, y, side, side, 0, 0, size, size));
  return { pixels, letterbox: letterboxFor(side, side, size) };
}

/** Grab a whole photo, shrunk to fit the square model input. */
export function grabWhole(image: ImageBitmap, size: number): Frame {
  const letterbox = letterboxFor(image.width, image.height, size);
  const pixels = draw(size, (ctx) => ctx.drawImage(image, letterbox.padX, letterbox.padY, letterbox.width, letterbox.height));
  return { pixels, letterbox };
}
