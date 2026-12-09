# YOLOv26 hand-pose model and P2 training

The active browser backend accepts a trained 21-keypoint YOLO pose checkpoint. The checkpoint in
`models/yolov26_hand_keypoints_best.pt` is a standard YOLO26-Pose model with P3/P4/P5 outputs; it
does not have a P2 head. The optional crop pass in the app remains a separate inference-time
comparison.

## Build the P2 hand-pose model

`configs/yolo26n-hand-pose-p2.yaml` adds a stride-4 P2 output while keeping the 21-point hand pose
head. `scripts/train_hand_pose_p2.py` builds this model and warm-starts it from the existing
hand-pose checkpoint. It maps the compatible P3/P4/P5 pose-head weights to their matching scales;
the new P2-specific branch must be learned from training data.

The prepared labeled dataset is not included in this checkout, so there is no trained P2 checkpoint
yet. Provide a reviewed Ultralytics pose dataset YAML that declares `kpt_shape: [21, 3]`:

```powershell
python yolov26/scripts/train_hand_pose_p2.py --data path/to/hand_keypoints.yaml
```

Use the current checkpoint explicitly if its path differs:

```powershell
python yolov26/scripts/train_hand_pose_p2.py --weights yolov26/models/yolov26_hand_keypoints_best.pt --data path/to/hand_keypoints.yaml
```

To build and inspect the architecture without training:

```powershell
python yolov26/scripts/train_hand_pose_p2.py --dry-run
```

The P2 architecture produces strides `[4, 8, 16, 32]`. In this environment the 640-pixel model
builds at about 27.9 GFLOPs, so expect more compute and latency than the standard pose model.
Training and held-out evaluation are required before using it as a result-bearing model. After
training, select the generated `best.pt` in the Hoverline model manager; the backend already accepts
21-point pose checkpoints.
