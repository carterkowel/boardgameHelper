import { describe, expect, it } from 'vitest';
import { cardLabel } from '../core/cards.ts';
import {
  CARD_CLASSES, type Detection, cardOfClass, cardsFromDetections, decodeOutput, detectionsFromOutput, iou, letterboxFor,
  nonMaxSuppression, rgbaToTensor, unletterbox,
} from './detect.ts';

const box = (cls: number, score: number, x1: number, y1: number, x2: number, y2: number): Detection => ({ cls, score, x1, y1, x2, y2 });
const classOf = (name: string) => CARD_CLASSES.indexOf(name as (typeof CARD_CLASSES)[number]);

/** A fake model output: [4 + 52 rows] × anchors, with the given anchors filled in. */
function output(anchors: number, filled: { a: number; cx: number; cy: number; w: number; h: number; scores: Record<number, number> }[]): Float32Array {
  const data = new Float32Array((4 + CARD_CLASSES.length) * anchors);
  for (const f of filled) {
    data[f.a] = f.cx;
    data[anchors + f.a] = f.cy;
    data[2 * anchors + f.a] = f.w;
    data[3 * anchors + f.a] = f.h;
    for (const [cls, score] of Object.entries(f.scores)) data[(4 + Number(cls)) * anchors + f.a] = score;
  }
  return data;
}

describe('card classes', () => {
  it('maps all 52 classes to 52 different cards', () => {
    const labels = CARD_CLASSES.map((_, i) => cardLabel(cardOfClass(i)));
    expect(new Set(labels).size).toBe(52);
    expect(cardLabel(cardOfClass(classOf('10H')))).toBe('10♥');
    expect(cardLabel(cardOfClass(classOf('QS')))).toBe('Q♠');
  });
});

describe('letterboxing', () => {
  it('fits a wide picture across, with grey bars above and below', () => {
    expect(letterboxFor(1280, 720, 640)).toEqual({ size: 640, scale: 0.5, width: 640, height: 360, padX: 0, padY: 140 });
  });

  it('fits a tall picture down, centred', () => {
    const lb = letterboxFor(300, 600, 480);
    expect([lb.scale, lb.width, lb.height, lb.padX, lb.padY]).toEqual([0.8, 240, 480, 120, 0]);
  });

  it('maps boxes back to the original picture and keeps them inside it', () => {
    const lb = letterboxFor(1280, 720, 640);
    expect(unletterbox(box(0, 1, 10, 150, 20, 160), lb)).toMatchObject({ x1: 20, y1: 20, x2: 40, y2: 40 });
    // A box reaching into the grey bar is cut off at the picture's edge.
    expect(unletterbox(box(0, 1, -5, 100, 700, 600), lb)).toMatchObject({ x1: 0, y1: 0, x2: 1280, y2: 720 });
  });

  it('turns RGBA pixels into planes of red, green and blue from 0 to 1', () => {
    const rgba = [255, 0, 51, 255, 0, 255, 102, 255, 0, 0, 0, 255, 255, 255, 255, 255];
    expect([...rgbaToTensor(rgba, 2)].map((v) => Math.round(v * 100) / 100)).toEqual([1, 0, 0, 1, 0, 1, 0, 1, 0.2, 0.4, 0, 1]);
  });
});

describe('reading the model output', () => {
  it('keeps each anchor’s best class when it scores enough', () => {
    const data = output(4, [
      { a: 1, cx: 100, cy: 50, w: 20, h: 30, scores: { [classOf('5H')]: 0.9, [classOf('5D')]: 0.4 } },
      { a: 3, cx: 10, cy: 10, w: 4, h: 4, scores: { [classOf('KS')]: 0.2 } },
    ]);
    expect(decodeOutput(data, 4, 0.25)).toEqual([box(classOf('5H'), expect.closeTo(0.9, 5) as unknown as number, 90, 35, 110, 65)]);
  });

  it('removes overlapping boxes, even of different classes, keeping the surest', () => {
    const kept = nonMaxSuppression([
      box(1, 0.6, 0, 0, 10, 10),
      box(2, 0.9, 1, 1, 11, 11), // the same corner read another way
      box(3, 0.7, 50, 50, 60, 60),
    ]);
    expect(kept.map((d) => d.cls)).toEqual([2, 3]);
    expect(iou(box(0, 1, 0, 0, 10, 10), box(0, 1, 5, 0, 15, 10))).toBeCloseTo(1 / 3);
    expect(iou(box(0, 1, 0, 0, 10, 10), box(0, 1, 20, 20, 30, 30))).toBe(0);
  });

  it('goes from raw output to boxes in picture pixels', () => {
    const lb = letterboxFor(1280, 720, 640);
    const data = output(2, [{ a: 0, cx: 320, cy: 320, w: 20, h: 20, scores: { [classOf('AS')]: 0.8 } }]);
    const [d] = detectionsFromOutput(data, 2, lb, 0.5);
    expect(d).toMatchObject({ cls: classOf('AS'), x1: 620, y1: 340, x2: 660, y2: 380 });
  });
});

describe('cards from corners', () => {
  it('counts a card once even when both its corners show, and lists cards left to right', () => {
    const cards = cardsFromDetections([
      box(classOf('7C'), 0.7, 300, 0, 320, 20),
      box(classOf('2D'), 0.8, 100, 0, 120, 20),
      box(classOf('7C'), 0.9, 500, 200, 520, 220), // the 7♣'s other corner, read more surely
    ]);
    expect(cards.map((c) => [cardLabel(c.card), c.score])).toEqual([['2♦', 0.8], ['7♣', 0.9]]);
    expect(cards[1]).toMatchObject({ x: 510, y: 210 });
  });
});
