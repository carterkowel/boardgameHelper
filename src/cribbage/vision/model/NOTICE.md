# Card model

`cards-gen3-w8.onnx` finds the printed corner of each playing card (its rank and suit) in a picture. It runs in the browser, on your phone: no photo ever leaves the device.

## Where it comes from

- **Model:** [sroot/lgd-cards-gen3](https://huggingface.co/sroot/lgd-cards-gen3) on Hugging Face, revision `b2e9e89cc0138a70fc3ac5661922f99b4e3ae135`, file `model.onnx`.
  - It is a YOLO11s object detector fine-tuned from [Ultralytics YOLO11](https://github.com/ultralytics/ultralytics).
  - It has 52 classes, one per card, in the order of `CARD_CLASSES` in [../detect.ts](../detect.ts).
  - Original file sha256: `8b767cdfed2c8e954a9134013ac3d2f2c53be048768d559675be01277a8a8fd1`.
- **Change:** the Conv weights were stored as int8 by [scripts/quantize-card-model.py](../../../../scripts/quantize-card-model.py), which takes the file from 38 MB to 10 MB. The app turns them back into float32 when it loads the model.
  - Result sha256: `d012f2562b99f53e47db7673f46c0b9fa741be475fbc3437f750c55c38ca760b`.

## License

The model is licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0), like the Ultralytics YOLO11 it is trained from. The full license text is at https://www.gnu.org/licenses/agpl-3.0.html.

The model's own source (its training data description, training arguments and PyTorch weights) is at the Hugging Face page above. The change made here is the script linked above.
