import time
from typing import Dict, Optional, Tuple

import cv2
from ultralytics import YOLO

MODEL_PATH = "runs/yolov26_palm_finger/weights/best.pt"

# Replace with your actual custom classes.
CLASS_NAMES = {0: "palm", 1: "finger"}


def ema(prev: Optional[Tuple[float, float]], curr: Tuple[float, float], alpha: float = 0.7):
    if prev is None:
        return curr
    x = alpha * curr[0] + (1.0 - alpha) * prev[0]
    y = alpha * curr[1] + (1.0 - alpha) * prev[1]
    return (x, y)


def main() -> None:
    model = YOLO(MODEL_PATH)
    cap = cv2.VideoCapture(0)
    last_good: Dict[int, Tuple[float, float]] = {}
    last_seen: Dict[int, float] = {}
    cache_limit = 0.30  # 300 ms

    while True:
        ok, frame = cap.read()
        if not ok:
            break

        results = model(frame, imgsz=640, conf=0.25, verbose=False)
        result = results[0]

        for box in result.boxes:
            cls_id = int(box.cls.item())
            conf = float(box.conf.item())
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            cx = (x1 + x2) / 2.0
            cy = (y1 + y2) / 2.0

            if conf < 0.5:
                if cls_id in last_good and (time.time() - last_seen.get(cls_id, 0.0)) < cache_limit:
                    cx, cy = ema(last_good.get(cls_id), (cx, cy), alpha=0.6)
                else:
                    continue

            last_good[cls_id] = (cx, cy)
            last_seen[cls_id] = time.time()

            cv2.circle(frame, (int(cx), int(cy)), 6, (0, 255, 0), -1)
            label = f"{CLASS_NAMES.get(cls_id, str(cls_id))}:{conf:.2f}"
            cv2.putText(frame, label, (int(x1), int(y1) - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)

        cv2.imshow("YOLOv26 custom palm/finger tracker", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
