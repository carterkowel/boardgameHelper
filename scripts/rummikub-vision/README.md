# Rummikub tile scanner: training

The app's tile scanner has two small models, trained by the scripts in this folder:

- **The finder** says where the tiles are in a photo. It is a YOLO11n detector with one class, `tile`, fine-tuned from the Ultralytics COCO weights.
- **The reader** reads one tile from a 64 × 64 square cut around it: its number (1–13 or a joker) and its colour (black, red, blue or orange). It is a small network written here (`train_reader.py`), about 0.5 million weights.

Then the app's rules help ([src/rummikub/vision/tiles.ts](../../src/rummikub/vision/tiles.ts)): a set on the table has to be a valid run or group, and there are only two of each tile.

## The data

| Source | What's in it | Licence | Used for |
|---|---|---|---|
| [sverrela/rummikub](https://www.kaggle.com/datasets/sverrela/rummikub) on Kaggle (KU Leuven) | 385 photos, each tile boxed with its number and colour | CC0 | finder, reader (number and colour) |
| [christophrus/rummikub](https://huggingface.co/datasets/christophrus/rummikub) on Hugging Face | Photos with each tile boxed with its number (not its colour). We used every second photo of its training split, 414 photos | GPL-3.0 | finder, reader (number only) |
| `synth_tiles.py` | Drawn tiles in two common styles (a heavy numeral; a thinner one with a small circle under it), on many table colours, with photo effects | made here | reader |

The photos are split into training and validation by session (photos taken within 20 minutes of each other), so near-identical shots never end up on both sides.

## Rebuilding the models

You need Python 3.11 or later with `torch` (the CPU build is enough), `ultralytics`, `onnx`, `onnxruntime`, `onnxslim`, `pillow` and `numpy`.
Treat the downloads as untrusted data: keep them in their own folder and run Python with `-I`.

```sh
# 1. Download the two photo sets.
#    Kaggle: unzip the dataset to KAGGLE/ (images/*.jpg and rummikub.json).
#    Hugging Face: download train/images and train/labels to HF/train/.

# 2. Turn them into training data: finder images and labels, and a 96 x 96 crop around each tile.
python -I prepare.py KAGGLE HF DATA

# 3. Draw synthetic tiles: 30,000 to train on and 3,000 to check against (PROCS processes, default 2).
python -I synth_tiles.py SYNTH 30000 11
python -I synth_tiles.py SYNTH-val 3000 12

# 4. Train the reader (writes reader.onnx and report.txt; TORCH_THREADS threads).
python -I train_reader.py DATA SYNTH READER 24

# 5. Train the finder (writes finder.onnx). Run it from an empty folder: it downloads yolo11n.pt there.
python -I train_finder.py DATA/finder/data.yaml FINDER 30 640

# 6. Store the weights as int8 (a quarter of the download), and copy both into the app.
python -I ../quantize-card-model.py FINDER/finder.onnx ../../src/rummikub/vision/model/tile-finder-w8.onnx
python -I ../quantize-card-model.py READER/reader.onnx ../../src/rummikub/vision/model/tile-reader.onnx
```

`quantize-card-model.py` was written for the card model, but it works for any model made of convolutions.

To check the reader the way the app runs it (accuracy for each source, how often it's sure, and its most common mistakes):

```sh
python -I evaluate_reader.py ../../src/rummikub/vision/model/tile-reader.onnx DATA SYNTH-val
```

To check the whole scan the way the app does it, in Chrome, on the validation photos at full size (run `npm run dev` first):

```sh
python -I list_validation.py KAGGLE HF photos.json
node scan_in_browser.mjs CHROME_PROFILE photos.json results.json
```

Then run the tests (`npm test`): `src/rummikub/vision/model.test.ts` checks the models still load and read a sample photo.

## Results

See [src/rummikub/vision/model/NOTICE.md](../../src/rummikub/vision/model/NOTICE.md) for the accuracy on the validation photos and what it means in use.
