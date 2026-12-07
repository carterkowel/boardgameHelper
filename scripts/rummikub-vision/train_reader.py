"""Train the tile reader: a small network that reads one tile's number and colour from a 64 x 64 crop.

Usage: python -I train_reader.py DATA_DIR SYNTH_DIR OUT_DIR [EPOCHS]
  DATA_DIR   prepare.py's output (reader/train and reader/val: 96 x 96 crops at 1.4 times the tile)
  SYNTH_DIR  synth_tiles.py's output (64 x 64 crops, already cropped like the app); a second folder named
             SYNTH_DIR + '-val' is used for validation if it exists
  OUT_DIR    gets reader.pt (the weights), reader.onnx and report.txt
Threads: TORCH_THREADS (default: all cores). If TORCH_THREADS_FILE names a file holding a number, that many
threads are used from the next epoch on, so a long run can speed up when the computer has cores to spare.

The app crops a square around each tile 1.15 times its longer side and shrinks it to 64 x 64. Training
crops the real photos the same way, with the size, position and angle varied, and turned to any of the four
orientations (tiles on the table face whoever put them down). Number: 1-13 or joker. Colour: black, red, blue,
orange; unknown for the christophrus photos and for jokers, which then only train the number.
"""
import csv
import math
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

SIZE = 64
REAL_MARGIN = 1.4  # prepare.py's crops
APP_MARGIN = 1.15  # what the app crops
NUMBERS = 14  # 1-13, then joker
COLOURS = 4


def block(cin, cout, stride=1):
    return nn.Sequential(nn.Conv2d(cin, cout, 3, stride=stride, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True))


class Reader(nn.Module):
    """About 40 million multiply-adds per tile: a whole table of tiles reads in about a second on a phone's processor."""

    def __init__(self):
        super().__init__()
        self.features = nn.Sequential(
            block(3, 24, stride=2), block(24, 32),  # 32 x 32
            nn.MaxPool2d(2), block(32, 64), block(64, 64),  # 16 x 16
            nn.MaxPool2d(2), block(64, 128), block(128, 128),  # 8 x 8
            nn.MaxPool2d(2), block(128, 192),  # 4 x 4
            nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.2),
        )
        self.number = nn.Linear(192, NUMBERS)
        self.colour = nn.Linear(192, COLOURS)

    def forward(self, x):
        # Pictures come in as RGB from 0 to 1.
        f = self.features(x - 0.5)
        return self.number(f), self.colour(f)


def load_folder(folder, size):
    rows = list(csv.DictReader(open(os.path.join(folder, 'labels.csv'), newline='')))
    images = np.zeros((len(rows), size, size, 3), dtype=np.uint8)
    for i, r in enumerate(rows):
        img = Image.open(os.path.join(folder, r['file'])).convert('RGB')
        if img.size != (size, size):
            img = img.resize((size, size), Image.BILINEAR)
        images[i] = np.asarray(img)
    numbers = np.array([int(r['number']) - 1 for r in rows], dtype=np.int64)  # 0-12, 13 joker
    colours = np.array([int(r['colour']) for r in rows], dtype=np.int64)
    sources = np.array([r.get('source', 'synth') for r in rows])
    return images, numbers, colours, sources


def to_tensor(images):
    """Pictures as a uint8 tensor, channels first (kept as bytes to save memory; see as_float)."""
    return torch.from_numpy(images).permute(0, 3, 1, 2).contiguous()


def as_float(x):
    return x.float() / 255


def crop_batch(x, train, margin_in):
    """Crop like the app from crops made with `margin_in`: a square APP_MARGIN times the tile, shrunk to SIZE.
    In training the size, position and angle vary, and the tile is turned to any orientation."""
    n = x.shape[0]
    base = APP_MARGIN / margin_in
    if train:
        scale = base * torch.empty(n).uniform_(1.08 / APP_MARGIN, 1.25 / APP_MARGIN)
        turn = torch.multinomial(torch.tensor([6.0, 1.0, 2.0, 1.0]), n, replacement=True).float() * (math.pi / 2)
        angle = turn + torch.empty(n).uniform_(-0.17, 0.17)
        shift = torch.empty(n, 2).uniform_(-0.05, 0.05) * scale[:, None] * 2
    else:
        scale = torch.full((n,), base)
        angle = torch.zeros(n)
        shift = torch.zeros(n, 2)
    cos, sin = torch.cos(angle) * scale, torch.sin(angle) * scale
    theta = torch.stack([torch.stack([cos, -sin, shift[:, 0]], 1), torch.stack([sin, cos, shift[:, 1]], 1)], 1)
    grid = F.affine_grid(theta, (n, 3, SIZE, SIZE), align_corners=False)
    return F.grid_sample(x, grid, mode='bilinear', padding_mode='border', align_corners=False)


def photo_noise(x):
    """Light, contrast, white balance, blur and noise, varied per picture."""
    n = x.shape[0]
    x = x * torch.empty(n, 1, 1, 1).uniform_(0.7, 1.2) * torch.empty(n, 3, 1, 1).uniform_(0.88, 1.12)
    mean = x.mean(dim=(1, 2, 3), keepdim=True)
    x = (x - mean) * torch.empty(n, 1, 1, 1).uniform_(0.75, 1.25) + mean
    blur = torch.rand(n) < 0.3
    if blur.any():
        k = torch.tensor([1.0, 2.0, 1.0])
        k = (k[:, None] * k[None, :]) / 16
        x[blur] = F.conv2d(F.pad(x[blur], (1, 1, 1, 1), mode='replicate'), k.expand(3, 1, 3, 3), groups=3)
    x = x + torch.randn_like(x) * torch.empty(n, 1, 1, 1).uniform_(0, 0.03)
    return x.clamp(0, 1)


