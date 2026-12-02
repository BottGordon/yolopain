"""Compare the hand-pose checkpoint with untouched pretrained YOLOv26 inference.

The top panel uses the project's 21-keypoint hand checkpoint. The bottom panel
uses the standard YOLOv26 checkpoint directly, without smoothing, caching,
cropping, or custom post-processing.
"""

from pathlib import Path

import cv2
from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
HAND_POSE_MODEL = ROOT / "models" / "yolov26_hand_keypoints_best.pt"
VANILLA_MODEL = ROOT / "models" / "yolo26n.pt"
WINDOW_TITLE = "Hoverline comparison: hand pose vs vanilla YOLOv26"


def labeled(frame, title):
    output = frame.copy()
    cv2.rectangle(output, (0, 0), (output.shape[1], 42), (15, 15, 15), -1)
    cv2.putText(
        output,
        title,
        (14, 28),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.75,
        (255, 255, 255),
        2,
        cv2.LINE_AA,
    )
    return output


def main():
    for model_path in (HAND_POSE_MODEL, VANILLA_MODEL):
        if not model_path.is_file():
            raise FileNotFoundError(f"Model checkpoint was not found: {model_path}")

    hand_pose = YOLO(str(HAND_POSE_MODEL))
    vanilla = YOLO(str(VANILLA_MODEL))
    camera = cv2.VideoCapture(0)
    if not camera.isOpened():
        raise RuntimeError("Could not open webcam.")

    try:
        while True:
            ok, frame = camera.read()
            if not ok:
                raise RuntimeError("Could not read a webcam frame.")

            hand_result = hand_pose.predict(
                source=frame,
                imgsz=640,
                conf=0.25,
                verbose=False,
            )[0]
            vanilla_result = vanilla.predict(
                source=frame,
                imgsz=640,
                conf=0.25,
                verbose=False,
            )[0]

            top = labeled(hand_result.plot(img=frame.copy()), "Project hand-pose model (21 keypoints)")
            bottom = labeled(vanilla_result.plot(img=frame.copy()), "Untouched vanilla YOLOv26")
            comparison = cv2.vconcat((top, bottom))
            cv2.imshow(WINDOW_TITLE, comparison)

            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    finally:
        camera.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
