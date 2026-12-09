"""Warm-start and train the 21-keypoint YOLO26 hand-pose P2 model."""
from __future__ import annotations

import argparse
import re
from pathlib import Path
from tempfile import TemporaryDirectory

import torch
import yaml
from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "configs" / "yolo26n-hand-pose-p2.yaml"
DEFAULT_WEIGHTS = ROOT / "models" / "yolov26_hand_keypoints_best.pt"

# Layers 0–16 are unchanged. The P2 path shifts the matching P3/P4/P5 neck
# layers, so map them by role instead of relying on their new sequential index.
LAYER_MAP = {**{i: i for i in range(17)}, 17: 23, 18: 24, 19: 25, 20: 26, 21: 27, 22: 28}
POSE_LAYER_OLD = 23
POSE_LAYER_NEW = 29
POSE_BRANCHES = {
    "cv2",
    "cv3",
    "cv4_kpts",
    "one2one_cv2",
    "one2one_cv3",
    "one2one_cv4_kpts",
}


def warm_start_pose_model(source, target) -> int:
    source_state = source.model.state_dict()
    target_state = target.model.state_dict()
    copied = 0

    for source_key, source_value in source_state.items():
        match = re.match(r"^model\.(\d+)\.(.+)$", source_key)
        if not match:
            continue
        layer = int(match.group(1))
        suffix = match.group(2)
        if layer == POSE_LAYER_OLD:
            parts = suffix.split(".")
            if len(parts) > 1 and parts[0] in POSE_BRANCHES and parts[1].isdigit():
                parts[1] = str(int(parts[1]) + 1)
            target_key = f"model.{POSE_LAYER_NEW}." + ".".join(parts)
        elif layer in LAYER_MAP:
            target_key = f"model.{LAYER_MAP[layer]}.{suffix}"
        else:
            continue

        target_value = target_state.get(target_key)
        if target_value is None or target_value.shape != source_value.shape:
            continue
        target_value.copy_(source_value)
        copied += 1

    target.model.load_state_dict(target_state, strict=True)
    if copied == 0:
        raise RuntimeError("No compatible weights transferred from the hand checkpoint.")
    return copied


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights", type=Path, default=DEFAULT_WEIGHTS)
    parser.add_argument("--data", type=Path, help="Ultralytics pose dataset YAML (21 keypoints).")
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--device", default="auto", help="auto, cpu, or a CUDA device index.")
    parser.add_argument("--dry-run", action="store_true", help="Build and warm-start P2 without training.")
    args = parser.parse_args()

    weights = args.weights.expanduser().resolve()
    if not weights.is_file():
        raise FileNotFoundError(f"Hand-pose checkpoint not found: {weights}")

    device = args.device
    if device == "auto":
        device = 0 if torch.cuda.is_available() else "cpu"
    if device == "cpu" and not args.dry_run:
        print("Warning: P2 pose training on CPU can be very slow.")

    source = YOLO(str(weights))
    source_shape = source.model.yaml.get("kpt_shape")
    if source.task != "pose" or source_shape != [21, 3]:
        raise ValueError(f"Expected a 21-point pose checkpoint; found task={source.task}, kpt_shape={source_shape}.")

    target = YOLO(str(CONFIG), task="pose")
    with torch.no_grad():
        copied = warm_start_pose_model(source, target)
    print(f"P2-Pose architecture ready; transferred {copied} compatible tensors from {weights.name}.")
    print("The added P2 head is initialized for training; it is not a trained P2 checkpoint yet.")
    if args.dry_run:
        print(f"Output strides: {target.model.stride.tolist()}")
        target.info()
        return

    if not args.data:
        parser.error("--data is required for training. Supply a reviewed 21-keypoint hand dataset.")
    data = args.data.expanduser().resolve()
    if not data.is_file():
        raise FileNotFoundError(f"Dataset YAML not found: {data}")
    with data.open("r", encoding="utf-8") as stream:
        dataset = yaml.safe_load(stream) or {}
    if dataset.get("kpt_shape") != [21, 3]:
        raise ValueError("Dataset YAML must declare kpt_shape: [21, 3].")

    # Ultralytics can rebuild a YAML-only model during trainer setup. Load
    # the initialized P2 weights as a checkpoint so the trainer receives them.
    with TemporaryDirectory(prefix="yolopain-p2-") as temp_dir:
        initial_weights = Path(temp_dir) / "p2-warm-start.pt"
        target.save(initial_weights)
        YOLO(str(initial_weights), task="pose").train(
            data=str(data),
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            device=device,
            workers=0,
            project=str(ROOT / "runs"),
            name="yolov26_hand_pose_p2",
            pretrained=True,
            resume=False,
            patience=25,
        )
    print("Training finished. Select the resulting best.pt in Hoverline → Camera setup → Manage model and logs to use the P2 model.")


if __name__ == "__main__":
    main()
