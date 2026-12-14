# Gameplay training collection

Opening the project shows both panels and asks for camera access. Each new race,
race-again action and restart requires a new two-hand calibration. Calibration
uses fresh detections and a five-second preparation countdown; cached positions
cannot approve it. The race remains stopped until calibration succeeds.

Tracking loss pauses driving and triggers recalibration, followed by a five-second
resume countdown. A new loss cancels the countdown. Race progress and the session
ID persist; collection stays suspended while paused or recalibrating.

**Collect camera images and hand predictions while racing** is enabled by default.
It saves up to two JPEG images per second in this browser, during actual racing.
Menus, calibration, cinematics, countdown, pause, replay and results are excluded.
The header shows the number of images committed to local storage. A page reload
retains saved sessions at the same origin. Different ports/browsers have separate
storage. Browser cleanup, private browsing or storage eviction can remove data:
export the ZIP after each collection session.

The images are from the same source frames used for inference, before preview
mirroring. Each sample includes raw detector predictions, crop-refined predictions,
tracked/enhanced estimates, requested control command, timings and race telemetry.
Samples include calibration revisions and drift/turbo/ability requests. The game's
cooldown rules may refuse an ability request, so a request is not an independent
measurement of successful activation.
Model identity, configuration, calibration, frame dimensions and anonymous
participant ID are saved per race. Different races have different session IDs.
Set a different participant ID before a different person plays, and reuse that
person's ID in later sessions. The generated ID is only a local pseudonym.

For a full original backup, open **Camera setup → Review gameplay photos → Collection & original backup → Back up original photos**. This backup contains:

- `<session>/images/`: JPEG images.
- `<session>/labels_pseudo/`: provisional YOLO 21-point hand pose labels.
- `<session>/predictions/`: raw/enhanced points, controls and source timestamps.
- `sessions.json`, `manifest.json` and `review_template.json`: provenance and review list.

These labels are automatically generated predictions, not independent ground
truth. They are made from raw detections, never held/smoothed coordinates. A label
has one row per predicted hand: class 0, normalized box and 21 x/y/visibility
triples. Proposed points use a provisional value of 1; missing/low-confidence
points use 0. This is not a measured visibility judgment. During review, assign
0 for unlabeled points, 1 for annotated occluded points and 2 for visible points.
Predictions can still miss hands,
place points incorrectly or hallucinate occluded fingertips. An empty prediction
does not establish that an image is a negative example. Review and correct the
hands, boxes, points and visibility for every approved frame.

## Review photos from Camera setup

1. Open **Camera setup → Review gameplay photos**, choose a race session and select a thumbnail. **Needs review** is the default filter.
2. Check the actual hand count. Drag incorrect points, use **Hand box** to redraw the boundary, and mark each point visible, annotated hidden, or not labelled. Proposed coordinates start amber/provisional. **This hand’s labelled points are all visible** is an explicit reviewer declaration, not automatic visibility detection.
3. Tick the confirmation after checking the photo. **Approve & next** saves approved training labels; **Reject photo** excludes an unusable image. **Save edits for later** stores a draft and keeps it out of training. Closing an edited photo also saves a draft.
4. Open **Prepare a training dataset**. Assign that participant to Training, Validation or Reserved test data. All their race sessions stay in the same split. Use genuinely different participants; changing an ID does not create an independent participant.
5. After approved training and validation photos are available, select **Download training dataset**. The export includes only approved images/labels, `data.yaml`, a review manifest with source identity and SHA-256 image hashes, and review records. Byte-identical images are rejected across splits. Drafts, rejected photos and SOP evaluation images are excluded. **Back up reviewed labels** also works before the splits are ready.
6. Extract the ready dataset to its own directory before running an audit or training. `data.yaml` uses relative image paths so the folder can move. Exporting does not train a model automatically.

The dashboard cannot verify that an approval is correct, that a typed participant ID identifies a different person, or that near-duplicate images are absent. Use independent review and a study protocol for formal evaluation.

## Alternative external annotation workflow

Review workflow:

1. Extract the data ZIP. Correct the labels in an annotation tool while retaining
   the anatomical order: wrist, thumb, index, middle, ring and little finger,
   four joints each after the wrist.
2. Copy `review_template.json` to `reviewed.json`. For checked images only, set
   `approved` to `true` and choose `split`: `train`, `val` or `test`.
3. Keep every participant and race session entirely in one split. Do not shuffle
   neighboring gameplay frames across splits. For a verified no-hand image,
   remove false predictions and set `negative:true` with an empty label file.
4. From the project folder, prepare a separate training dataset:

```powershell
py research/prepare_gameplay_dataset.py --source C:\data\gameplay --review C:\data\gameplay\reviewed.json --output C:\data\reviewed_hands
```

The script refuses unapproved data, empty non-negative labels, invalid 21-point
format, duplicate images across splits and participant/session leakage. Independent
reviewed training and validation participant groups are required. It copies only
approved data into normal `images/` and `labels/` folders and creates `data.yaml`.
It cannot verify that a person's review or annotations are correct.

```powershell
.\.venv\Scripts\python.exe research/audit_dataset.py C:\data\reviewed_hands\data.yaml
.\.venv\Scripts\python.exe research/train_hand_pose.py --data C:\data\reviewed_hands\data.yaml --epochs 5 --batch 4 --device cpu --name gameplay_sanity_check
```

This is data collection and standard fine-tuning preparation, not automatic online
learning or a new loss function. Keep separate, independently annotated evaluation
data. Gameplay collection uses predictions from the connected trained YOLOv26
hand-pose checkpoint; the plain pose model is available only in comparison mode.

Collection limits: 1,200 images or 60 MB per race, 150 MB total, and at most three
pending storage writes. A storage error stops capture and displays a message;
gameplay continues. Export/delete stored data to free space. The final in-flight
image may be lost if the page or browser is abruptly closed. The saved counter
reports committed images. Camera images stay in this browser until exported;
the YOLO route sends inference images only to the configured local Python service.

Format reference: https://docs.ultralytics.com/datasets/pose/
