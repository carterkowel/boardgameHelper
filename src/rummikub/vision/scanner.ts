// The page's side of the tile scanner: starts the background thread, then turns a photo into tile readings.
//
// A photo is looked at whole first. When the tiles in it are small (a photo of the whole table), it's looked at
// again in overlapping parts, so each tile is big enough to find. Then a square around each tile is cut from the
// full-size photo and read.
import type { Detection } from '../../shared/vision/boxes.ts';
import { type Frame, grabRegion, grabSquares, grabWhole } from '../../shared/vision/frames.ts';
import type { Backend } from '../../shared/vision/runtime.ts';
import type { FromScanner, ToScanner } from './scannerMessages.ts';
import {
  FINDER_SIZE, READER_SIZE, SMALL_TILE, type TileRead, closerLooks, mergeLooks, readerSquare, readsFrom, typicalTileSize,
  wholeTilesIn,
} from './tiles.ts';

export type { Backend } from '../../shared/vision/runtime.ts';

export type ScannerStatus =
  | { readonly step: 'loading'; readonly fraction: number }
  | { readonly step: 'ready'; readonly backend: Backend }
  | { readonly step: 'failed'; readonly message: string };

/** The reader's raw scores: 14 number scores and 4 colour scores for each tile. */
export interface RawReads {
  readonly numbers: Float32Array;
  readonly colours: Float32Array;
}

export interface TileScanner {
  readonly status: ScannerStatus;
  /** Be told whenever the status changes. Returns a function that stops it. */
  subscribe(listener: (status: ScannerStatus) => void): () => void;
  /** Find the tiles in a picture. Boxes come back in the pixels of what was grabbed. */
  find(frame: Frame): Promise<readonly Detection[]>;
  /** Read `count` squares of READER_SIZE x READER_SIZE RGBA pixels, one after another. */
  read(pixels: ArrayBuffer, count: number): Promise<RawReads>;
}

type Request = { readonly resolve: (message: FromScanner) => void; readonly reject: (error: Error) => void };

class WorkerScanner implements TileScanner {
  status: ScannerStatus = { step: 'loading', fraction: 0 };
  private readonly worker: Worker;
  private readonly listeners = new Set<(status: ScannerStatus) => void>();
  private readonly pending = new Map<number, Request>();
  private nextId = 1;

  constructor() {
    this.worker = new Worker(new URL('./scanWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<FromScanner>) => this.receive(event.data);
    this.worker.onerror = (event) => this.fail(event.message || 'The tile scanner stopped');
    this.send({ type: 'load' });
  }

  subscribe(listener: (status: ScannerStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async find(frame: Frame): Promise<readonly Detection[]> {
    const id = this.nextId++;
    const reply = await this.request(id, { type: 'find', id, pixels: frame.pixels, letterbox: frame.letterbox }, [frame.pixels]);
    return reply.type === 'found' ? reply.boxes : [];
  }

  async read(pixels: ArrayBuffer, count: number): Promise<RawReads> {
    const id = this.nextId++;
    const reply = await this.request(id, { type: 'read', id, pixels, count }, [pixels]);
    if (reply.type !== 'read') throw new Error('The tile scanner gave an unexpected answer');
    return { numbers: reply.numbers, colours: reply.colours };
  }

  private request(id: number, message: ToScanner, transfer: Transferable[]): Promise<FromScanner> {
    if (this.status.step === 'failed') return Promise.reject(new Error(this.status.message));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send(message, transfer);
    });
  }

  private send(message: ToScanner, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  private setStatus(status: ScannerStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  private fail(message: string): void {
    this.setStatus({ step: 'failed', message });
    for (const { reject } of this.pending.values()) reject(new Error(message));
    this.pending.clear();
    this.worker.terminate();
    if (shared === this) shared = null; // the next scan starts a fresh scanner
  }

  private receive(message: FromScanner): void {
    switch (message.type) {
      case 'progress':
        this.setStatus({ step: 'loading', fraction: message.fraction });
        break;
      case 'ready':
        this.setStatus({ step: 'ready', backend: message.backend });
        break;
      case 'failed':
        this.fail(message.message);
        break;
      case 'found':
      case 'read':
      case 'request-failed': {
        const request = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (!request) break;
        if (message.type === 'request-failed') request.reject(new Error(message.message));
        else request.resolve(message);
        break;
      }
    }
  }
}

let shared: TileScanner | null = null;

/** The tile scanner, started on first use and kept for the rest of the visit (loading it takes a while). */
export function getTileScanner(): TileScanner {
  shared ??= new WorkerScanner();
  return shared;
}

/** Wait until the scanner is ready. Rejects if it fails to load. */
export function whenReady(scanner: TileScanner): Promise<Backend> {
  return new Promise((resolve, reject) => {
    const check = (status: ScannerStatus): boolean => {
      if (status.step === 'ready') resolve(status.backend);
      else if (status.step === 'failed') reject(new Error(status.message));
      else return false;
      return true;
    };
    if (check(scanner.status)) return;
    const stop = scanner.subscribe((status) => {
      if (check(status)) stop();
    });
  });
}

/** Everything read from one photo. */
export interface PhotoScan {
  readonly reads: readonly TileRead[];
  /** The photo's size: the boxes are in its pixels. */
  readonly width: number;
  readonly height: number;
  /** How many looks the finder took (1, or more when the tiles were small). */
  readonly looks: number;
  readonly ms: number;
}

/** The reader takes this many tiles at a time. */
const READ_BATCH = 64;

/** Find and read every tile in a photo. */
export async function scanPhoto(scanner: TileScanner, image: ImageBitmap, onStep?: (step: 'finding' | 'reading') => void): Promise<PhotoScan> {
  const started = performance.now();
  const { width, height } = image;
  const longest = Math.max(width, height);
  onStep?.('finding');
  const whole = await scanner.find(grabWhole(image, FINDER_SIZE, true));
  const size = typicalTileSize(whole);
  let boxes: readonly Detection[] = whole;
  let looks = 1;
  // Tiles this small in the whole look (or none found at all) get a closer look in parts of the photo.
  if (longest > FINDER_SIZE * 1.25 && (size === 0 || (size * FINDER_SIZE) / longest < SMALL_TILE)) {
    const regions = closerLooks(width, height, size || longest / 30);
    if (regions.length > 1) {
      const found: Detection[][] = [[...whole]];
      for (const region of regions) {
        const part = await scanner.find(grabRegion(image, region, FINDER_SIZE));
        found.push(wholeTilesIn(part, region, width, height));
      }
      boxes = mergeLooks(found);
      looks += regions.length;
    }
  }
  onStep?.('reading');
  const reads: TileRead[] = [];
  for (let from = 0; from < boxes.length; from += READ_BATCH) {
    const batch = boxes.slice(from, from + READ_BATCH);
    const raw = await scanner.read(grabSquares(image, batch.map(readerSquare), READER_SIZE), batch.length);
    reads.push(...readsFrom(batch, raw.numbers, raw.colours));
  }
  return { reads, width, height, looks, ms: performance.now() - started };
}
