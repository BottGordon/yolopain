# SOP 1–3 implementation code and training flow

This file copies representative code from the current project so the implemented changes are easy to review. The original files remain the source of truth. These SOP examples show inference and evaluation behavior; they do not mean the SOP interventions were all added to the model's training loss.

## Shared hand-pose model

The game backend loads a hand-pose checkpoint and requires 21 hand landmarks. The generic COCO comparison model has 17 body landmarks and is a separate, comparison-only model.

Source: [`backend/model_adapter.py`](../backend/model_adapter.py)

```python
class YoloHandAdapter:
    def __init__(self,weights,device='cpu'):
        from ultralytics import YOLO,__version__
        path=Path(weights).expanduser().resolve()
        self.weights_path=path
        if not path.is_file():raise FileNotFoundError('Set HOVERLINE_WEIGHTS to your existing hand-trained checkpoint.')
        self.model=YOLO(str(path));shape=self.model.model.yaml.get('kpt_shape',[])
        if self.model.task!='pose' or not shape or shape[0]!=21:
            raise ValueError('A hand-trained 21-point pose model is required. Stock COCO pose has 17 BODY landmarks.')
        self.device=device
```

The inference path reads the model's predicted keypoints and returns them in frame-relative coordinates:

```python
    def predict(self,image):
        r=self.model.predict(image,imgsz=640,conf=.25,max_det=2,device=self.device,verbose=False)[0]
        if r.keypoints is None or r.boxes is None:return []
        if r.keypoints.conf is None:raise ValueError('Landmark confidences are required.')
        height,width=image.shape[:2]
        return [{'source':'ultralytics','confidence':float(score),'box':[float(v) for v in box],
                 'points':[{'x':float(p[0]/width),'y':float(p[1]/height),'confidence':float(c)} for p,c in zip(points,kconf)]}
                for points,kconf,box,score in zip(r.keypoints.xy.cpu().numpy(),r.keypoints.conf.cpu().numpy(),r.boxes.xywhn.cpu().numpy(),r.boxes.conf.cpu().numpy())]
```

## SOP 1 — Palm and finger localization

The processing comparison smooths detected coordinates over time. Evaluation separately scores detected landmarks against manually reviewed visible points; it does not turn smoothing into a trained loss function.

Source: [`src/vision/core.js`](../src/vision/core.js)

```javascript
export const VISION_DEFAULTS = {
  smoothing: true,
  continuity: true,
  holdMs: 300,
  palmTauMs: 70,
  fingerTauMs: 40,
  confidence: 0.5,
  associationGate: 0.35,
  maxHands: 2,
  trackRetentionMs: 1500,
};

function updateState(prev, p, t, tau, smooth) {
  const a = !prev || !smooth ? 1 : 1 - Math.exp(-(t - prev.updatedAt) / tau);
  return {
    x: prev ? prev.x + a * (p.x - prev.x) : p.x,
    y: prev ? prev.y + a * (p.y - prev.y) : p.y,
    seenAt: t,
    updatedAt: t,
  };
}
```

The SOP 1 report also records a static point-motion proxy only when the reviewer confirms that the hands stayed still:

Source: [`src/vision/evidence-core.js`](../src/vision/evidence-core.js)

```javascript
staticMeanStepPx:
  run.metadata.scenario === 'stationary' && run.review?.stationaryConfirmed
    ? mean(steps)
    : null,
staticStepSamples:
  run.metadata.scenario === 'stationary' && run.review?.stationaryConfirmed
    ? steps.length
    : 0,
```

## SOP 2 — Small visible fingertips

For an already detected small hand, the backend can enlarge a hand-box crop, run the same pose checkpoint on the crop, map candidate points back to the full frame, and keep higher-confidence finger points when the candidate remains near the original palm. This crop comparison is separate from the model's P2 architecture and cannot recover a hand missed by the full-frame detection.

Source: [`backend/model_adapter.py`](../backend/model_adapter.py)

```python
def crop_box(box,width,height,padding=.3):
    cx,cy,bw,bh=box
    side=max(1,min(round(max(bw*width,bh*height)*(1+2*padding)),width,height))
    return round(max(0,min(width-side,cx*width-side/2))),round(max(0,min(height-side,cy*height-side/2))),side,side

def remap_point(p,crop,size):
    x,y,w,h=crop;fw,fh=size
    return {**p,'x':(x+p['x']*w)/fw,'y':(y+p['y']*h)/fh}

def merge_fingers(base,candidate):
    return {**base,'source':'ultralytics-roi','points':[
        new.copy() if i not in PALM and new.get('confidence',0)>old.get('confidence',0) else old.copy()
        for i,(old,new) in enumerate(zip(base['points'],candidate['points']))]}
```

The inference path attempts the extra crop when enabled and the detected box occupies at most 8% of the frame:

