// Turning the card model's raw output into cards. Pure functions (no browser APIs), so they're easy to test.
//
// The model is a YOLO11 object detector that finds the printed corner of each card (the rank and suit
// in the corner), 52 classes. A card shows up to two corners, and a deck has each card once, so all the
// corners of one class are the same card.
import { type Card, parseCard } from '../core/cards.ts';
import { type Detection, type Letterbox, decodeOutput as decodeBoxes, nonMaxSuppression, unletterbox } from '../../shared/vision/boxes.ts';

/** The model's classes, in the order of its output rows. */
export const CARD_CLASSES = [
  '10C', '10D', '10H', '10S', '2C', '2D', '2H', '2S', '3C', '3D', '3H', '3S', '4C', '4D', '4H', '4S',
  '5C', '5D', '5H', '5S', '6C', '6D', '6H', '6S', '7C', '7D', '7H', '7S', '8C', '8D', '8H', '8S',
  '9C', '9D', '9H', '9S', 'AC', 'AD', 'AH', 'AS', 'JC', 'JD', 'JH', 'JS', 'KC', 'KD', 'KH', 'KS',
  'QC', 'QD', 'QH', 'QS',
] as const;

const CLASS_CARDS: readonly Card[] = CARD_CLASSES.map((name) => parseCard(name));

export { type Detection, type Letterbox, iou, letterboxFor, nonMaxSuppression, rgbaToTensor, unletterbox } from '../../shared/vision/boxes.ts';

/** Read the card model's output: see the shared decodeOutput. */
export function decodeOutput(data: ArrayLike<number>, anchors: number, minScore: number, classes = CARD_CLASSES.length): Detection[] {
  return decodeBoxes(data, anchors, minScore, classes);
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
