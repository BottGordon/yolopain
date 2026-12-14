"""Prepare reviewed gameplay images for YOLO pose training; never auto-approve predictions.

Edit/correct exported labels_pseudo/*.txt in an annotation tool first. Copy
review_template.json to reviewed.json, approve checked images, and assign each
participant entirely to train, val or test. Run with --help for paths.
"""
import argparse
import hashlib
import json
import math
import shutil
from pathlib import Path

HAND_FLIP_IDX = (0, 1, 2, 4, 3, 10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 20)


def inside(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f"Missing or unsafe dataset path: {relative}")
    return path


def check_label(text, negative):
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines and not negative:
        raise ValueError("An empty label requires negative:true after verifying that no hand is present.")
    if lines and negative:
        raise ValueError("A reviewed negative image must have an empty label.")
    for line in lines:
        values = [float(x) for x in line.split()]
        if len(values) != 68 or not all(math.isfinite(x) for x in values) or values[0] != 0:
            raise ValueError("Expected class 0 and 21 hand points: 68 finite values per row.")
        if not all(0 <= x <= 1 for x in values[1:5]) or min(values[3:5]) <= 0:
            raise ValueError("Invalid normalized hand box.")
        for i in range(5, 68, 3):
            x, y, visibility = values[i:i + 3]
            if visibility not in (0, 1, 2) or (visibility and not (0 <= x <= 1 and 0 <= y <= 1)):
                raise ValueError("Invalid keypoint coordinates or visibility.")


def prepare(source, review, output):
    source, output = Path(source).resolve(), Path(output).resolve()
    if output.exists() and any(output.iterdir()):
        raise ValueError("Use a new or empty output directory.")
    manifest = {frame['image']: frame for frame in json.loads((source / 'manifest.json').read_text())}
    checked = json.loads(Path(review).read_text())
    people, sessions, seen_images, hashes, selected = {}, {}, set(), {}, []
    for item in checked:
        if item.get('approved') is not True:
            continue
        name, split = item['image'], item.get('split')
        if split not in ('train', 'val', 'test') or name not in manifest or name in seen_images:
            raise ValueError(f"Invalid split, unknown image or duplicate approval: {name}")
        seen_images.add(name)
        frame = manifest[name]
        for key, groups in [('participantId', people), ('sessionId', sessions)]:
            group = frame.get(key)
            if not group or (group in groups and groups[group] != split):
                raise ValueError(f"Keep each {key} entirely in one split: {group}")
            groups[group] = split
        image, label = inside(source, name), inside(source, frame['label'])
        text = label.read_text()
        check_label(text, item.get('negative') is True)
        digest = hashlib.sha256(image.read_bytes()).hexdigest()
        if digest in hashes and hashes[digest] != split:
            raise ValueError("Exact duplicate images cross splits; remove the leakage before training.")
        hashes[digest] = split
        selected.append((split, image, text, frame))
    if not {'train', 'val'}.issubset({row[0] for row in selected}):
        raise ValueError("Approve independent train and val participant groups before preparing a dataset.")
    for split, image, text, _ in selected:
        images, labels = output / 'images' / split, output / 'labels' / split
        images.mkdir(parents=True, exist_ok=True)
        labels.mkdir(parents=True, exist_ok=True)
        shutil.copy2(image, images / image.name)
        (labels / (image.stem + '.txt')).write_text(text)
    config = [f'path: {json.dumps(str(output))}', 'train: images/train', 'val: images/val']
    if any(row[0] == 'test' for row in selected):
        config.append('test: images/test')
    config += ['kpt_shape: [21, 3]', 'flip_idx: [' + ', '.join(map(str, HAND_FLIP_IDX)) + ']', 'names:', '  0: hand']
    (output / 'data.yaml').write_text('\n'.join(config) + '\n')
    (output / 'review_provenance.json').write_text(json.dumps([row[3] for row in selected], indent=2))
    return {'approved_images': len(selected), 'participants': people, 'sessions': sessions, 'dataset': str(output / 'data.yaml')}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, help='Extracted gameplay training ZIP folder')
    parser.add_argument('--review', required=True, help='Completed reviewed.json approval list')
    parser.add_argument('--output', required=True, help='New or empty dataset directory')
    args = parser.parse_args()
    try:
        print(json.dumps(prepare(args.source, args.review, args.output), indent=2))
    except (ValueError, KeyError, OSError) as error:
        raise SystemExit(str(error)) from error
