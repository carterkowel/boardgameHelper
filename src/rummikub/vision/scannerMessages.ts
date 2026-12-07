// Messages between the page and the tile scanner's background thread.
import type { Detection, Letterbox } from '../../shared/vision/boxes.ts';
import type { Backend } from '../../shared/vision/runtime.ts';

export type ToScanner =
  | { readonly type: 'load' }
  /** Find tiles: RGBA pixels of the square finder input (letterbox.size × letterbox.size). */
  | { readonly type: 'find'; readonly id: number; readonly pixels: ArrayBuffer; readonly letterbox: Letterbox }
  /** Read tiles: `count` RGBA squares of READER_SIZE × READER_SIZE, one after another. */
  | { readonly type: 'read'; readonly id: number; readonly pixels: ArrayBuffer; readonly count: number };

export type FromScanner =
  | { readonly type: 'progress'; readonly fraction: number }
  | { readonly type: 'ready'; readonly backend: Backend }
  | { readonly type: 'failed'; readonly message: string }
  | { readonly type: 'found'; readonly id: number; readonly boxes: readonly Detection[]; readonly ms: number }
  /** For each tile, 14 number scores (1–13, joker) and 4 colour scores, before softmax. */
  | { readonly type: 'read'; readonly id: number; readonly numbers: Float32Array; readonly colours: Float32Array; readonly ms: number }
  | { readonly type: 'request-failed'; readonly id: number; readonly message: string };
