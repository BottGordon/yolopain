# SOP Code and Explanation

This note shows the main code sections used to explain how the hand-tracking
system addresses the three SOPs.

## 1. Overall Processing Flow

The webcam pipeline follows this sequence:

1. Capture a webcam frame.
2. Detect hands, palms, fingers, or hand landmarks.
3. Calculate the center and size of each detected hand.
4. Smooth the coordinates to reduce shaking.
5. Reuse the last valid coordinates briefly when detection is lost.
6. Display the processed results.

The main implementation is in
[`webcam_yolov26.py`](./webcam_yolov26.py).

## 2. SOP 1: Localization Accuracy

### Code

```python
def smooth_value(previous, current, alpha):
    if previous is None:
        return current
    return alpha * current + (1.0 - alpha) * previous
```

The function is used by `smooth_detections()` in
[`webcam_yolov26.py`](./webcam_yolov26.py).

### Explanation

The detector may produce slightly different coordinates from frame to frame,
even when the hand is not moving. Exponential moving average (EMA) smoothing
combines the new coordinate with the previous coordinate:

- `current` is the latest detected position.
- `previous` is the position from the previous frame.
- `alpha` controls how strongly the new position affects the result.

This reduces coordinate jitter and makes hand movement more stable.

## 3. SOP 2: Small Finger Detection

### Code

```python
results = model.train(
    data="dataset/palm_finger/hand.yaml",
    epochs=200,
    imgsz=640,
    batch=32,
    pretrained=True,
)
```

This training configuration is in
[`stronger_finger_training.py`](./stronger_finger_training.py).

### Explanation

The detector is fine-tuned using labeled `palm` and `finger` examples.
Individual fingers are small targets, so the training uses a relatively large
image size of `640` pixels to preserve more finger detail.

The trained detector is loaded by the webcam pipeline and produces bounding
boxes for palms and fingers.

## 4. SOP 3: Occlusion and Temporary Tracking Loss

### Code

```python
if last_good_centers and time.monotonic() - last_good_time <= LAST_GOOD_LIMIT_SECONDS:
    return last_good_centers, last_good_sizes, last_good_time
return [], [], 0.0
```

The cache duration is defined in
[`webcam_yolov26.py`](./webcam_yolov26.py):

```python
LAST_GOOD_LIMIT_SECONDS = 0.3
```

### Explanation

When a finger or hand is briefly hidden, the detector may return no result.
Instead of immediately losing the displayed position, the system uses the last
valid position for up to `0.3` seconds.

If detection is still missing after that time, the cache is discarded. This
prevents the system from displaying an outdated hand position indefinitely.

The same tracking idea is also demonstrated in
[`custom_yolov26_tracker.py`](./custom_yolov26_tracker.py) and
[`live_finger_tracker.py`](./live_finger_tracker.py).

## 5. Two-Panel Display

### Code

```python
cv2.imshow(
    "YOLOv26 Trained Models Comparison",
    cv2.hconcat([pose_annotated, detector_annotated])
)
```

### Explanation

The two annotated images are joined horizontally:

- The left panel shows the hand pose and 21 keypoints.
- The right panel shows palm and finger detections.

This makes it possible to compare the two model outputs in real time.

## 6. Current Implementation Status

Based on [`project_notes.md`](./project_notes.md):

- SOP 1 is integrated through EMA coordinate smoothing and short-term caching.
- SOP 2 has a trained palm/finger detector baseline.
- SOP 3 is partially implemented and still needs testing with real occlusion,
  crossing hands, varied lighting, and webcam-specific data.