```python
if roi and hand['box'][2]*hand['box'][3]<=.08:
    crop=crop_box(hand['box'],width,height);x,y,w,h=crop
    candidates=self.predict(cv2.resize(image[y:y+h,x:x+w],(640,640)))
    for candidate in candidates:candidate['points']=[remap_point(p,crop,(width,height)) for p in candidate['points']]
    target=center(hand);candidates.sort(key=lambda h:hypot(center(h)[0]-target[0],center(h)[1]-target[1]))
    if candidates and hypot(center(candidates[0])[0]-target[0],center(candidates[0])[1]-target[1])<.12:refined=merge_fingers(hand,candidates[0])
```

For evaluation, the code defines a small reference hand using its manually marked palm-anchor span divided by frame width. The limit is 12.5%:

```javascript
const small = scale / size.width <= run.metadata.protocol.smallPalmWidthRatio;
```

## SOP 3 — Occlusion and self-occlusion

The current processing feature can temporarily hold the last detected point for at most 300 ms. A held coordinate is explicitly marked as `held`; it is not a new detection and does not infer where a hidden moving finger went.

Source: [`src/vision/core.js`](../src/vision/core.js)

```javascript
function sample(s, t, detected, o) {
  if (!s || (!detected && (!o.continuity || t - s.seenAt > o.holdMs))) return null;
  return { x: s.x, y: s.y, state: detected ? 'detected' : 'held', ageMs: t - s.seenAt };
}
```

The evidence report keeps detected and held availability separate, and scores held output separately from new detections. The project's proposed occlusion-training changes are not implemented by this code.

## Training flow and process

1. **Collect images.** Gameplay capture stores photos and model proposals locally in the browser. The five demo archives in `datasets/demo-photo-archives/` are raw JPGs; they have no hand-pose labels and are not automatically loaded into the browser collection.
2. **Review and label.** In **Camera setup → Review gameplay photos**, a person corrects the hand count, box, 21 landmark locations, and visibility. Model predictions are starting proposals only. Approve reviewed examples or reject unusable images; do not treat predicted labels as ground truth.
3. **Split by participant.** Assign each participant's sessions to training, validation, or reserved test. Keep one participant entirely within one split. The preparation script also checks exact-image hashes to prevent duplicates crossing splits.
4. **Prepare YOLO pose data.** `research/prepare_gameplay_dataset.py` validates reviewed labels and writes `images/{train,val,test}`, `labels/{train,val,test}`, `data.yaml`, and review provenance. Its YAML declares `kpt_shape: [21, 3]` and the hand landmark flip mapping.
5. **Build and warm-start P2.** `yolov26/scripts/train_hand_pose_p2.py` checks that the starting checkpoint is a 21-point pose model, builds the P2-P5 architecture from `yolov26/configs/yolo26n-hand-pose-p2.yaml`, and copies compatible weights from the existing hand checkpoint. The added P2-specific branch needs to learn from the training examples.
6. **Train.** Supply the reviewed `data.yaml` and the desired epoch count. The script defaults to 100 epochs, image size 640, batch 4, and automatic device selection (CUDA device 0 when PyTorch detects CUDA; otherwise CPU). It uses Ultralytics training with early stopping patience 25 and writes run outputs under `yolov26/runs/`.
7. **Review and select a checkpoint.** Check `results.csv` and the validation outputs; select the resulting `best.pt` through **Camera setup → Manage model and logs** or the backend model selection file. A validation score is not an independent test result.
8. **Evaluate separately.** For thesis results, use a held-out, manually reviewed test set that was not used for training or model selection. The Results tab's range-generated demo values are not model measurements and must not be reported as achieved performance.

The training entry point's core warm-start and training call are copied here for reference:

Source: [`yolov26/scripts/train_hand_pose_p2.py`](../yolov26/scripts/train_hand_pose_p2.py)

```python
source = YOLO(str(weights))
source_shape = source.model.yaml.get("kpt_shape")
if source.task != "pose" or source_shape != [21, 3]:
    raise ValueError(f"Expected a 21-point pose checkpoint; found task={source.task}, kpt_shape={source_shape}.")

target = YOLO(str(CONFIG), task="pose")
with torch.no_grad():
    copied = warm_start_pose_model(source, target)
print(f"P2-Pose architecture ready; transferred {copied} compatible tensors from {weights.name}.")
```

```python
YOLO(str(initial_weights), task="pose").train(
    data=str(data),
    epochs=args.epochs,
    imgsz=args.imgsz,
    batch=args.batch,
    device=device,
    workers=0,
    project=str(ROOT / "runs"),
    name="yolov26_hand_pose_p2",
    pretrained=True,
    resume=False,
    patience=25,
)
```

**Training record to confirm:** the branch's `backend/local_models/selection.json` labels its bundled checkpoint as a 20-epoch P2 run, while the training script defaults to 100 epochs and older research notes mention a 10-epoch run. Confirm the actual run length and dataset against the original `results.csv` and run directory before using those details in a thesis.
