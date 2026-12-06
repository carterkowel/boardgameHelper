// Messages between the page and the card reader's background thread.
import type { Detection, Letterbox } from './detect.ts';
import type { Backend } from './session.ts';

export type ToReader =
  | { readonly type: 'load' }
  /** RGBA pixels of the square model input (letterbox.size × letterbox.size). */
  | { readonly type: 'detect'; readonly id: number; readonly pixels: ArrayBuffer; readonly letterbox: Letterbox };

export type FromReader =
  | { readonly type: 'progress'; readonly fraction: number }
  | { readonly type: 'ready'; readonly backend: Backend; readonly size: number }
  | { readonly type: 'failed'; readonly message: string }
  | { readonly type: 'detections'; readonly id: number; readonly detections: readonly Detection[]; readonly ms: number }
  | { readonly type: 'detect-failed'; readonly id: number; readonly message: string };
