// Pictures for the scanners' models: drawn on a canvas at the model's input size, as RGBA pixels. Shared by
// the card and tile scanners.
import { type Letterbox, letterboxFor } from './boxes.ts';

/** A picture ready for a detector: the square model input and how the original was fitted into it. */
export interface Frame {
  readonly pixels: ArrayBuffer;
  readonly letterbox: Letterbox;
}

/** A part of a picture, in its pixels. */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

let canvas: HTMLCanvasElement | null = null;
const GREY = 'rgb(114, 114, 114)'; // the grey the models were trained with around pictures

function draw(size: number, paint: (ctx: CanvasRenderingContext2D) => void): ArrayBuffer {
  canvas ??= document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Can’t read pictures in this browser');
  ctx.fillStyle = GREY;
  ctx.fillRect(0, 0, size, size);
  paint(ctx);
  return ctx.getImageData(0, 0, size, size).data.buffer;
}

const halves: HTMLCanvasElement[] = [];

/**
 * Draw part of a picture shrunk into `to`, smoothly. A canvas shrinks a picture by sampling only a few of its
 * pixels, so a big reduction skips most of them and thin lines break up. Halving it in steps first averages
 * every pixel, like the smooth resizing the tile models were trained on. (Grey where the part runs off the picture.)
 */
function drawSmooth(ctx: CanvasRenderingContext2D, image: CanvasImageSource, from: Region, to: Region): void {
  let source = image;
  let part = from;
  for (let step = 0; part.width > to.width * 2 || part.height > to.height * 2; step++) {
    const half = (halves[step] ??= document.createElement('canvas'));
    half.width = Math.max(1, Math.ceil(part.width / 2));
    half.height = Math.max(1, Math.ceil(part.height / 2));
    const hctx = half.getContext('2d');
    if (!hctx) break;
    hctx.fillStyle = GREY;
    hctx.fillRect(0, 0, half.width, half.height);
    hctx.drawImage(source, part.x, part.y, part.width, part.height, 0, 0, half.width, half.height);
    source = half;
    part = { x: 0, y: 0, width: half.width, height: half.height };
  }
  ctx.drawImage(source, part.x, part.y, part.width, part.height, to.x, to.y, to.width, to.height);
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

/**
 * Grab a whole photo, shrunk to fit the square model input. `smooth` shrinks it in halving steps (see
 * drawSmooth); the card scanner's model is used to the canvas's own shrinking, so it leaves this off.
 */
export function grabWhole(image: ImageBitmap, size: number, smooth = false): Frame {
  const letterbox = letterboxFor(image.width, image.height, size);
  const to = { x: letterbox.padX, y: letterbox.padY, width: letterbox.width, height: letterbox.height };
  const pixels = draw(size, (ctx) => (smooth
    ? drawSmooth(ctx, image, { x: 0, y: 0, width: image.width, height: image.height }, to)
    : ctx.drawImage(image, to.x, to.y, to.width, to.height)));
  return { pixels, letterbox };
}

/** Grab a part of a photo, smoothly shrunk to fit the square model input. Boxes come back in the part's pixels. */
export function grabRegion(image: ImageBitmap, region: Region, size: number): Frame {
  const letterbox = letterboxFor(region.width, region.height, size);
  const pixels = draw(size, (ctx) => drawSmooth(ctx, image, region, { x: letterbox.padX, y: letterbox.padY, width: letterbox.width, height: letterbox.height }));
  return { pixels, letterbox };
}

/** Squares cut from a photo, each smoothly shrunk to size x size, one after another (grey where a square runs off the photo). */
export function grabSquares(image: ImageBitmap, squares: readonly { readonly x: number; readonly y: number; readonly side: number }[], size: number): ArrayBuffer {
  const out = new Uint8Array(squares.length * size * size * 4);
  squares.forEach((sq, i) => {
    const pixels = draw(size, (ctx) => drawSmooth(ctx, image, { x: sq.x, y: sq.y, width: sq.side, height: sq.side }, { x: 0, y: 0, width: size, height: size }));
    out.set(new Uint8Array(pixels), i * size * size * 4);
  });
  return out.buffer;
}
