import argparse
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional, Sequence

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from ultralytics import YOLO


POSE_MODEL = Path("runs/pose/runs/yolov26_hand_keypoints/weights/best.pt")
DETECTOR_MODEL = Path("runs/detect/runs/yolov26_strong_finger/weights/best.pt")
HAND_LANDMARKER = Path("hand_landmarker.task")
HAND_LANDMARKER_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/1/hand_landmarker.task"
)
EMA_ALPHA = 0.7
LAST_GOOD_LIMIT_SECONDS = 0.3
DEPTH_EMA_ALPHA = 0.25
HAND_CONNECTIONS = (
    (0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15),
    (15, 16), (13, 17), (17, 18), (18, 19), (19, 20), (0, 17),
)


def depth_label(relative_hand_area: float) -> str:
    if relative_hand_area >= 0.16:
        return "NEAR"
    if relative_hand_area >= 0.06:
        return "MEDIUM"
    return "FAR"


def smooth_value(previous: Optional[float], current: float, alpha: float) -> float:
    if previous is None:
        return current
    return alpha * current + (1.0 - alpha) * previous


def ensure_hand_landmarker() -> None:
    if HAND_LANDMARKER.is_file():
        if HAND_LANDMARKER.stat().st_size == 0:
            raise RuntimeError(f"MediaPipe model is empty: {HAND_LANDMARKER}")
        return
    print(f"Downloading MediaPipe hand model to {HAND_LANDMARKER}...")
    temporary_path = HAND_LANDMARKER.with_suffix(".download")
    try:
        urllib.request.urlretrieve(HAND_LANDMARKER_URL, temporary_path)
        if temporary_path.stat().st_size == 0:
            raise RuntimeError("The downloaded MediaPipe model is empty.")
        temporary_path.replace(HAND_LANDMARKER)
    except (OSError, urllib.error.URLError) as error:
        raise RuntimeError(f"Could not download MediaPipe model: {error}") from error
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


def landmark_box(landmarks: Sequence, width: int, height: int) -> tuple[float, float, float, float]:
    xs = [landmark.x for landmark in landmarks]
    ys = [landmark.y for landmark in landmarks]
    x1, x2 = max(0.0, min(xs)) * width, min(1.0, max(xs)) * width
    y1, y2 = max(0.0, min(ys)) * height, min(1.0, max(ys)) * height
    return x1, y1, x2, y2


def draw_landmarks(frame, landmarks: Sequence) -> None:
    height, width = frame.shape[:2]
    points = [(round(point.x * width), round(point.y * height)) for point in landmarks]
    for first, second in HAND_CONNECTIONS:
        cv2.line(frame, points[first], points[second], (80, 220, 80), 2)
    for point_id, point in enumerate(points):
        color = (0, 220, 255) if point_id in (0, 4, 8, 12, 16, 20) else (255, 180, 0)
        cv2.circle(frame, point, 5, color, -1)


def annotate_hand_metrics(
    frame,
    centers: list[tuple[float, float]],
    sizes: list[float],
    title: str,
) -> None:
    for index, center in enumerate(centers, start=1):
        point = tuple(round(value) for value in center)
        cv2.circle(frame, point, 6, (0, 255, 0), -1)
        cv2.putText(
            frame, f"hand {index}", (point[0] - 30, point[1] - 12),
            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 2,
        )
        hand_size = sizes[index - 1]
        cv2.putText(
            frame, f"size {hand_size:.1%} | {depth_label(hand_size)}",
            (point[0] - 55, point[1] + 28),
            cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 2,
        )
    cv2.putText(frame, title, (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 0), 2)


def smooth_detections(
    detections: list[tuple[tuple[float, float], float]],
    previous_centers: list[tuple[float, float]],
    previous_sizes: list[float],
    last_good_centers: list[tuple[float, float]],
    last_good_sizes: list[float],
    last_good_time: float,
) -> tuple[list[tuple[float, float]], list[float], float]:
    if detections:
        detections.sort(key=lambda detection: detection[0][0])
        centers = [detection[0] for detection in detections]
        sizes = [detection[1] for detection in detections]
        smoothed_centers = [
            (
                smooth_value(previous_centers[i][0] if i < len(previous_centers) else None, center[0], EMA_ALPHA),
                smooth_value(previous_centers[i][1] if i < len(previous_centers) else None, center[1], EMA_ALPHA),
            )
            for i, center in enumerate(centers)
        ]
        smoothed_sizes = [
            smooth_value(previous_sizes[i] if i < len(previous_sizes) else None, size, DEPTH_EMA_ALPHA)
            for i, size in enumerate(sizes)
        ]
        return smoothed_centers, smoothed_sizes, time.monotonic()

    if last_good_centers and time.monotonic() - last_good_time <= LAST_GOOD_LIMIT_SECONDS:
        return last_good_centers, last_good_sizes, last_good_time
    return [], [], 0.0


