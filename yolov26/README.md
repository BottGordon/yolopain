# YOLOv26 hand-pose model and P2 training

The active browser backend accepts a trained 21-keypoint YOLO pose checkpoint. The warm-start script expects a standard YOLO26n-Pose hand checkpoint with P3/P4/P5 outputs. Supply your own checkpoint at `models/yolov26_hand_keypoints_best.pt` or pass `--weights`. The optional crop pass in the app remains a separate inference-time
comparison.

## Build the P2 hand-pose model

`configs/yolo26n-hand-pose-p2.yaml` adds a stride-4 P2 output while keeping the 21-point hand pose
head. `scripts/train_hand_pose_p2.py` builds this model and warm-starts it from the existing
hand-pose checkpoint. It maps the compatible P3/P4/P5 pose-head weights to their matching scales;
the new P2-specific branch must be learned from training data.

The prepared dataset and P2 checkpoint are not included in this game checkout. The local training
workspace records a matched P2-P5 run that was evaluated on validation only; its checkpoint and
run outputs are untracked local files, not part of this checkout or remote branch. This is not an
independent test result. Provide a reviewed Ultralytics pose dataset YAML that declares
`kpt_shape: [21, 3]`:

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

The intended strides are `[4, 8, 16, 32]`. Record the measured GFLOPs and number of transferred tensors from the dry run for the exact source checkpoint and environment.
Training and held-out evaluation are required before using it as a result-bearing model. After
training, select the generated `best.pt` under **Camera setup → Manage model and logs**; the backend already accepts
21-point pose checkpoints.

The landmark order is wrist followed by four points for each finger in thumb, index, middle, ring,
little-finger order. Its horizontal-flip map must preserve those anatomical indices. The currently
selected P2 checkpoint was trained with a non-identity flip map that did not match this order;
changing the dataset YAML cannot repair those weights. Retrain from a compatible checkpoint with
the corrected map, then evaluate it on the held-out reviewed test set.

## One-day fine-tune and evaluation

1. Record the warm-start checkpoint SHA-256, source architecture and training data provenance. Use a
   trusted 21-keypoint YOLO26n-Pose hand checkpoint with the same landmark order and one hand class.
   Run the dry run and record the output. Treat a detection checkpoint or stock COCO body-pose
   checkpoint as incompatible with this transfer path.
2. Run `python research/audit_dataset.py path/to/data.yaml`. Check the 21-point order, visibility,
   and missing labels. Split by participant or recording session before extracting frames. Review
   the held-out annotations independently on the source photos without showing any model outputs.
   Keep the test set out of hyperparameter selection and out of the warm-start training data.
3. On the RTX 5070, use a Blackwell-compatible PyTorch CUDA wheel. Check
   `torch.cuda.get_device_capability()` and run a CUDA tensor operation in the training environment.
   Run one full trial epoch at batch 2, 640 pixels and device 0. Measure peak VRAM and elapsed time,
   including validation, before committing the remaining GPU window. Reserve time for all evaluations.
4. Select weights using validation only. On the same held-out photos, evaluate the original hand
   checkpoint and the fine-tuned hand checkpoint. Add a standard P3/P4/P5 model fine-tuned
   on the same data with matched settings if making a claim about the contribution of P2. Fix the
   hand matching rule and normalized fingertip PCK threshold in advance and count missed hands as
   missed visible points. Report overall and small-hand, occlusion and stationary results with
   sample counts, hand recall and median/p95 latency. Use the same hardware and document whether
   timing includes preprocessing and crop inference.
