from ultralytics import YOLO

# Combined SOP 2/SOP 3 palm/finger detector training.
# SOP 2 is addressed through small-target-focused settings; SOP 3 requires
# representative occlusion examples in the detector dataset.

CHECKPOINT = "runs/detect/runs/yolov26_strong_finger/weights/last.pt"
model = YOLO(CHECKPOINT)

# Standard Ultralytics training arguments.
# For a thesis prototype, this is the easiest route to a real custom model.
if __name__ == "__main__":
    results = model.train(
        data="dataset/palm_finger/hand.yaml",
        epochs=200,
        imgsz=640,
        batch=32,
        device=0,
        project="runs",
        name="yolov26_strong_finger",
        pretrained=True,
        patience=30,
        optimizer="AdamW",
        lr0=0.001,
        weight_decay=0.0005,
        workers=0,
        cache=None,
        deterministic=False,
        amp=True,
        resume=True,
        exist_ok=True,
    )

    print(results)