def run_yolo(args: argparse.Namespace, cap: cv2.VideoCapture) -> None:
    if not args.pose_model.is_file():
        raise FileNotFoundError(f"Pose checkpoint was not found: {args.pose_model}")
    if not args.detector.is_file():
        raise FileNotFoundError(f"Detector checkpoint was not found: {args.detector}")

    pose_model = YOLO(str(args.pose_model))
    detector = YOLO(str(args.detector))
    print(f"Using pose model: {args.pose_model}")
    print(f"Using palm/finger detector: {args.detector}")

    previous_centers: list[tuple[float, float]] = []
    previous_sizes: list[float] = []
    last_good_centers: list[tuple[float, float]] = []
    last_good_sizes: list[float] = []
    last_good_time = 0.0

    while True:
        success, frame = cap.read()
        if not success:
            print("Failed to read webcam frame.")
            break

        pose_result = pose_model(frame, imgsz=320, conf=0.15, verbose=False)[0]
        pose_annotated = pose_result.plot(img=frame.copy())
        height, width = frame.shape[:2]
        frame_area = float(width * height)
        detections = []
        for box in pose_result.boxes.xyxy.tolist():
            center = ((box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0)
            size = max(0.0, (box[2] - box[0]) * (box[3] - box[1])) / frame_area
            detections.append((center, size))

        centers, sizes, last_good_time = smooth_detections(
            detections, previous_centers, previous_sizes,
            last_good_centers, last_good_sizes, last_good_time,
        )
        previous_centers, previous_sizes = centers, sizes
        if detections:
            last_good_centers, last_good_sizes = centers, sizes
        annotate_hand_metrics(pose_annotated, centers, sizes, "YOLO pose model (21 keypoints)")

        detector_result = detector(frame, imgsz=640, conf=0.25, verbose=False)[0]
        detector_annotated = detector_result.plot(img=frame.copy())
        cv2.putText(
            detector_annotated, "YOLO palm/finger detector", (12, 28),
            cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2,
        )
        cv2.imshow("YOLOv26 Trained Models Comparison", cv2.hconcat([pose_annotated, detector_annotated]))
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break


def run_v26_preview(cap: cv2.VideoCapture) -> None:
    ensure_hand_landmarker()
    options = vision.HandLandmarkerOptions(
        base_options=python.BaseOptions(model_asset_path=str(HAND_LANDMARKER)),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2,
        min_hand_detection_confidence=0.7,
        min_hand_presence_confidence=0.7,
        min_tracking_confidence=0.7,
    )
    last_timestamp_ms = 0
    previous_centers: list[tuple[float, float]] = []
    previous_sizes: list[float] = []
    last_good_centers: list[tuple[float, float]] = []
    last_good_sizes: list[float] = []
    last_good_time = 0.0

    with vision.HandLandmarker.create_from_options(options) as landmarker:
        while True:
            success, frame = cap.read()
            if not success:
                print("Failed to read webcam frame.")
                break
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            timestamp_ms = max(time.monotonic_ns() // 1_000_000, last_timestamp_ms + 1)
            result = landmarker.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb),
                timestamp_ms,
            )
            last_timestamp_ms = timestamp_ms
            landmark_view = frame.copy()
            detections = []
            for landmarks in result.hand_landmarks:
                draw_landmarks(landmark_view, landmarks)
                x1, y1, x2, y2 = landmark_box(landmarks, frame.shape[1], frame.shape[0])
                frame_area = float(frame.shape[0] * frame.shape[1])
                detections.append(
                    (((x1 + x2) / 2.0, (y1 + y2) / 2.0), (x2 - x1) * (y2 - y1) / frame_area)
                )

            centers, sizes, last_good_time = smooth_detections(
                detections, previous_centers, previous_sizes,
                last_good_centers, last_good_sizes, last_good_time,
            )
            previous_centers, previous_sizes = centers, sizes
            if detections:
                last_good_centers, last_good_sizes = centers, sizes
            annotate_hand_metrics(landmark_view, centers, sizes, "MediaPipe hand landmarks")

            bounds_view = frame.copy()
            for landmarks in result.hand_landmarks:
                x1, y1, x2, y2 = landmark_box(landmarks, frame.shape[1], frame.shape[0])
                cv2.rectangle(bounds_view, (round(x1), round(y1)), (round(x2), round(y2)), (0, 255, 255), 2)
            annotate_hand_metrics(bounds_view, centers, sizes, "MediaPipe hand bounds")
            cv2.imshow("Hand Models Comparison (v26 preview route)", cv2.hconcat([landmark_view, bounds_view]))
            if cv2.waitKey(1) & 0xFF == ord("q") or cv2.getWindowProperty(
                "Hand Models Comparison (v26 preview route)", cv2.WND_PROP_VISIBLE
            ) < 1:
                break


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the hand webcam pipeline.")
    parser.add_argument("--backend", choices=("v26-preview", "yolo"), default="v26-preview")
    parser.add_argument("--pose-model", type=Path, default=POSE_MODEL)
    parser.add_argument("--detector", type=Path, default=DETECTOR_MODEL)
    parser.add_argument("--camera", type=int, default=0)
    args = parser.parse_args()

    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        raise RuntimeError("Could not open webcam. Check that your camera is connected and not used by another app.")
    try:
        if args.backend == "v26-preview":
            run_v26_preview(cap)
        else:
            run_yolo(args, cap)
    finally:
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
