# YOLOv26 Thesis Project

## Setup First

1. Install Python 3.10 or newer.
2. Open PowerShell in this project folder.
3. Create and activate a virtual environment:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

4. Install the project dependencies:

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

For training or GPU inference, install a CUDA-compatible PyTorch build appropriate for the computer. A CPU-only install can run the smoke test but will be much slower for training.

## Run It

Run the base YOLO smoke test first:

```powershell
python test_yolov26.py
```

The default webcam path uses MediaPipe's pretrained Hand Landmarker while
keeping the same two-panel comparison layout, hand-center smoothing, short
last-good cache, and relative depth display:

```powershell
python webcam_yolov26.py
```

The window uses the pretrained `hand_landmarker.task` model. If the file is
missing, it is downloaded from the official MediaPipe model storage. To run
the original trained YOLO comparison instead:

```powershell
python webcam_yolov26.py --backend yolo
```

The YOLO backend uses the trained checkpoints at
`runs/pose/runs/yolov26_hand_keypoints/weights/best.pt` and
`runs/detect/runs/yolov26_strong_finger/weights/best.pt`. It shows the
21-keypoint pose output and the palm/finger detector output in separate panels,
processes all currently detected hands, and applies EMA coordinate smoothing
with a short last-good cache to their centers. Press `q` while the window is
focused to quit. If the camera does not open, select another camera with
`--camera 1`.

You can override either checkpoint when comparing models:

```powershell
python webcam_yolov26.py `
  --pose-model runs/pose/runs/yolov26_hand_keypoints/weights/best.pt `
  --detector runs/detect/runs/yolov26_strong_finger/weights/best.pt
```

## Training

The repository trains the YOLO models by fine-tuning existing YOLOv26
checkpoints; it does not train YOLOv26 from randomly initialized weights.
MediaPipe is a separate pretrained hand-landmark backend and is not a
YOLO-trained model.

The prepared dataset is already included under `dataset/hand_keypoints/`. To train the hand pose model:

```powershell
python train_hand_keypoints.py
```

Training requires a CUDA-capable GPU and can take several hours. The pose
script resumes the saved `last.pt` weights through 100 total epochs at
`imgsz=320`, batch 32. The best checkpoint is saved as
`runs/pose/runs/yolov26_hand_keypoints/weights/best.pt`.

The downloaded source set contains one hand per image. To create a reproducible
two-hand fine-tuning set from those licensed images, run:

```powershell
.venv\Scripts\python.exe prepare_two_hand_dataset.py
```

This creates side-by-side two-hand examples under
`dataset/two_hand_keypoints/`. They are useful for bootstrapping the pipeline,
but webcam images with real two-hand interactions should still be collected and
validated before relying on the model for game control.

For reliable two-hand gestures, the training data must contain both hands in
the same image with one pose label per hand. The converter preserves all pose
annotations from the source NDJSON, but the currently generated dataset has
one hand label per image and the existing checkpoints must be retrained after
adding multi-hand examples. The palm/finger detector must also be retrained
with matching two-hand palm/finger labels.

## Important Project Notes

- The current hand pose model is trained and validated, but it still performs poorly on the target webcam despite a validation pose mAP50-95 of about `0.785`; webcam-specific labeled data is needed.
- EMA smoothing and short-term last-good caching are integrated into the hand pose webcam script.
- The separate `palm`/`finger` detector has been trained and is available at `runs/detect/runs/yolov26_strong_finger/weights/best.pt`.
- `prepare_palm_finger_from_pose.py` can create a baseline detector dataset by deriving palm/finger boxes from the existing keypoints. These are derived labels and must be reviewed against occluded examples before claiming SOP 3 robustness.
- The detector completed all 200 epochs and can be fine-tuned later with `stronger_finger_training.py`; its run uses the saved checkpoints in `runs/detect/runs/yolov26_strong_finger/`.
- Test under varied lighting, hand poses, occlusion, and backgrounds before treating the tracker as finished.
- See `project_notes.md` for the current results, SOP status, and remaining work.