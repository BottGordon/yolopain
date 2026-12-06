# SOP evidence workflow

The target system is the Trained YOLOv26 Model. MediaPipe temporarily provides landmarks for the playable frontend preview; those outputs and measurements are not YOLOv26 results. This evidence screen records prototype downstream-processing comparisons only. The stride-4 P2 architecture exists as a research configuration, but has not been trained or evaluated. The weighted coordinate loss and occlusion-training package are also not implemented. No trained P2 checkpoint or participant results are supplied.

## Use the screen

1. Open Hoverline and choose the **SOP Tests** tab. Choose **Steady hands**, **Small fingers** or **Overlapping fingers**. The camera moves into this screen; a second webcam is not opened.
2. Select **Start guided check**. Get ready during the five-second countdown, then follow the instruction during the ten-second recording. **Cancel countdown** cancels preparation; **Finish early** stops an active check and preserves its actual recorded duration.
3. When the check saves, **Results** opens on the same page at **1 · Mark photos**. No popup or separate window is needed.
4. Mark landmarks from the source photos while predictions are hidden. The small example hand highlights the requested landmark. The quick sequence is wrist, index knuckle, middle knuckle, index tip and middle tip on Hand A, then Hand B. Declare the number of hands actually present. Mark hidden points as not visible rather than guessing. Other landmarks are optional.
5. Confirm independent marking and keep these evaluation images out of training. **Save photo & continue** saves and advances to the next unreviewed photo. Editing a reviewed photo invalidates its accuracy contribution until it is saved again.
6. Open **2 · Compare results** to see baseline and enhanced overlays on the same source photograph. Play steps through the saved matched photos at their original sample intervals; it is not a continuous video. Slow the playback, move the timeline, zoom and select one feature at a time. Predictions remain hidden for photos that have not been reviewed. The selected SOP’s card appears first; **Show all SOP comparisons** reveals the other comparisons when needed.
7. Download **PDF report** for a readable report or **Defense pack** for that PDF, results CSV, report JSON, and the recording with source photos and reference marks. Exact measurements and individual JSON/CSV downloads are inside **All measurements & export files**. **Methods, model & limits** contains the detailed definitions and model identity.
8. Choose **Saved tests** to search by participant/test name, filter by SOP, open a recording or repeat its scenario. This screen also imports check JSON from another computer. Saved checks and marks survive reloads at the same browser address. Export before clearing site data.

The original source photo is unmirrored so normalized reference coordinates align directly with detector outputs. The game's live control guide still uses the mirrored preview. Automatic gameplay training capture is suspended while an evidence check is active; verify that recordings used for evaluation are also excluded from any other training sources.

## Matched conditions

Each recorded frame contains full-frame predictions, crop-refined predictions, timestamps and detector timings. Five prototype processing conditions replay identical recorded frames:

| Condition    | Smoothing | Crop output | Holding |
| ------------ | --------- | ----------- | ------- |
| Raw baseline | Off       | Off         | Off     |
| Prototype smoothing only | On | Off | Off |
| Prototype crop only | Off | On | Off |
| Prototype holding only | Off | Off | On |
| Combined     | On        | On          | On      |

Constants are 70 ms palm and 40 ms finger filter time constants, confidence 0.5 and holding no longer than 300 ms from the last observation. Extra crop computation is requested during the check regardless of the live-control crop switch. It is applied to live control output only if that switch is on. Cyan crop boxes and attempted-pass counts indicate activity, not successful localization. An extra crop requires an initial hand proposal.

The record is limited to 600 coordinate frames and 12 matched source photos, sampled no faster than once per 800 ms. It is a small descriptive check. Photo encoding and the extra crop increase capture workload. This is not a normal-load graphics benchmark or end-to-end motion response test.

## Relation to the paper SOPs

| Paper problem | Proposed YOLOv26 change | What this screen can currently report |
|---|---|---|
| SOP 1: palm/finger localization | Differentiable coordinate loss with separate palm and fingertip weights | Prototype smoothing comparison only; not trained weighted loss performance. |
| SOP 2: small visible fingertips | Stride-4 P2 feature path | P2 architecture is configured but untrained; prototype crop comparison is not P2 performance. |
| SOP 3: occlusion/self-occlusion | Synthetic occlusion training, reliable occluded-point supervision and 2D bone-vector supervision | Prototype short holding comparison only; hidden points are not inferred. |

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

MediaPipe recordings remain separately labeled temporary previews. A Trained YOLOv26 Model result needs the actual compatible hand checkpoint, its hash, verified model provenance and matched tests with that checkpoint. This software compares prototype coordinate-processing features. The P2 configuration still requires training and controlled evaluation; the weighted loss and occlusion-training proposal require implementation, training and controlled evaluation. Claims of eliminating all localization, scale or occlusion errors are not supported by this prototype.

## Storage and exports

The evidence database is separate from gameplay training storage. New captures are limited to 20 saved checks; export and delete old checks through Results → Compare results → Methods, model & limits when needed. Evidence JSON includes source photographs and manual marks. The report includes backend identity, available model SHA-256, recording context, metric definitions and limitations. CSV includes the five condition rows and reference denominators. Model identity is recorded, not independently certified.

No captured user images, real participant data or example performance scores are bundled in the project. Engineering tests use synthetic camera frames and known coordinate fixtures and must not be cited as model accuracy or participant findings.
