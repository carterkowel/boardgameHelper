"""Synthetic Rummikub tile crops for training the tile reader (see README.md in this folder).

Draws tiles the way the reader sees them: a square crop around one tile, 64 x 64, with bits of the
neighbouring tiles and the table around it, at any of four orientations. Two common tile styles:
  - "bold": a heavy numeral filling much of the face, usually with a small name or dot under it,
  - "thin": a lighter numeral with a small circle underneath.
Every number 1-13 in all four colours, with the font, ink, face colour, blur, noise, lighting and white
balance varied. Jokers aren't drawn: their art differs between sets, so they come from real photos only.

Usage: python synth_tiles.py OUT_DIR COUNT [SEED]     (processes: PROCS, default 2)
Writes OUT_DIR/*.png and OUT_DIR/labels.csv (file, number, colour: 0 black, 1 red, 2 blue, 3 orange).
"""
import csv
import io
import math
import os
import random
import sys
from functools import lru_cache
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIR = 'C:/Windows/Fonts'
BOLD = ['arialbd.ttf', 'segoeuib.ttf', 'GOTHICB.TTF', 'calibrib.ttf', 'Candarab.ttf', 'corbelb.ttf', 'framd.ttf',
        'tahomabd.ttf', 'verdanab.ttf', 'ARIALNB.TTF', 'bahnschrift.ttf', 'seguisb.ttf', 'trebucbd.ttf']
THIN = ['arial.ttf', 'segoeui.ttf', 'segoeuil.ttf', 'segoeuisl.ttf', 'calibri.ttf', 'calibril.ttf', 'GOTHIC.TTF',
        'corbel.ttf', 'Candara.ttf', 'tahoma.ttf', 'verdana.ttf', 'ARIALN.TTF', 'trebuc.ttf']

# Ink colours seen on real sets, per colour class. Each draw is jittered around one of these.
INKS = {
    0: [(18, 18, 22), (40, 36, 36), (55, 55, 60), (8, 8, 8)],
    1: [(205, 35, 40), (180, 22, 40), (225, 52, 38), (190, 40, 55)],
    2: [(25, 45, 120), (30, 70, 170), (20, 95, 190), (0, 130, 190), (35, 55, 140)],
    3: [(240, 130, 20), (232, 105, 18), (245, 165, 25), (240, 185, 40), (225, 120, 40)],
}
# Tables, cloths and racks behind the tiles.
RNG = np.random.default_rng(1)  # reseeded for every tile, so each tile is the same whatever the process
BACKGROUNDS = [(120, 80, 45), (160, 110, 65), (90, 60, 35), (40, 110, 60), (230, 230, 225), (245, 240, 230),
               (120, 120, 120), (30, 30, 32), (20, 40, 90), (220, 110, 30), (200, 60, 40), (70, 70, 80)]

TILE_W, TILE_H = 150, 200  # drawing size of one tile face
OUT = 64


def jitter(rgb, amount):
    return tuple(int(np.clip(c + random.uniform(-amount, amount), 0, 255)) for c in rgb)


@lru_cache(maxsize=512)
def font(name, size):
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size)


