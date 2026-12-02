import argparse
import random
from pathlib import Path
from typing import Iterable

from PIL import Image


def read_label(path: Path) -> list[float]:
    values = [float(value) for value in path.read_text(encoding="utf-8").split()]
    if len(values) != 68:
        raise ValueError(f"Expected 68 values in {path}, found {len(values)}")
    return values


def transform_label(values: list[float], side: int) -> list[float]:
    transformed = values[:]
    offset = 0.0 if side == 0 else 0.5
    transformed[1] = values[1] * 0.5 + offset
    transformed[3] = values[3] * 0.5
    for index in range(5, len(values), 3):
        transformed[index] = values[index] * 0.5 + offset
    return transformed


def write_labels(path: Path, labels: Iterable[list[float]]) -> None:
    path.write_text(
        "\n".join(" ".join(f"{value:.6f}" for value in label) for label in labels) + "\n",
        encoding="utf-8",
    )


def create_split(input_root: Path, output_root: Path, split: str, seed: int, max_pairs: int | None) -> int:
    image_dir = input_root / split / "images"
    label_dir = input_root / split / "labels"
    output_images = output_root / split / "images"
    output_labels = output_root / split / "labels"
    output_images.mkdir(parents=True, exist_ok=True)
    output_labels.mkdir(parents=True, exist_ok=True)

    image_paths = sorted(image_dir.glob("*"))
    if len(image_paths) < 2:
        raise ValueError(f"Need at least two images in {image_dir}")

    pairs = list(zip(image_paths[::2], image_paths[1::2]))
    random.Random(seed).shuffle(pairs)
    if max_pairs is not None:
        pairs = pairs[:max_pairs]

    for pair_index, (left_path, right_path) in enumerate(pairs):
        left_label_path = label_dir / f"{left_path.stem}.txt"
        right_label_path = label_dir / f"{right_path.stem}.txt"
        with Image.open(left_path).convert("RGB") as left, Image.open(right_path).convert("RGB") as right:
            target_size = 320
            left = left.resize((target_size, target_size))
            right = right.resize((target_size, target_size))
            composite = Image.new("RGB", (target_size * 2, target_size))
            composite.paste(left, (0, 0))
            composite.paste(right, (target_size, 0))

        output_name = f"two_hand_{pair_index:06d}.jpg"
        composite.save(output_images / output_name, quality=95)
        write_labels(
            output_labels / f"two_hand_{pair_index:06d}.txt",
            (
                transform_label(read_label(left_label_path), 0),
                transform_label(read_label(right_label_path), 1),
            ),
        )

    return len(pairs)


def main() -> None:
    parser = argparse.ArgumentParser(description="Create synthetic two-hand YOLO pose examples from hand-keypoint images.")
    parser.add_argument("--input", type=Path, default=Path("dataset/hand_keypoints"))
    parser.add_argument("--output", type=Path, default=Path("dataset/two_hand_keypoints"))
    parser.add_argument("--seed", type=int, default=20261021)
    parser.add_argument("--max-pairs", type=int, default=None, help="Limit each split for a quick fine-tuning set.")
    args = parser.parse_args()

    counts = {
        split: create_split(args.input, args.output, split, args.seed + index, args.max_pairs)
        for index, split in enumerate(("train", "val"))
    }
    (args.output / "two_hand_keypoints.yaml").write_text(
        "path: dataset/two_hand_keypoints\n"
        "train: train/images\n"
        "val: val/images\n"
        "kpt_shape: [21, 3]\n"
        "flip_idx: [0, 1, 2, 4, 3, 10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 20]\n"
        "names:\n"
        "  0: hand\n",
        encoding="utf-8",
    )
    print(f"Created {counts['train']} train and {counts['val']} validation two-hand images")


if __name__ == "__main__":
    main()
