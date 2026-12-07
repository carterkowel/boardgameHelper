"""Turn the two public Rummikub photo sets into training data for the tile finder and the tile reader.

Usage: python -I prepare.py KAGGLE_DIR HF_DIR OUT_DIR
  KAGGLE_DIR  the KU Leuven set (CC0): images/*.jpg and rummikub.json (VIA boxes with number and colour)
  HF_DIR      the christophrus set (GPL-3.0): train/images/*.jpg and train/labels/*.txt (YOLO boxes, number only)
  OUT_DIR     gets:
    finder/images/{train,val}/*.jpg, finder/labels/{train,val}/*.txt, finder/data.yaml
        photos shrunk to 1280 px on the long side, every tile one class ("tile"), plus a zoomed-in part of each
        photo (*_z.jpg) where the tiles look 2 to 3 times bigger, like a close-up photo of a rack
    reader/{train,val}/*.png and reader/{train,val}/labels.csv
        a 96 x 96 square around each tile (1.4 times its longer side, so training can crop tighter),
        labelled number 1-13 or 14 for a joker, and colour 0 black, 1 red, 2 blue, 3 orange, or -1 unknown
    previews/*.jpg  a few photos with their boxes drawn, to check the boxes line up

Photos are split into training and validation by session, so near-identical shots never end up on both sides:
photos taken within 20 minutes of each other (from the time in their names), or close together in a numbered
series, are one session. About 15% of each source's photos go to validation, as whole sessions.
"""
import csv
import json
import os
import random
import re
import sys
from datetime import datetime
from multiprocessing import Pool

from PIL import Image, ImageDraw, ImageOps

Image.MAX_IMAGE_PIXELS = 60_000_000
COLOURS = {'black': 0, 'red': 1, 'blue': 2, 'orange': 3}
FINDER_SIDE = 1280
CROP = 96
CROP_MARGIN = 1.4
VAL_SHARE = 0.15
ZOOM_SEED = 5


def kaggle_items(root):
    with open(os.path.join(root, 'rummikub.json'), encoding='utf-8') as f:
        meta = json.load(f)
    items = []
    for entry in meta.values():
        boxes = []
        for region in entry['regions']:
            shape, attrs = region['shape_attributes'], region['region_attributes']
            if shape.get('name') != 'rect':
                continue
            number = str(attrs.get('number', '')).strip().upper()
            colour = str(attrs.get('color', '')).strip().lower()
            n = 14 if number in ('J', 'JOKER') else int(number) if number.isdigit() and 1 <= int(number) <= 13 else None
            if n is None:
                continue
            c = -1 if n == 14 else COLOURS.get(colour, -1)
            x, y, w, h = shape['x'], shape['y'], shape['width'], shape['height']
            boxes.append((n, c, x, y, x + w, y + h, 'px'))
        path = os.path.join(root, 'images', entry['filename'])
        if os.path.exists(path):  # a few labelled photos aren't in the download
            items.append(('kaggle', path, boxes))
    print(f'kaggle: {len(items)} of {len(meta)} labelled photos found')
    return items


def hf_items(root):
    items = []
    image_dir, label_dir = os.path.join(root, 'train', 'images'), os.path.join(root, 'train', 'labels')
    for name in sorted(os.listdir(image_dir)):
        label = os.path.join(label_dir, os.path.splitext(name)[0] + '.txt')
        if not os.path.exists(label):
            continue
        boxes = []
        with open(label, encoding='utf-8') as f:
            for line in f:
                parts = line.split()
                if len(parts) != 5:
                    continue
                cls, cx, cy, w, h = int(parts[0]), *map(float, parts[1:])
                n = 14 if cls == 13 else cls + 1
                boxes.append((n, -1, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, 'norm'))
        items.append(('hf', os.path.join(image_dir, name), boxes))
    return items


STAMP = re.compile(r'(\d{8})_(\d{6})')
SERIES = re.compile(r'^(.*?)(\d+)$')


