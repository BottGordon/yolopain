import time
from typing import Dict, Optional, Tuple

import cv2
from ultralytics import YOLO

MODEL_PATH = "runs/yolov26_strong_finger/weights/best.pt"

CLASS_NAMES = {0: "palm", 1: "finger"}


def ema(prev: Optional[Tuple[float, float]], curr: Tuple[float, float], alpha: float = 0.75):
    if prev is None:
        return curr
    x = alpha * curr[0] + (1.0 - alpha) * prev[0]
    y = alpha * curr[1] + (1.0 - alpha) * prev[1]
    return (x, y)


def main() -> None:
    model = YOLO(MODEL_PATH)
    cap = cv2.VideoCapture(0)

    if not cap.isOpened():
        raise RuntimeError("Could not open webcam. Try changing index 0 to 1 if needed.")

    last_good: Dict[int, Tuple[float, float]] = {}
    last_seen: Dict[int, float] = {}
    cache_limit = 0.30

    print("Press 'q' to quit.")

    while True:
        ok, frame = cap.read()
        if not ok:
            print("Webcam frame read failed.")
            break

        results = model(frame, imgsz=640, conf=0.25, verbose=False)
        result = results[0]

        current_time = time.time()

        for box in result.boxes:
            cls_id = int(box.cls.item())
            conf = float(box.conf.item())
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            cx = (x1 + x2) / 2.0
            cy = (y1 + y2) / 2.0

            if conf < 0.5:
                if cls_id in last_good and (current_time - last_seen.get(cls_id, 0.0)) < cache_limit:
                    cx, cy = ema(last_good.get(cls_id), (cx, cy), alpha=0.6)
                else:
                    continue

            last_good[cls_id] = (cx, cy)
            last_seen[cls_id] = current_time

            cv2.circle(frame, (int(cx), int(cy)), 6, (0, 255, 0), -1)
            label = f"{CLASS_NAMES.get(cls_id, str(cls_id))}:{conf:.2f}"
            cv2.putText(frame, label, (int(x1), int(y1)-10), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0,255,0), 2)

        cv2.imshow("YOLOv26 Strong Finger Tracker", frame)
        if cv2.waitKey(1) & 0xFF == ord('q'):
            break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
