from ultralytics import YOLO

# This is the practical route for your thesis: keep YOLOv26 as the base detector,
# but train it on custom classes: palm and finger.
# You do NOT need to rewrite YOLO internals just to start.

MODEL = YOLO("yolo26n.pt")

MODEL.train(
    data="hand.yaml",
    epochs=150,
    imgsz=640,
    batch=16,
    project="runs",
    name="yolov26_palm_finger",
    pretrained=True,
    device=0,
    exist_ok=True,
)

# After training, export or use the best model:
# MODEL = YOLO("runs/yolov26_palm_finger/weights/best.pt")
