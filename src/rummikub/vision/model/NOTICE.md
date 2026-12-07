# Tile models

Two models read Rummikub tiles from a photo, in the browser, on your phone: no photo ever leaves the device.

- `tile-finder-w8.onnx` finds the tiles: a YOLO11n object detector with one class, `tile`.
- `tile-reader.onnx` reads one tile from a 64 × 64 square cut around it: its number (1–13 or a joker) and its colour (black, red, blue or orange).

Both were trained for this app by the scripts in [scripts/rummikub-vision](../../../../scripts/rummikub-vision/README.md), which also explain how to rebuild them.

## Where they come from

- **The finder** was fine-tuned from the [Ultralytics YOLO11n](https://github.com/ultralytics/ultralytics) COCO weights (`yolo11n.pt`).
- **The reader** is a small network defined in `train_reader.py`, trained from scratch.
- **Training photos:**
  - [sverrela/rummikub](https://www.kaggle.com/datasets/sverrela/rummikub) on Kaggle (KU Leuven): photos of tiles with their numbers and colours. CC0 (public domain).
  - [christophrus/rummikub](https://huggingface.co/datasets/christophrus/rummikub) on Hugging Face: photos of tiles with their numbers. GPL-3.0.
  - Tiles drawn by `synth_tiles.py` (reader only).
- **Change after training:** the convolution weights are stored as int8 by [scripts/quantize-card-model.py](../../../../scripts/quantize-card-model.py), and the app turns them back into float32 when it loads the models.

## How well they work

Checked on photos kept out of training: whole sessions, so no photo taken alongside them was trained on either.
The Kaggle session also looks different from that set's training photos (whiter tiles, daylight); the Hugging Face
sessions use the same tiles and racks as its training photos. `scripts/rummikub-vision/evaluate_reader.py` gives these
numbers for the reader, as the app runs it (with int8 weights).

| The reader | Tiles | Number right | Colour right | Sure of it (chance ≥ 0.7) | Right when sure |
|---|---|---|---|---|---|
| Kaggle photos (a session with whiter tiles in daylight) | 1,117 | 98.9% | 100% | 84% | 100% |
| Hugging Face photos | 2,758 | 99.7% | (not labelled) | 95% | 99.9% |
| Synthetic tiles (both styles) | 3,000 | 99.8% | 99.7% | 99% | 99.8% |

The app marks a tile it isn't sure of with a **?** for you to check. Its most common mistakes are a 6 read as a 9 (or
the other way round) and a 12 or 10 read as a single digit. On the table, the rules fix many of these: a run or group
has only one way to be valid, and there are only two of each tile.

The finder, with int8 weights, on 358 held-out pictures (5,530 tiles; Ultralytics' validation at 640 × 640):
99.4% of its boxes were tiles, it found 99.3% of the tiles, mAP50 0.997 and mAP50-95 0.837.

The whole scan, as the app does it (the finder, a closer look when tiles are small, the reader and the rules), on the
179 held-out photos at full size in Chrome (`scripts/rummikub-vision/scan_in_browser.mjs`):

| | Photos | Tiles | Found and read right | Right, of what it found | Marked ? to check | Every tile right |
|---|---|---|---|---|---|---|
| Kaggle | 93 | 1,117 | 99.6% | 99.2% | 18% | 85 photos |
| Hugging Face (mostly racks) | 86 | 2,758 | 99.6% | 99.5% | 8% | 73 photos |

(Hugging Face labels have no colours, so there only the numbers are compared.)

Things it hasn't been trained on, which may read worse: tile sets with unusual numerals or colours, very dim light,
strong glare, and tiles seen at a steep angle. Photograph from above (the table) or straight on (a rack).

## Files

| File | Size | SHA-256 |
|---|---|---|
| `tile-finder-w8.onnx` | 3,218,223 bytes | `929d171d2051740ede2455cd77f60bd2c818abeb766ef534ddd2afb813998b1a` |
| `tile-reader.onnx` | 530,986 bytes | `1045500e0443bbe98ef26c0bfa1e2f569be32dc9dc658c586f9b6d8c5fcd5b02` |

## License

Both models are licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0). The finder is a fine-tuned Ultralytics YOLO11 model, which is AGPL-3.0. The reader is released the same way, which also respects the GPL-3.0 of the christophrus photos it learned from. The full license text is at https://www.gnu.org/licenses/agpl-3.0.html.

Their source is the training scripts linked above, with the datasets listed.
