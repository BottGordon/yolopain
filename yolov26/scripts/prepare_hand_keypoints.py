import argparse
import json
import time
import urllib.request
from pathlib import Path


DEFAULT_SOURCE = Path("..") / "hand-keypoints.ndjson"
DEFAULT_OUTPUT = Path("dataset") / "hand_keypoints"


def download_image(url: str, destination: Path, retries: int = 5) -> None:
    if destination.exists() and destination.stat().st_size > 0:
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = destination.with_suffix(destination.suffix + ".part")
    for attempt in range(1, retries + 1):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(request, timeout=45) as response, temporary_path.open("wb") as image_file:
                image_file.write(response.read())
            temporary_path.replace(destination)
            return
        except (OSError, urllib.error.URLError) as error:
            temporary_path.unlink(missing_ok=True)
            if attempt == retries:
                raise RuntimeError(f"Failed to download {url} after {retries} attempts") from error
            print(f"Download attempt {attempt}/{retries} failed; retrying...")
            time.sleep(1)


def write_labels(annotations: list, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    content = "\n".join(" ".join(str(value) for value in annotation) for annotation in annotations)
    destination.write_text(content + "\n", encoding="utf-8")


def prepare_dataset(source: Path, output: Path, limit: int | None = None) -> tuple[int, int]:
    counts = {"train": 0, "val": 0}
    processed = 0

    with source.open("r", encoding="utf-8") as dataset_file:
        for line in dataset_file:
            record = json.loads(line)
            if record.get("type") != "image":
                continue

            split = record.get("split")
            if split not in counts:
                continue
            if limit is not None and processed >= limit:
                break

            filename = Path(record["file"]).name
            image_path = output / split / "images" / filename
            label_path = output / split / "labels" / f"{Path(filename).stem}.txt"
            annotations = record["annotations"].get("pose", [])
            if not annotations:
                raise ValueError(f"Record has no pose annotations: {filename}")

            download_image(record["url"], image_path)
            write_labels(annotations, label_path)
            counts[split] += 1
            processed += 1
            if processed % 100 == 0:
                print(f"Prepared {processed} images...")

    yaml_path = output / "hand_keypoints.yaml"
    yaml_path.write_text(
        "path: .\n"
        "train: train/images\n"
        "val: val/images\n"
        "kpt_shape: [21, 3]\n"
        "flip_idx: [0, 1, 2, 4, 3, 10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 20]\n"
        "names:\n"
        "  0: hand\n",
        encoding="utf-8",
    )
    return counts["train"], counts["val"]


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert the Hand Keypoints NDJSON dataset to Ultralytics pose format.")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--limit", type=int, default=None, help="Prepare only the first N images for a small test.")
    args = parser.parse_args()

    if not args.source.exists():
        raise FileNotFoundError(f"Dataset file not found: {args.source.resolve()}")

    train_count, val_count = prepare_dataset(args.source, args.output, args.limit)
    print(f"Dataset ready: {train_count} train images, {val_count} validation images")
    print(f"Training YAML: {args.output / 'hand_keypoints.yaml'}")


if __name__ == "__main__":
    main()
