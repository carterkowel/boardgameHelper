"""List the validation photos (the same split as prepare.py) with the tiles labelled in each, for scan_in_browser.mjs.

Usage: python -I list_validation.py KAGGLE_DIR HF_DIR OUT.json
Each entry: {"source": "kaggle" or "hf", "path": the photo, "tiles": ["R5", "J", "?7", ...]}
(K black, R red, B blue, O orange, ? when the photo set doesn't say, J a joker).
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import prepare  # noqa: E402  (the split and the label reading live there)


def main():
    kaggle, hf, out = sys.argv[1:4]
    items = prepare.kaggle_items(kaggle) + prepare.hf_items(hf)
    _, val = prepare.split_by_session(items)
    photos = []
    for source, path, boxes in val:
        tiles = ['J' if n == 14 else f"{'KRBO'[c] if c >= 0 else '?'}{n}" for n, c, *_ in boxes]
        photos.append({'source': source, 'path': os.path.abspath(path), 'tiles': tiles})
    with open(out, 'w') as f:
        json.dump(photos, f, indent=0)
    print(f'{len(photos)} photos, {sum(len(p["tiles"]) for p in photos)} tiles')


if __name__ == '__main__':
    main()
