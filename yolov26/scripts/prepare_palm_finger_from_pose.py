import argparse
import shutil
from pathlib import Path


FINGER_GROUPS = (
    (1, 2, 3, 4),
    (5, 6, 7, 8),
    (9, 10, 11, 12),
    (13, 14, 15, 16),
    (17, 18, 19, 20),
)
PALM_POINTS = (0, 5, 9, 13, 17)


def point_is_visible(point: list[float]) -> bool:
    return len(point) == 3 and point[2] > 0


def box_from_points(points: list[list[float]]) -> tuple[float, float, float, float] | None:
    visible = [point for point in points if point_is_visible(point)]
    if not visible:
        return None
    xs = [point[0] for point in visible]
    ys = [point[1] for point in visible]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    return (
        (x_min + x_max) / 2,
        (y_min + y_max) / 2,
        x_max - x_min,
        y_max - y_min,
    )


def convert_label(source: Path, destination: Path) -> None:
    values = [float(value) for value in source.read_text(encoding="utf-8").split()]
    if len(values) != 5 + 21 * 3:
        raise ValueError(f"{source} is not a single 21-point pose label")

    keypoints = [values[index : index + 3] for index in range(5, len(values), 3)]
    boxes: list[str] = []
    palm_box = box_from_points([keypoints[index] for index in PALM_POINTS])
    if palm_box:
        boxes.append("0 " + " ".join(f"{value:.6f}" for value in palm_box))

    for group in FINGER_GROUPS:
        finger_box = box_from_points([keypoints[index] for index in group])
        if finger_box:
            boxes.append("1 " + " ".join(f"{value:.6f}" for value in finger_box))

    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text("\n".join(boxes) + ("\n" if boxes else ""), encoding="utf-8")


def convert_split(source_root: Path, destination_root: Path, split: str) -> int:
    source_images = source_root / split / "images"
    source_labels = source_root / split / "labels"
    destination_images = destination_root / split / "images"
    destination_labels = destination_root / split / "labels"
    destination_images.mkdir(parents=True, exist_ok=True)
    destination_labels.mkdir(parents=True, exist_ok=True)
    count = 0

    for image_path in source_images.iterdir():
        if not image_path.is_file():
            continue
        label_path = source_labels / f"{image_path.stem}.txt"
        if not label_path.exists():
            continue
        shutil.copy2(image_path, destination_images / image_path.name)
        convert_label(label_path, destination_labels / label_path.name)
        count += 1
    return count


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Create baseline palm/finger boxes from the existing 21-point pose labels."
    )
    parser.add_argument("--source", type=Path, default=Path("dataset/hand_keypoints"))
    parser.add_argument("--output", type=Path, default=Path("dataset/palm_finger"))
    args = parser.parse_args()

    counts = {split: convert_split(args.source, args.output, split) for split in ("train", "val")}
    (args.output / "hand.yaml").write_text(
        "path: dataset/palm_finger\n"
        "train: train/images\n"
        "val: val/images\n"
        "nc: 2\n"
        'names: ["palm", "finger"]\n',
        encoding="utf-8",
    )
    print(f"Prepared baseline detector dataset: {counts['train']} train, {counts['val']} validation images")
    print("Review occluded/overlapping examples before using this dataset to claim SOP 3 robustness.")


if __name__ == "__main__":
    main()
