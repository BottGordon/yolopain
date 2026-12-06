"""Fine-tune a hand-pose model, optionally using the custom P2 architecture."""
import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--data', required=True)
    parser.add_argument('--model', default='yolo26n-pose.pt')
    parser.add_argument('--epochs', type=int, default=300)
    parser.add_argument('--batch', type=int, default=4)
    parser.add_argument('--device', default='cpu')
    parser.add_argument('--name', default='hand_baseline')
    initialization = parser.add_mutually_exclusive_group()
    initialization.add_argument(
        '--pretrained',
        help='Checkpoint to transfer compatible weights from into the selected model.',
    )
    initialization.add_argument('--resume', help='Resume training from a run checkpoint.')
    args = parser.parse_args()

    from audit_dataset import audit

    report = audit(args.data)
    if not report['readyForPoseTraining']:
        raise SystemExit(json.dumps(report, indent=2))

    from ultralytics import YOLO

    if args.resume:
        if not Path(args.resume).is_file():
            raise SystemExit('Resume checkpoint does not exist.')
        YOLO(args.resume).train(resume=True, device=args.device)
        return

    model = YOLO(args.model)
    if args.pretrained:
        model.load(args.pretrained)
    model.train(
        data=str(Path(args.data).resolve()),
        epochs=args.epochs,
        batch=args.batch,
        imgsz=640,
        device=args.device,
        optimizer='AdamW',
        lr0=0.001,
        cos_lr=True,
        patience=30,
        seed=42,
        deterministic=True,
        project='runs/hoverline',
        name=args.name,
        exist_ok=False,
        fliplr=0.5,
        flipud=0,
        cache=False,
    )


if __name__ == '__main__':
    main()
