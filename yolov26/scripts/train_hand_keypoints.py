import torch

from ultralytics import YOLO


DATA = "dataset/hand_keypoints/hand_keypoints.yaml"
CHECKPOINT = "runs/pose/runs/yolov26_hand_keypoints/weights/last.pt"
DEVICE = 0

if not torch.cuda.is_available():
    raise RuntimeError("CUDA GPU is required for training, but no CUDA device is available.")


if __name__ == "__main__":
    model = YOLO(CHECKPOINT)
    model.train(
        data=DATA,
        epochs=100,
        imgsz=320,
        batch=32,
        project="runs",
        name="yolov26_hand_keypoints",
        resume=True,
        device=DEVICE,
        patience=0,
        workers=12,
        exist_ok=True,
    )
