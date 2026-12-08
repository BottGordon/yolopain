# SOP evidence workflow

The hand-capability target is a connected 21-keypoint YOLOv26-Pose hand checkpoint. The generic COCO-pretrained control (`yolo26n.pt`) returns person boxes and has no hand-keypoint head; it is pretrained, not an untrained/random-weight model and not a pose checkpoint. Reports compare its person-box output with the hand model's landmark output on the same saved photos, but control hand PCK is not applicable. MediaPipe is an optional temporary preview provider, and an optional hybrid route uses YOLO hand boxes with MediaPipe landmarks; reports identify those routes separately. This evidence screen also compares prototype downstream-processing variants. The stride-4 P2 architecture exists as a research configuration, but has not been trained or evaluated. The weighted coordinate loss and occlusion-training package are also not implemented. No trained P2 checkpoint or participant results are supplied.

## Use the screen

1. Open Hoverline and choose the **SOP Tests** tab. Choose **Steady hands**, **Small fingers** or **Overlapping fingers**. The camera moves into this screen; a second webcam is not opened.
2. Select **Start guided check**. Get ready during the five-second countdown, then follow the instruction during the ten-second recording. **Cancel countdown** cancels preparation; **Finish early** stops an active check and preserves its actual recorded duration.
3. When the check saves, **Results** opens on the same page at **1 · Mark photos**. No popup or separate window is needed.
4. Mark landmarks from the source photos while predictions are hidden. The small example hand highlights the requested landmark. The quick sequence is wrist, index knuckle, middle knuckle, index tip and middle tip on Hand A, then Hand B. Declare the number of hands actually present. Mark hidden points as not visible rather than guessing. Other landmarks are optional.
5. Confirm independent marking and keep these evaluation images out of training. **Save photo & continue** saves and advances to the next unreviewed photo. Editing a reviewed photo invalidates its accuracy contribution until it is saved again.
6. Open **2 · Compare results**. First run **Run generic pretrained YOLOv26 control on these photos**. This performs control inference on the exact saved JPEGs already used by the hand model; it does not start another live capture. The control returns person boxes only, so its hand PCK is **not applicable**. Then inspect the raw hand-model and processing-variant overlays. Play through the saved photos at their original sample intervals; it is not a continuous video. Predictions remain hidden for photos that have not been reviewed.
7. Download **PDF report** for a readable report or **Defense pack** for that PDF, results CSV, report JSON, and the recording with source photos and reference marks. The report states the paired-photo count, person-box output, hand-model output, and hand-model reference-hand recall separately. It does not claim a PCK delta against a model that cannot output hand landmarks. Exact measurements and individual JSON/CSV downloads are inside **All measurements & export files**. **Methods, model & limits** contains the detailed definitions and model identity.
8. Choose **Saved tests** to search by participant/test name, filter by SOP, open a recording or repeat its scenario. This screen also imports check JSON from another computer. Saved checks and marks survive reloads at the same browser address. Export before clearing site data.

The original source photo is unmirrored so normalized reference coordinates align directly with detector outputs. The game's live control guide still uses the mirrored preview. Automatic gameplay training capture is suspended while an evidence check is active; verify that recordings used for evaluation are also excluded from any other training sources.

## Pretrained YOLOv26 person-box baseline

The paired control workflow runs the generic COCO-pretrained detector (`yolo26n.pt`) on each saved JPEG from the connected 21-keypoint hand-model check. It reports whole-person box count and control inference timing separately. The control has no hand/fingertip keypoint head, so hand-keypoint PCK is **not applicable**, not a zero-vs-positive accuracy comparison. Do not call this an untrained model; it has COCO pretrained weights.

The hand model's output is scored against manually marked visible points using PCK, and its matched reference-hand recall is reported separately. Both use the same saved photos as the control, so capture conditions are paired. The raw hand-model output versus smoothing/crop/holding variants remains a within-hand-model processing comparison; those processing results are not the hand-capability comparison and do not establish the proposed training changes.

## Optional YOLO-box-assisted MediaPipe route

In **Training**, connect a compatible 21-landmark hand-pose checkpoint and choose **Use hand boxes + MediaPipe**. YOLOv26's predicted hand boxes propose crops; MediaPipe supplies both the full-frame baseline landmarks and the crop-refined landmarks. YOLO inference runs only for sampled source photos during the **Small visible fingertips (SOP 2)** check; live controls and other evidence scenarios use MediaPipe without YOLO requests. Hybrid evidence therefore contains sampled paired frames, not every camera frame. The camera header, saved metadata and reports identify this as a hybrid route.

This route does not use YOLO fingertip landmarks, does not repair temporal tracking, and does not implement the P2 feature path. A hand box must first be detected, so missed boxes remain missed. Reports separate YOLO box proposals, attempted crops, crop-inclusive inference time, YOLO box inference time, and full-frame MediaPipe time. A box proposal is not proof of correct localization; a crop attempt is not proof of successful landmarks. Inspect actual throughput and pipeline timing on the test device. Use the plain MediaPipe route as a separate baseline if comparing the effect of YOLO box proposals.

## Matched conditions

Each recorded frame contains full-frame predictions, crop-refined predictions, timestamps and detector timings. Five prototype processing conditions replay identical recorded frames:

