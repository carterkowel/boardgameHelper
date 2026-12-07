"""Check a tile reader the way the app runs it (the ONNX file, with ONNX Runtime) on the validation crops:
how often it reads the number and the colour right for each source, how often it is sure, how often it is
sure and wrong, and its most common mistakes.

Usage: python -I evaluate_reader.py READER.onnx DATA_DIR [SYNTH_VAL_DIR]
  READER.onnx    train_reader.py's reader.onnx, or the app's int8 copy (src/rummikub/vision/model/tile-reader.onnx)
  DATA_DIR       prepare.py's output (reader/val)
  SYNTH_VAL_DIR  synth_tiles.py's validation tiles, if you want them checked too
"""
import collections
import csv
import os
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image

SIZE = 64
REAL_MARGIN = 1.4  # prepare.py's crops
APP_MARGIN = 1.15  # what the app crops
SURE = 0.7  # the app's SURE in src/rummikub/vision/tiles.ts: below this, it asks you to check the tile
COLOURS = 'KRBO'


def label(number, colour):
    if number == 14:
        return 'J'
    return f"{COLOURS[colour] if colour >= 0 else '?'}{number}"


def app_crop(img):
    """The square the app reads (APP_MARGIN times the tile) from a prepare.py crop (REAL_MARGIN times the tile)."""
    w = img.size[0]
    keep = w * APP_MARGIN / REAL_MARGIN
    a = (w - keep) / 2
    return img.resize((SIZE, SIZE), Image.BILINEAR, box=(a, a, a + keep, a + keep))


def load(folder, real):
    rows = list(csv.DictReader(open(os.path.join(folder, 'labels.csv'), newline='')))
    x = np.zeros((len(rows), 3, SIZE, SIZE), dtype=np.float32)
    for i, r in enumerate(rows):
        img = Image.open(os.path.join(folder, r['file'])).convert('RGB')
        img = app_crop(img) if real else img.resize((SIZE, SIZE), Image.BILINEAR)
        x[i] = np.asarray(img, dtype=np.float32).transpose(2, 0, 1) / 255
    numbers = np.array([int(r['number']) for r in rows])  # 1-13, 14 joker
    colours = np.array([int(r['colour']) for r in rows])  # -1 unknown
    sources = np.array([r.get('source', 'synthetic') for r in rows])
    return x, numbers, colours, sources


def softmax(z):
    z = z - z.max(axis=1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(axis=1, keepdims=True)


def run(session, x):
    numbers, colours = [], []
    for i in range(0, len(x), 256):
        n, c = session.run(['number', 'colour'], {'crops': x[i:i + 256]})
        numbers.append(softmax(n))
        colours.append(softmax(c))
    return np.concatenate(numbers), np.concatenate(colours)


def report(name, pn, pc, numbers, colours):
    """Right means the number, and the colour when it's known (a joker has none)."""
    guess_n = pn.argmax(1) + 1
    guess_c = pc.argmax(1)
    known = (colours >= 0) & (numbers != 14)
    right = (guess_n == numbers) & (~known | (guess_c == colours))
    # How sure the app is: the chance of its guess, number times colour (a joker: the number alone).
    sure = pn.max(1) * np.where(guess_n == 14, 1.0, pc.max(1))
    confident = sure >= SURE
    n = len(numbers)
    colour_line = f", colour {(guess_c == colours)[known].mean():.3f}" if known.any() else ''
    print(f'{name}: {n} tiles. Number {(guess_n == numbers).mean():.3f}{colour_line}, both {right.mean():.3f}.')
    print(f'  sure (>= {SURE}): {confident.mean():.3f} of tiles, and {right[confident].mean():.4f} of those right. '
          f'Sure and wrong: {(confident & ~right).sum()} ({(confident & ~right).mean():.4f}). '
          f'Unsure: {(~confident).sum()}, of which {right[~confident].mean() if (~confident).any() else 0:.3f} right anyway.')
    mistakes = collections.Counter()
    for i in np.flatnonzero(~right):
        truth = label(numbers[i], colours[i] if known[i] else -1)
        guess = label(guess_n[i], guess_c[i] if known[i] else -1)
        mistakes[f'{truth} read as {guess}'] += 1
    if mistakes:
        print('  most common mistakes: ' + ', '.join(f'{k} ({v})' for k, v in mistakes.most_common(12)))
    return right.mean()


def main():
    model, data = sys.argv[1:3]
    synth = sys.argv[3] if len(sys.argv) > 3 else None
    options = ort.SessionOptions()
    options.add_session_config_entry('session.disable_quant_qdq', '1')  # as the app loads the int8 models
    session = ort.InferenceSession(model, options, providers=['CPUExecutionProvider'])
    x, numbers, colours, sources = load(os.path.join(data, 'reader', 'val'), True)
    pn, pc = run(session, x)
    for source in sorted(set(sources)):
        keep = sources == source
        report(f'{source} validation photos', pn[keep], pc[keep], numbers[keep], colours[keep])
    if synth:
        sx, sn, sc, _ = load(synth, False)
        spn, spc = run(session, sx)
        report('synthetic tiles', spn, spc, sn, sc)


if __name__ == '__main__':
    main()
