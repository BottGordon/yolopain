# Main hand-pose training dataset

This folder contains the 26,677 manually labeled training and validation photos from the separate YOLOv26 training workspace, divided into ZIP parts small enough for GitHub's per-file size limit.

- Training: 18,724 images with matching labels.
- Validation: 7,953 images with matching labels.
- There is no held-out test split in this export. Do not report validation as independent test performance.
- `hand_keypoints.yaml` is included in the first ZIP part. Cache files are excluded.

To reconstruct the dataset, extract every `hand-keypoints-part-*.zip` into the same empty folder. The archives merge into `train/images`, `train/labels`, `val/images`, and `val/labels`.
