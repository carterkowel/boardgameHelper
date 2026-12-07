"""Train the tile finder: a YOLO11n detector with one class, "tile", fine-tuned from the COCO weights.

Usage: python train_finder.py DATA_YAML OUT_DIR [EPOCHS] [IMGSZ]
  DATA_YAML  prepare.py's finder/data.yaml
  OUT_DIR    gets the Ultralytics run (weights/best.pt) and finder.onnx

Threads: TORCH_THREADS (default: all cores). Run it from an empty folder: Ultralytics downloads yolo11n.pt
(the COCO weights it starts from) into the current folder.

Colours are shifted hard (hue, saturation and brightness) so the finder doesn't learn any one table, cloth or
rack colour: it only has to know where tiles are, not what is on them. Flips are fine for the same reason.
"""
import os
import shutil
import sys

import torch
from ultralytics import YOLO
from ultralytics.utils import events

# Ultralytics sends anonymous usage events unless they're switched off in its settings; switch them off for this run.
events.events.enabled = False


def main():
    data, out = sys.argv[1], os.path.abspath(sys.argv[2])
    epochs = int(sys.argv[3]) if len(sys.argv) > 3 else 30
    imgsz = int(sys.argv[4]) if len(sys.argv) > 4 else 640
    if os.environ.get('TORCH_THREADS'):
        # Ultralytics sets its own count (up to 8) when training starts on the CPU, so change that.
        import ultralytics.utils.torch_utils as torch_utils
        torch_utils.NUM_THREADS = int(os.environ['TORCH_THREADS'])
        torch.set_num_threads(torch_utils.NUM_THREADS)
    model = YOLO('yolo11n.pt')
    model.train(
        data=data, epochs=epochs, imgsz=imgsz, batch=16, device='cpu', workers=4, project=out, name='finder', exist_ok=True,
        cache='ram', plots=False, amp=False, patience=100, seed=1, deterministic=False,
        hsv_h=0.25, hsv_s=0.7, hsv_v=0.45, degrees=8, translate=0.1, scale=0.5, fliplr=0.5, flipud=0.3, mosaic=1.0,
        close_mosaic=3, max_det=300,
    )
    best = YOLO(os.path.join(out, 'finder', 'weights', 'best.pt'))
    print(best.val(data=data, imgsz=imgsz, device='cpu', plots=False, max_det=300))
    onnx = best.export(format='onnx', imgsz=imgsz, dynamic=True, opset=17, simplify=True)
    shutil.copy(onnx, os.path.join(out, 'finder.onnx'))
    print('wrote', os.path.join(out, 'finder.onnx'))


if __name__ == '__main__':
    main()