def evaluate(model, x, numbers, colours):
    model.eval()
    right_n = right_c = right_both = counted_c = 0
    with torch.no_grad():
        for i in range(0, x.shape[0], 512):
            pn, pc = model(x[i:i + 512])
            pn, pc = pn.argmax(1), pc.argmax(1)
            n, c = numbers[i:i + 512], colours[i:i + 512]
            right_n += (pn == n).sum().item()
            known = c >= 0
            counted_c += known.sum().item()
            right_c += ((pc == c) & known).sum().item()
            right_both += ((pn == n) & ((pc == c) | ~known | (n == 13))).sum().item()
    total = x.shape[0]
    return {'tiles': total, 'number': right_n / max(1, total), 'colour': right_c / counted_c if counted_c else None, 'both': right_both / max(1, total)}


def main():
    data, synth, out = sys.argv[1:4]
    epochs = int(sys.argv[4]) if len(sys.argv) > 4 else 24
    torch.set_num_threads(int(os.environ.get('TORCH_THREADS', os.cpu_count() or 4)))
    torch.manual_seed(1)
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    real_x, real_n, real_c, real_s = load_folder(os.path.join(data, 'reader', 'train'), 96)
    syn_x, syn_n, syn_c, _ = load_folder(synth, SIZE)
    val_x, val_n, val_c, val_s = load_folder(os.path.join(data, 'reader', 'val'), 96)
    print(f'loaded {len(real_n)} real and {len(syn_n)} synthetic training crops, {len(val_n)} real validation crops in {time.time() - t0:.0f}s', flush=True)
    real_x, syn_x = to_tensor(real_x), to_tensor(syn_x)
    val = crop_batch(as_float(to_tensor(val_x)), False, REAL_MARGIN)
    val_n, val_c = torch.from_numpy(val_n), torch.from_numpy(val_c)
    synth_val = None
    if os.path.isdir(synth + '-val'):
        sx, sn, sc, _ = load_folder(synth + '-val', SIZE)
        synth_val = (as_float(to_tensor(sx)), torch.from_numpy(sn), torch.from_numpy(sc))
    real_n, real_c, syn_n, syn_c = map(torch.from_numpy, (real_n, real_c, syn_n, syn_c))

    model = Reader()
    print(f'{sum(p.numel() for p in model.parameters()):,} weights', flush=True)
    batch = 256
    real_per_epoch = len(real_n)
    synth_per_epoch = min(len(syn_n), len(real_n))
    steps = epochs * ((real_per_epoch + synth_per_epoch) // batch)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=3e-3, total_steps=steps, pct_start=0.15)
    report = []
    for epoch in range(epochs):
        threads_file = os.environ.get('TORCH_THREADS_FILE')
        if threads_file and os.path.exists(threads_file):
            try:
                wanted = int(open(threads_file).read().strip())
            except ValueError:
                wanted = 0
            if wanted > 0 and wanted != torch.get_num_threads():
                torch.set_num_threads(wanted)
                print(f'now using {wanted} threads', flush=True)
        model.train()
        t = time.time()
        ri = torch.randperm(len(real_n))[:real_per_epoch]
        si = torch.randperm(len(syn_n))[:synth_per_epoch]
        # Each batch is half real, half synthetic.
        half = batch // 2
        for b in range(min(len(ri), len(si)) // half):
            r, s = ri[b * half:(b + 1) * half], si[b * half:(b + 1) * half]
            x = torch.cat([crop_batch(as_float(real_x[r]), True, REAL_MARGIN), as_float(syn_x[s])])
            x = photo_noise(x)
            n = torch.cat([real_n[r], syn_n[s]])
            c = torch.cat([real_c[r], syn_c[s]])
            pn, pc = model(x)
            loss = F.cross_entropy(pn, n, label_smoothing=0.05)
            known = c >= 0
            if known.any():
                loss = loss + F.cross_entropy(pc[known], c[known], label_smoothing=0.05)
            opt.zero_grad()
            loss.backward()
            opt.step()
            if sched.last_epoch < steps - 1:
                sched.step()
        result = {src: evaluate(model, val[val_s == src], val_n[val_s == src], val_c[val_s == src]) for src in ('kaggle', 'hf')}
        if synth_val:
            result['synthetic'] = evaluate(model, *synth_val)
        line = f'epoch {epoch + 1}/{epochs} ({time.time() - t:.0f}s) loss {loss.item():.3f} ' + ' '.join(
            f"{k}: number {v['number']:.3f}" + (f" colour {v['colour']:.3f} both {v['both']:.3f}" if v['colour'] is not None else '') + f" ({v['tiles']})"
            for k, v in result.items())
        print(line, flush=True)
        report.append(line)
        torch.save(model.state_dict(), os.path.join(out, 'reader.pt'))  # so a run can be looked at before it ends
    torch.save(model.state_dict(), os.path.join(out, 'reader.pt'))
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 3, SIZE, SIZE), os.path.join(out, 'reader.onnx'), input_names=['crops'],
                      output_names=['number', 'colour'], dynamic_axes={'crops': {0: 'n'}, 'number': {0: 'n'}, 'colour': {0: 'n'}},
                      opset_version=17, dynamo=False)
    with open(os.path.join(out, 'report.txt'), 'w') as f:
        f.write('\n'.join(report) + '\n')
    print('wrote', os.path.join(out, 'reader.onnx'))


if __name__ == '__main__':
    main()