def session_key(path):
    """When a photo was taken (from its name, e.g. 20220716_145918 or IMG_20260329_180802), or its place in a
    numbered series (e.g. BL3_9128)."""
    stem = os.path.splitext(os.path.basename(path))[0]
    m = STAMP.search(stem)
    if m:
        try:
            return ('time', datetime.strptime(m.group(1) + m.group(2), '%Y%m%d%H%M%S'))
        except ValueError:
            pass
    m = SERIES.match(stem)
    if m:
        return ('series', m.group(1), int(m.group(2)))
    return ('name', stem)


def same_session(a, b):
    if a[0] != b[0]:
        return False
    if a[0] == 'time':
        return (b[1] - a[1]).total_seconds() <= 1200
    if a[0] == 'series':
        return a[1] == b[1] and b[2] - a[2] <= 20
    return False


def split_by_session(items, seed=7):
    """Send about VAL_SHARE of each source's photos to validation, as whole sessions, none over 30% of the source."""
    rng = random.Random(seed)
    train, val = [], []
    for source in sorted({it[0] for it in items}):
        mine = sorted((it for it in items if it[0] == source), key=lambda it: (session_key(it[1]), it[1]))
        sessions, last = [], None
        for it in mine:
            key = session_key(it[1])
            if last is None or not same_session(last, key):
                sessions.append([])
            sessions[-1].append(it)
            last = key
        rng.shuffle(sessions)
        in_val = 0
        for session in sessions:
            if in_val < VAL_SHARE * len(mine) and in_val + len(session) <= 0.3 * len(mine):
                val += session
                in_val += len(session)
            else:
                train += session
        print(f'{source}: {len(sessions)} sessions ({", ".join(str(len(x)) for x in sorted(sessions, key=len, reverse=True)[:8])}...); '
              f'{in_val} of {len(mine)} photos for validation')
    return train, val


def load(path, boxes):
    """The photo the right way up, and its tiles' boxes in its pixels."""
    img = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    W, H = img.size
    px = []
    for n, c, x1, y1, x2, y2, unit in boxes:
        if unit == 'norm':
            x1, x2, y1, y2 = x1 * W, x2 * W, y1 * H, y2 * H
        x1, y1, x2, y2 = max(0, x1), max(0, y1), min(W, x2), min(H, y2)
        if x2 - x1 >= 4 and y2 - y1 >= 4:
            px.append((n, c, x1, y1, x2, y2))
    return img, px


def save_finder_image(img, px, out, split, name):
    """A finder training picture: shrunk to FINDER_SIDE at most, with every tile as class 0."""
    W, H = img.size
    scale = FINDER_SIDE / max(W, H)
    small = img.resize((round(W * scale), round(H * scale)), Image.LANCZOS) if scale < 1 else img
    small.save(os.path.join(out, 'finder', 'images', split, name + '.jpg'), quality=90)
    with open(os.path.join(out, 'finder', 'labels', split, name + '.txt'), 'w') as f:
        for n, c, x1, y1, x2, y2 in px:
            f.write(f'0 {(x1 + x2) / 2 / W:.6f} {(y1 + y2) / 2 / H:.6f} {(x2 - x1) / W:.6f} {(y2 - y1) / H:.6f}\n')


def zoomed(img, px, rng):
    """A part of the photo around one of its tiles, a third to a half of the photo across, so the tiles look 2 to 3
    times bigger. Tiles at least half inside it are kept (cut to the edge); the rest are dropped."""
    W, H = img.size
    _, _, x1, y1, x2, y2 = rng.choice(px)
    w = min(W, rng.uniform(0.33, 0.5) * max(W, H))
    h = min(H, w * rng.uniform(0.6, 1.4))
    left = min(max(0.0, (x1 + x2) / 2 - w / 2 + rng.uniform(-0.3, 0.3) * w), W - w)
    top = min(max(0.0, (y1 + y2) / 2 - h / 2 + rng.uniform(-0.3, 0.3) * h), H - h)
    kept = []
    for n, c, bx1, by1, bx2, by2 in px:
        ix1, iy1, ix2, iy2 = max(bx1, left), max(by1, top), min(bx2, left + w), min(by2, top + h)
        if ix2 > ix1 and iy2 > iy1 and (ix2 - ix1) * (iy2 - iy1) >= 0.5 * (bx2 - bx1) * (by2 - by1):
            kept.append((n, c, ix1 - left, iy1 - top, ix2 - left, iy2 - top))
    return img.crop((round(left), round(top), round(left + w), round(top + h))), kept