def draw_face(number, colour, style, size=(TILE_W, TILE_H), faint=False):
    """One tile face, drawn upright, on a transparent background."""
    w, h = size
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    face = jitter(random.choice([(250, 247, 236), (244, 238, 222), (253, 252, 248), (238, 230, 210)]), 6)
    radius = int(w * random.uniform(0.08, 0.16))
    # The tile's edge, a little darker, then the face.
    edge = tuple(int(c * random.uniform(0.78, 0.9)) for c in face)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=edge + (255,))
    inset = int(w * random.uniform(0.02, 0.05))
    d.rounded_rectangle([inset, inset, w - 1 - inset, h - 1 - int(inset * random.uniform(1, 3))], radius=radius, fill=face + (255,))
    if number is None:
        return img
    ink = jitter(random.choice(INKS[colour]), 14)
    if faint:
        ink = tuple(int(c + (f - c) * 0.35) for c, f in zip(ink, face))
    text = str(number)
    name = random.choice(BOLD if style == 'bold' else THIN)
    target_h = h * (random.uniform(0.42, 0.56) if style == 'bold' else random.uniform(0.34, 0.46))
    size = int(target_h * 1.4)
    box = d.textbbox((0, 0), text, font=font(name, size))
    size = int(size * min(target_h / max(1, box[3] - box[1]), w * 0.86 / max(1, box[2] - box[0])))
    f = font(name, max(8, size))
    box = d.textbbox((0, 0), text, font=f)
    tw, th = box[2] - box[0], box[3] - box[1]
    cy = h * (random.uniform(0.36, 0.44) if style == 'thin' else random.uniform(0.40, 0.50))
    x = (w - tw) / 2 - box[0] + random.uniform(-3, 3)
    y = cy - th / 2 - box[1]
    d.text((x, y), text, font=f, fill=ink + (255,))
    if style == 'thin':
        # The small circle under the number: inked, or pressed into the face.
        r = w * random.uniform(0.06, 0.1)
        ccx, ccy = w / 2 + random.uniform(-2, 2), cy + th / 2 + r * random.uniform(1.6, 2.6)
        if random.random() < 0.5:
            d.ellipse([ccx - r, ccy - r, ccx + r, ccy + r], outline=ink + (255,), width=max(2, int(r * 0.35)))
        else:
            shade = tuple(int(c * 0.82) for c in face)
            light = tuple(min(255, int(c * 1.04)) for c in face)
            d.ellipse([ccx - r, ccy - r, ccx + r, ccy + r], fill=shade + (255,))
            d.ellipse([ccx - r * 0.8, ccy - r * 0.8 + 1, ccx + r * 0.8, ccy + r * 0.8 + 1], fill=light + (255,))
    elif random.random() < 0.75:
        # Most sets print something small under the number, a name or a dot. It also tells a 6 from a 9.
        if random.random() < 0.7:
            word = random.choice(['Rummikub', 'Rummy', 'Original', 'rummikub', 'RUMMY'])
            small = font(random.choice(THIN), max(8, int(h * random.uniform(0.06, 0.09))))
            lb = d.textbbox((0, 0), word, font=small)
            if lb[2] - lb[0] < w * 0.85:
                tint = tuple(int(c * random.uniform(0.6, 0.8)) for c in face) if random.random() < 0.6 else                     tuple(int(c + (f - c) * 0.45) for c, f in zip(ink, face))
                ly = cy + th / 2 + h * random.uniform(0.05, 0.12) - lb[1]
                d.text(((w - (lb[2] - lb[0])) / 2 - lb[0], ly), word, font=small, fill=tint + (255,))
        else:
            r = w * random.uniform(0.03, 0.05)
            ccx, ccy = w / 2, cy + th / 2 + r * 3
            d.ellipse([ccx - r, ccy - r, ccx + r, ccy + r], fill=ink + (255,))
    return img


def background(w, h):
    base = np.array(jitter(random.choice(BACKGROUNDS), 25), dtype=np.float32)
    img = np.ones((h, w, 3), dtype=np.float32) * base
    # Wood grain, cloth weave or just noise.
    kind = random.random()
    if kind < 0.35:
        stripes = np.sin(np.linspace(0, random.uniform(8, 40), h)) * random.uniform(5, 18)
        img += stripes[:, None, None]
    img += RNG.standard_normal(img.shape, dtype=np.float32) * random.uniform(2, 10)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def scene(number, colour, style):
    """The tile with its neighbours on a table, and the tile's box in the scene."""
    w, h = TILE_W * 4, TILE_H * 2
    canvas = background(w, h).convert('RGBA')
    gap = random.choice([0, 0, 1, 2, 4, 8, 20])
    x0, y0 = (w - TILE_W) // 2, (h - TILE_H) // 2
    # Neighbours left and right (a rack or a set), sometimes none.
    for side in (-1, 1):
        if random.random() < 0.65:
            other = draw_face(random.randint(1, 13), random.randint(0, 3), style)
            canvas.alpha_composite(other, (x0 + side * (TILE_W + gap), y0 + random.randint(-4, 4)))
    # A shadow, then the tile.
    shadow = Image.new('RGBA', (TILE_W, TILE_H), (0, 0, 0, random.randint(30, 90)))
    canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(4)), (x0 + random.randint(1, 5), y0 + random.randint(2, 7)))
    canvas.alpha_composite(draw_face(number, colour, style), (x0, y0))
    return canvas.convert('RGB'), (x0, y0, x0 + TILE_W, y0 + TILE_H)


