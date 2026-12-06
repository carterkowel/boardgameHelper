// Turning the card model's raw output into cards. Pure functions (no browser APIs), so they're easy to test.
//
// The model is a YOLO11 object detector that finds the printed corner of each card (the rank and suit
// in the corner), 52 classes. A card shows up to two corners, and a deck has each card once, so all the
// corners of one class are the same card.
import { type Card, parseCard } from '../core/cards.ts';

/** The model's classes, in the order of its output rows. */
export const CARD_CLASSES = [
  '10C', '10D', '10H', '10S', '2C', '2D', '2H', '2S', '3C', '3D', '3H', '3S', '4C', '4D', '4H', '4S',
  '5C', '5D', '5H', '5S', '6C', '6D', '6H', '6S', '7C', '7D', '7H', '7S', '8C', '8D', '8H', '8S',
  '9C', '9D', '9H', '9S', 'AC', 'AD', 'AH', 'AS', 'JC', 'JD', 'JH', 'JS', 'KC', 'KD', 'KH', 'KS',
  'QC', 'QD', 'QH', 'QS',
] as const;

const CLASS_CARDS: readonly Card[] = CARD_CLASSES.map((name) => parseCard(name));

/** A box around one card corner, in the pixels of whatever image it refers to. */
export interface Detection {
  readonly cls: number;
  readonly score: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** How an image was scaled and padded into the square model input ("letterboxing"). */
export interface Letterbox {
  readonly size: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  readonly padX: number;
  readonly padY: number;
}

export function letterboxFor(imageWidth: number, imageHeight: number, size: number): Letterbox {
  const scale = Math.min(size / imageWidth, size / imageHeight);
  const width = Math.round(imageWidth * scale);
  const height = Math.round(imageHeight * scale);
  return { size, scale, width, height, padX: Math.floor((size - width) / 2), padY: Math.floor((size - height) / 2) };
}

/** RGBA pixels of the square model input to the planar RGB floats (0–1) the model takes. */
export function rgbaToTensor(rgba: ArrayLike<number>, size: number): Float32Array {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0, p = 0; p < plane; i += 4, p++) {
    out[p] = rgba[i] / 255;
    out[plane + p] = rgba[i + 1] / 255;
    out[2 * plane + p] = rgba[i + 2] / 255;
  }
  return out;
}

/**
 * Read the model output: shape [1, 4 + classes, anchors], each anchor a box centre and size followed by one
 * score per class. Keeps each anchor's best class if it scores at least `minScore`. Boxes are in model-input pixels.
 */
export function decodeOutput(data: ArrayLike<number>, anchors: number, minScore: number, classes = CARD_CLASSES.length): Detection[] {
  const out: Detection[] = [];
  for (let a = 0; a < anchors; a++) {
    let best = -1;
    let score = minScore;
    for (let c = 0; c < classes; c++) {
      const s = data[(4 + c) * anchors + a];
      if (s >= score) {
        score = s;
        best = c;
      }
    }
    if (best < 0) continue;
    const cx = data[a];
    const cy = data[anchors + a];
    const w = data[2 * anchors + a];
    const h = data[3 * anchors + a];
    out.push({ cls: best, score, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 });
  }
  return out;
}

export function iou(a: Detection, b: Detection): number {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter);
}

/**
 * Remove overlapping boxes, keeping the highest-scoring one. Overlap is checked across classes too: two
 * classes on the same corner (a 7♥ also read as 7♣) is one corner read two ways, not two cards.
 */
export function nonMaxSuppression(detections: readonly Detection[], maxOverlap = 0.5): Detection[] {
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  const kept: Detection[] = [];
  for (const d of sorted) {
    if (kept.every((k) => iou(k, d) <= maxOverlap)) kept.push(d);
  }
  return kept;
}

/** Map a box from model-input pixels back to the original image. */
export function unletterbox(d: Detection, lb: Letterbox): Detection {
  const x = (v: number) => Math.min(lb.width, Math.max(0, v - lb.padX)) / lb.scale;
  const y = (v: number) => Math.min(lb.height, Math.max(0, v - lb.padY)) / lb.scale;
  return { ...d, x1: x(d.x1), y1: y(d.y1), x2: x(d.x2), y2: y(d.y2) };
}

/** Everything between the raw model output and corner boxes in image pixels. */
export function detectionsFromOutput(data: ArrayLike<number>, anchors: number, lb: Letterbox, minScore: number): Detection[] {
  return nonMaxSuppression(decodeOutput(data, anchors, minScore)).map((d) => unletterbox(d, lb));
}

/** A card found in one frame: its best corner's score and where that corner is. */
export interface SeenCard {
  readonly card: Card;
  readonly score: number;
  /** Centre of the card's best corner box, in image pixels. */
  readonly x: number;
  readonly y: number;
}

export function cardOfClass(cls: number): Card {
  return CLASS_CARDS[cls];
}

/** One card per class (a deck has each card once), from its best-scoring corner, in reading order. */
export function cardsFromDetections(detections: readonly Detection[]): SeenCard[] {
  const best = new Map<number, Detection>();
  for (const d of detections) {
    const current = best.get(d.cls);
    if (!current || d.score > current.score) best.set(d.cls, d);
  }
  return [...best.values()]
    .map((d) => ({ card: CLASS_CARDS[d.cls], score: d.score, x: (d.x1 + d.x2) / 2, y: (d.y1 + d.y2) / 2 }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
}