def finder_images(img, px, out, split, stem):
    """The finder's pictures of one photo: the whole photo, and a zoomed-in part."""
    save_finder_image(img, px, out, split, stem)
    if px:
        part, kept = zoomed(img, px, random.Random(f'{ZOOM_SEED}:{stem}'))
        save_finder_image(part, kept, out, split, stem + '_z')


def process(job):
    source, path, boxes, split, out = job
    stem = f'{source}_{os.path.splitext(os.path.basename(path))[0]}'
    img, px = load(path, boxes)
    finder_images(img, px, out, split, stem)
    # The reader: a square around each tile, from the full-size photo.
    rows = []
    for i, (n, c, x1, y1, x2, y2) in enumerate(px):
        side = max(x2 - x1, y2 - y1) * CROP_MARGIN
        cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
        crop = img.crop((round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2)))
        name = f'{stem}_{i:03d}.png'
        crop.resize((CROP, CROP), Image.LANCZOS).save(os.path.join(out, 'reader', split, name))
        rows.append((name, n, c, source))
    return stem, rows, len(px)


def preview(source, path, boxes, out):
    img = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    W, H = img.size
    d = ImageDraw.Draw(img)
    for n, c, x1, y1, x2, y2, unit in boxes:
        if unit == 'norm':
            x1, x2, y1, y2 = x1 * W, x2 * W, y1 * H, y2 * H
        d.rectangle([x1, y1, x2, y2], outline=(255, 0, 255), width=max(3, W // 400))
        d.text((x1 + 6, y1 + 6), f'{"J" if n == 14 else n}{"KRBO"[c] if c >= 0 else ""}', fill=(255, 0, 255))
    img.thumbnail((1600, 1600))
    img.save(os.path.join(out, 'previews', f'{source}_{os.path.basename(path)}'), quality=85)


def main():
    kaggle_dir, hf_dir, out = sys.argv[1:4]
    for sub in ['finder/images/train', 'finder/images/val', 'finder/labels/train', 'finder/labels/val', 'reader/train', 'reader/val', 'previews']:
        os.makedirs(os.path.join(out, sub), exist_ok=True)
    items = kaggle_items(kaggle_dir) + hf_items(hf_dir)
    train, val = split_by_session(items)
    print(f'{len(items)} photos: {len(train)} train, {len(val)} val; {sum(len(b) for _, _, b in items)} tiles')
    for it in [i for i in items if i[0] == 'kaggle'][:3] + [i for i in items if i[0] == 'hf'][:3]:
        preview(*it, out)
    jobs = [(s, p, b, 'train', out) for s, p, b in train] + [(s, p, b, 'val', out) for s, p, b in val]
    rows = {'train': [], 'val': []}
    with Pool(int(os.environ.get('PROCS', '3'))) as pool:
        for k, (stem, r, n) in enumerate(pool.imap(process, jobs, chunksize=4)):
            split = jobs[k][3]
            rows[split] += r
            if k % 50 == 0:
                print(f'  {k}/{len(jobs)} photos', flush=True)
    for split in ('train', 'val'):
        with open(os.path.join(out, 'reader', split, 'labels.csv'), 'w', newline='') as f:
            w = csv.writer(f)
            w.writerow(['file', 'number', 'colour', 'source'])
            w.writerows(rows[split])
        print(f'reader {split}: {len(rows[split])} crops')
    with open(os.path.join(out, 'finder', 'data.yaml'), 'w') as f:
        f.write(f'path: {os.path.abspath(os.path.join(out, "finder"))}\ntrain: images/train\nval: images/val\nnames:\n  0: tile\n')


if __name__ == '__main__':
    main()