def crop_like_the_app(img, box):
    """A square around the tile's box, a little bigger than its longer side, as the app crops."""
    x1, y1, x2, y2 = box
    side = max(x2 - x1, y2 - y1) * random.uniform(1.08, 1.25)
    cx = (x1 + x2) / 2 + random.uniform(-0.05, 0.05) * side
    cy = (y1 + y2) / 2 + random.uniform(-0.05, 0.05) * side
    return img.crop((int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2)))


def photo_effects(img):
    """Blur, lighting, white balance, noise and JPEG, roughly as a phone photo has them."""
    if random.random() < 0.7:
        img = img.filter(ImageFilter.GaussianBlur(random.uniform(0.3, 2.2)))
    img = img.resize((OUT, OUT), Image.BILINEAR if random.random() < 0.5 else Image.BICUBIC)
    a = np.asarray(img).astype(np.float32)
    # Uneven light across the crop.
    gy, gx = np.mgrid[0:OUT, 0:OUT] / OUT
    light = 1 + random.uniform(-0.25, 0.25) * gx + random.uniform(-0.25, 0.25) * gy
    a *= light[..., None] * random.uniform(0.7, 1.15)
    a *= np.array([random.uniform(0.85, 1.12), random.uniform(0.9, 1.08), random.uniform(0.82, 1.15)], dtype=np.float32)
    a = (a - 128) * random.uniform(0.75, 1.2) + 128
    a += RNG.standard_normal((OUT, OUT, 3), dtype=np.float32) * random.uniform(0, 7)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    buf = io.BytesIO()
    img.save(buf, 'JPEG', quality=random.randint(35, 95))
    return Image.open(io.BytesIO(buf.getvalue())).convert('RGB')


def sample(number, colour, style):
    img, box = scene(number, colour, style)
    # Any orientation: tiles on the table face whoever put them down.
    turn = random.choices([0, 90, 180, 270], weights=[6, 1, 2, 1])[0]
    tilt = random.uniform(-10, 10)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    img = img.rotate(turn + tilt, resample=Image.BILINEAR, center=(cx, cy), fillcolor=(114, 114, 114))
    w, h = box[2] - box[0], box[3] - box[1]
    if turn in (90, 270):
        w, h = h, w
    t = math.radians(abs(tilt))
    bw, bh = w * math.cos(t) + h * math.sin(t), w * math.sin(t) + h * math.cos(t)
    rbox = (cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2)
    return photo_effects(crop_like_the_app(img, rbox))


def make(job):
    """Tile number i of a run: seeded by the run's seed and i, so the output doesn't depend on the process count."""
    global RNG
    out, seed, i = job
    random.seed(seed * 1_000_003 + i)
    RNG = np.random.default_rng([seed, i])
    number, colour = random.randint(1, 13), random.randint(0, 3)
    style = 'thin' if random.random() < 0.6 else 'bold'
    name = f's{seed}_{i:06d}.png'
    sample(number, colour, style).save(os.path.join(out, name))
    return name, number, colour, style


def main():
    out, count = sys.argv[1], int(sys.argv[2])
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'labels.csv'), 'w', newline='') as f, Pool(int(os.environ.get('PROCS', '2'))) as pool:
        rows = csv.writer(f)
        rows.writerow(['file', 'number', 'colour', 'style'])
        for k, row in enumerate(pool.imap(make, [(out, seed, i) for i in range(count)], chunksize=50)):
            rows.writerow(row)
            if k % 2000 == 0:
                print(f'  {k}/{count}', flush=True)


if __name__ == '__main__':
    main()