| Condition                    | Smoothing | Crop output | Holding |
| ---------------------------- | --------- | ----------- | ------- |
| Raw selected-provider output | Off       | Off         | Off     |
| Prototype smoothing only     | On        | Off         | Off     |
| Prototype crop only          | Off       | On          | Off     |
| Prototype holding only       | Off       | Off         | On      |
| Combined                     | On        | On          | On      |

Constants are 70 ms palm and 40 ms finger filter time constants, confidence 0.5 and holding no longer than 300 ms from the last observation. Extra crop computation is requested during the check regardless of the live-control crop switch. It is applied to live control output only if that switch is on. Cyan crop boxes and attempted-pass counts indicate activity, not successful localization. An extra crop requires an initial hand proposal.

The record is limited to 600 coordinate frames and 12 matched source photos, sampled no faster than once per 800 ms. Hybrid SOP 2 stores only those sampled YOLO-assisted frames; its count may be lower when CPU inference is slow. It is a small descriptive check. Photo encoding and the extra crop increase capture workload. This is not a normal-load graphics benchmark or end-to-end motion response test.

## Relation to the paper SOPs

| Paper problem                   | Proposed YOLOv26 change                                                                          | What this screen can currently report                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| SOP 1: palm/finger localization | Differentiable coordinate loss with separate palm and fingertip weights                          | Prototype smoothing comparison only; not trained weighted loss performance.                                                    |
| SOP 2: small visible fingertips | Stride-4 P2 feature path                                                                         | MediaPipe crop proxy or optional YOLO-box-assisted MediaPipe comparison; neither is P2 performance or YOLO fingertip accuracy. |
| SOP 3: occlusion/self-occlusion | Synthetic occlusion training, reliable occluded-point supervision and 2D bone-vector supervision | Prototype short holding comparison only; hidden points are not inferred.                                                       |

## Measurements

| Research concern      | Comparison            | Measurements and limits                                                                                                                                                                                                                                         |
| --------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Palm/finger precision | Raw vs smoothing only | Separate palm and finger PCK, detected pixel error, visible-point denominator and misses. Static frame-step proxy requires an explicit stationary-task declaration. Movement delay needs a separate synchronized test.                                          |
| Small finger regions  | Raw vs crop only      | Fingertip PCK for independently marked small hands, with added crop timing. Small-hand operational definition: maximum marked palm-anchor span ≤12.5% of frame width. Agree on this definition before formal collection; it is not a camera-distance guarantee. |
| Overlap continuity    | Raw vs holding only   | Detected and held availability separately, longest sampled span missing a required hand, and output PCK only on independently visible reference points. Hidden-point correctness cannot be inferred.                                                            |

PCK is the fraction of manually marked visible reference points within 5% of the maximum pairwise distance between the marked palm anchors, measured in pixels. Missing visible points count as failures. At least two distinct visible palm anchors and one visible finger landmark per declared hand are required. The five-point quick review evaluates a subset, not all 21 landmarks. Mean detected error excludes missing and held points and must be read with PCK and the denominators.

Reference hands are matched one-to-one to predicted palm centers in each reviewed photo, with a normalized distance gate of 0.35. Detector identity is not assumed correct after overlap. This matcher is not a human-verified identity-switch evaluation. The report also counts unmatched predicted hands on reviewed photos, including no-hand images.

Availability divides output point counts by 42 points per frame for the declared two-hand task. It is not reference recall or accuracy. Holding increases availability by repeating previous coordinates; its PCK contribution is always separated from detected-only PCK. The longest missing-hand span is integrated between captured timestamps; the final unobserved interval is not extrapolated. FPS refers to processed camera samples, not game rendering. Full-frame and crop-inclusive p95 timings come from sequential inference on the same image. No mAP is computed by this screen.

## Interpret the evidence

The report shows measured values, including worse or inconclusive results. It does not use arbitrary success thresholds to label an SOP resolved. Register success criteria before the final comparison, repeat across participants and sessions, use held-out manually checked data and report tradeoffs. Adjacent frames are not independent participants. Sparse photo review does not establish hidden-finger motion, command correctness, identity-switch rate or generalization.

MediaPipe recordings remain separately labeled temporary previews. A trained YOLOv26 hand-model result needs the actual compatible hand checkpoint, its hash, verified model provenance and reference-reviewed photos. The paired capability comparison shows the added output type and separately scores the hand model; it does not quantify a PCK improvement over the box-only control. This software also compares prototype coordinate-processing features. The P2 configuration still requires training and controlled evaluation; the weighted loss and occlusion-training proposal require implementation, training and controlled evaluation. Claims of eliminating all localization, scale or occlusion errors are not supported by this prototype.

## Storage and exports

The evidence database is separate from gameplay training storage. New captures are limited to 20 saved checks; export and delete old checks through Results → Compare results → Methods, model & limits when needed. Evidence JSON includes source photographs and manual marks. The report includes backend identity, available model SHA-256, recording context, metric definitions and limitations. CSV includes the five condition rows and reference denominators. Model identity is recorded, not independently certified.

No captured user images, real participant data or example performance scores are bundled in the project. Engineering tests use synthetic camera frames and known coordinate fixtures and must not be cited as model accuracy or participant findings.
