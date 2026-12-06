# Hoverline Gesture Control Research

Methods Results and Defense Preparation

The target system is the Trained YOLOv26 Model for dual-component palm/finger mapping in the completed Hoverline racing game. MediaPipe is used temporarily to supply landmarks for frontend and gameplay demonstration; it is not the trained YOLOv26 model, and its measurements are not YOLOv26 results. The current prototype’s smoothing, crop refinement and bounded coordinate holding are downstream demo controls. The paper proposes (1) differentiable palm/finger-weighted coordinate loss, (2) a stride-4 P2 feature path for small visible fingertips, and (3) synthetic occlusion training with reliable occluded-point supervision and 2D bone-vector supervision. The P2 architecture is configured but remains untrained and unevaluated; the other two interventions are not implemented.

## Chapter Three Methodology

### 3 1 Research design

The intended study evaluates the three proposed YOLOv26-Pose interventions against the configured baseline on the same held-out hand images and sequences. The intervention factors are palm/finger-weighted coordinate loss for SOP 1, an added stride-4 P2 path for SOP 2, and the occlusion-training package for SOP 3. The P2 architecture is configured, but no trained P2 checkpoint is available for this comparison. The current frontend can demonstrate the game using a temporary MediaPipe provider, but it cannot run this model-level comparison. Its smoothing, extra crop and short hold controls are labeled prototype processing comparisons only.

When trained checkpoints become available, use a baseline and controlled ablations for each implemented intervention. Keep data splits, input images, training budgets and evaluation conditions comparable; report the exact configuration and checkpoint for every run. A MediaPipe preview is useful for demonstrating the frontend/game flow only and must remain separate from YOLOv26 findings. Do not report a model-level improvement until the proposed code has actually been implemented, trained and compared on held-out data.

| Condition | Smoothing | Crop | Continuity |
|---|---|---|---|
| B | Off | Off | Off |
| E1 | On | Off | Off |
| E2 | Off | On | Off |
| E3 | Off | Off | On |
| E12 | On | On | Off |
| E13 | On | Off | On |
| E23 | Off | On | On |
| E123 | On | On | On |

### 3 2 Alignment with the statement of the problem

The first problem concerns palm and finger coordinate precision. The second concerns small finger regions. The third concerns instability during overlap or missing detections. Each intervention targets a specific problem and requires its own evidence. Lower jitter does not by itself establish better localization, and higher output availability does not prove correct occlusion recovery.

| SOP | Proposed paper intervention | Current prototype status and needed evaluation |
|---|---|---|
| 1 Palm/finger localization | Differentiable coordinate loss with separate palm and fingertip weights | Not implemented in the model. Implement, train, and compare separate held-out palm/fingertip error and misses. |
| 2 Small visible fingertips | Add a stride-4 P2 feature path for fine spatial detail | Implemented as a four-level P2-P5 YOLO26-Pose configuration in `research/yolo26n-pose-p2.yaml`. It still requires training and held-out evaluation of small visible fingertip localization, missed detections, and compute cost. |
| 3 Occlusion/self-occlusion | Synthetic occlusion training, reliable occluded-point supervision, and 2D bone-vector supervision | Not implemented in the model. Evaluate occluded and visible points separately, including misses and reacquisition. |

The frontend’s smoothing, crop refinement, and short coordinate holding are prototype controls. They are not the interventions in this table.

### 3 3 System architecture

A browser captures RGB frames from a standard webcam and permits one outstanding inference at a time. The demonstration route processes frames in a MediaPipe worker. The YOLO route sends JPEG frames to a Python service on the same computer. The service returns full-frame coordinates and optional crop-refined coordinates. A detector-independent tracker then computes palm and finger outputs, and calibrated control logic maps those outputs to steering, throttle, braking and turbo.

A same-origin communication channel sends commands to the game. A game-side watchdog pauses active driving after 300 ms without fresh two-hand input; stale command traffic also has a 350 ms braking fallback. Inference taking more than 350 ms is marked unusable. Camera sampling uses a timer independent of render callbacks. Checks execute on the next game update, so wall-clock response includes event-loop delay. A 400 ms initial handoff grace permits the first armed packet after start calibration. These engineering defaults require testing on the actual defense computer; they do not establish a real-time performance guarantee.

### 3 4 Detector and coordinate representation

The implemented interface requires 21 anatomically ordered hand landmarks with normalized x and y coordinates and any available landmark confidence. The palm center is the arithmetic mean of at least three accepted anchors among the wrist and the index, middle, ring and little-finger metacarpophalangeal joints. Fingertip indices are 4, 8, 12, 16 and 20. This is a geometric separation of existing landmarks, not a newly trained dual detection head.

Standard YOLO26 pose weights predict 17 COCO body landmarks. A 21-point hand-trained checkpoint is required for this interface. The backend rejects incompatible task or landmark counts. A filename or landmark count alone does not prove YOLO26 provenance; preserve the original model configuration and training command (Ultralytics, n.d.-a).

MediaPipe returns hand landmarks and handedness classifications. A handedness classification score is not a confidence score for each fingertip. The implementation records unavailable landmark confidence as null. A detector-provided landmark is a model estimate and must not be treated as human-verified visibility (Google, n.d.).

### 3 5 Dataset preparation and training recovery

Preserve the original notebook, full error traceback, package versions, dataset YAML, label samples, training command, metrics CSV and any best.pt or last.pt. A run that crashes, an interrupted run and a completed model with poor validation predictions require different remedies. The failure cause cannot be established from the manuscript alone.

For the implemented pose representation, each YOLO label row contains a class ID, four normalized box values and 21 x, y, visibility triplets, giving 68 values. Visibility must be 0, 1 or 2. The supplied read-only audit checks paths, class IDs, annotation shape, coordinate ranges and exact image leakage between splits. Detection-only palm and finger boxes do not directly provide complete anatomical hand landmarks.

Split participants and recording sessions before extracting adjacent video frames or applying augmentation. Keep test identities and sessions outside training and threshold selection. Exact hashes detect duplicate bytes but cannot detect all near-duplicate frames. Report actual participants, sessions, images and labeled hands for every split. The proposed 2,000 to 3,000 images must not be reported as collected unless the files exist.

Identify the exact dataset edition and annotation source. HaGRIDv2 includes automatically generated MediaPipe landmarks. The Ultralytics hand-keypoint dataset also uses MediaPipe annotations. If automatic labels train the YOLO model, use an independently reviewed test set so the labeling teacher is not treated as independent truth (HaGRID authors, n.d.; Ultralytics, n.d.-b). Do not conflate EgoHands and HaGRID population figures or annotation types.

For new recordings, obtain consent, assign anonymous IDs, and record device, image resolution, distance and lighting condition. Keep participant identity separate from coordinate exports. Dataset size alone does not establish demographic neutrality or generalization to unseen users.

### 3 6 Training protocol

The recovery script performs standard YOLO26 pose fine-tuning. Proposed full-run defaults are nano pose initialization, 640-pixel input, AdamW with learning rate 0.001, cosine learning-rate scheduling, a maximum of 300 epochs, early-stopping patience of 30 epochs and seed 42. Initial batch size is 4 to reduce memory demand. Record the actual device, batch size and settings; these recipe values are not evidence of a completed run.

First inspect a small training batch and run a short execution check to confirm readable labels, nonzero instances and sensible outputs. A five-epoch sanity check does not demonstrate convergence. Resume a valid interrupted run from last.pt with its configuration preserved. Select the final checkpoint using validation data and evaluate the held-out test set without tuning on it.

The present recipe does not implement a finger-specific loss or change STAL. YOLO26 Progressive Loss shifts emphasis between one-to-many and one-to-one training branches; it is not simply a palm-versus-finger weighted sum. A learned loss enhancement requires a versioned implementation, defined normalization and reduction, matched training budgets and ablation before it can be described as completed (Jocher et al., 2026).

### 3 7 Prototype output smoothing (not a paper intervention)

The following sections document optional downstream controls available in the playable preview. They describe engineering behavior only; they are not the paper’s YOLOv26 training interventions and must not be reported as such.

For each associated hand, compute the raw palm center and express each landmark as an offset from it. Smooth palm motion and landmark offsets separately, then recombine them. This lets palm translation use a different response constant from finger articulation. The method reduces suitable temporal noise but cannot restore absent image detail or guarantee correction of systematic coordinate bias.

EQ α = 1 − exp(−Δt / τ)

EQ s(t) = α x(t) + (1 − α) s(t − 1)

EQ q(t) = smoothed palm(t) + smoothed relative landmark(t)

The palm time constant is 70 ms and the finger-offset time constant is 40 ms. The coefficient depends on elapsed time rather than being fixed per frame. At 30 processed frames per second, the coefficients are approximately 0.379 and 0.565. Tune constants on validation recordings and freeze them before final evaluation.

Measure the tradeoff between jitter reduction and response delay. A very slow filter can produce low stationary variance while responding poorly to turns. Include moving-hand error and step-response delay. Casiez, Roussel and Vogel (2012) provide a relevant interactive filtering reference, but their One Euro filter is distinct from this EMA implementation.

### 3 8 Small hand region refinement

The optional crop pass applies when the full-frame hand box occupies at most 8 percent of image area. A square crop surrounds the larger box dimension with 30 percent padding per side and is clamped within the image. Resize the crop to 640 by 640 pixels for an additional inference, then transform predictions back to the original frame.

EQ x(frame) = [x(crop origin) + x(normalized crop) × crop width] / frame width

The YOLO adapter selects a crop candidate within a normalized palm-center distance of 0.12. It preserves full-frame palm anchors and replaces a non-palm landmark only when the crop prediction has greater landmark confidence. The MediaPipe demonstration selects the nearest accepted crop candidate because it lacks per-landmark confidence. Analyze the two backends separately.

The additional crop magnifies the hand relative to the detector input, but interpolation cannot recover detail that was not captured. It also depends on an initial hand proposal and may fail when the full-frame detector misses the entire hand. MediaPipe already performs internal region processing, so another crop may provide no benefit. Report both detection outcomes and computational cost.

### 3 9 Tracking and bounded continuity

The tracker associates at most two hands by minimizing total palm-center distance within a normalized gate of 0.35. Detector output order is not treated as identity. Identity records may persist for 1.5 seconds for reassociation, while coordinate output still expires after 300 ms. Distance association cannot guarantee correct identity during crossing; measure ID switches.

Each palm and relative landmark has an independent last-observed timestamp. Hold a missing component only while the time since its last valid observation is at most 300 ms. A held value never refreshes this timestamp. After expiry, output becomes missing. No cache is initialized before an observation, and a fingertip can expire while its palm remains detected.

Display detected, held and missing states separately. A held estimate supports short output continuity but is neither a new detection nor proof of correct hidden-finger position. New turbo actions require detected pinch landmarks. Driving stops when either required palm is missing beyond the hold interval. Three hundred milliseconds equals 0.3 seconds and must not be described as a microsecond gap.

### 3 10 Control mapping

Calibration records the angle between two separated palm centers in a neutral pose. Steering follows angular deviation after a 3-degree dead zone and reaches full input at 25 degrees. Mirroring is applied consistently so a clockwise turn in the preview steers right. Both palms are required. Normal driving applies throttle; a thumb-index pinch on preview left brakes, and a pinch edge on preview right requests turbo. Holding thumb-middle pinch on preview left requests drift; thumb-middle pinch on preview right requests the selected pilot's ability. Drift retains the game's steering/speed conditions and abilities retain their cooldowns. Discrete right-hand actions require a full release before another action. Held landmarks cannot initiate them. When pinch candidates differ by less than 0.08 normalized distance, a new ambiguous gesture is suppressed.

Tracking loss pauses the race and locks ordinary resume actions behind fresh calibration. Recovery requires two freshly detected palms with the same IDs for at least 500 ms, then a five-second resume countdown. Any missing or stale required hand during the countdown returns to calibration. Race progress and session identity persist; pending actions and drift charge are cleared. This is a control interruption/recovery procedure, not a claim of correctly observing an occluded hand.

Normalize pinch distance by wrist-to-middle-knuckle distance. Hysteresis engages at 0.30 and releases at 0.45. These are engineering defaults, not validated physiological thresholds. Keep the game and lab visible in the same browser page to reduce background throttling. Menus and pause still use normal UI controls. Recalibrate after tracker settings change.

### 3 11 Experimental protocol

Use stationary-hand, variable-distance or hand-scale, and overlap task families. Add deliberate hand withdrawal and camera interruption. Record the distances actually tested; reliable tracking at 4 meters cannot be claimed without testing there. Also group frames by hand pixel size because distance alone does not specify available image detail.

For a limited pilot, collect three repetitions per available consenting participant and selected condition. State the actual sample size and acknowledge limited generalizability. This feasibility protocol does not replace a justified confirmatory sample. Randomize live-condition order or replay identical videos for paired comparisons. Do not choose thresholds from final test outcomes.

Each manual trial export records trial ID, backend, available model hash, frame size, timestamps, settings, raw/enhanced coordinates, detected/held counts and controls. Automatic gameplay collection additionally saves matched source JPEG images and raw model predictions locally at up to two samples per second while racing. Menus and pauses are excluded. Each race has a distinct session ID; participant IDs support grouping before dataset splitting. Exported pose labels are unreviewed predictions, not reference annotations. Review/correct them before training, and keep independently annotated evaluation data. Match reference frame IDs and hand identities to each output stream, including after occlusion.

### 3 12 Metrics and analysis

The browser SOP evidence workbench now records ten-second checks with matched full-frame and crop predictions, replays five fixed conditions and supports manual reference placement on source photographs with predictions hidden. Reviewed visible points produce separate palm, finger and small-hand fingertip PCK. Static motion requires a stationary-task declaration. Held output is separated from detections. Evaluation capture is excluded from automatic gameplay training collection. See `SOP_EVIDENCE.md` for the capture limits, small-hand operational definition, reference requirements, timing scope and export format. The workbench supplies measurements; it does not automatically conclude that an SOP is resolved or implement the proposed learned loss/STAL changes.

| Metric | Definition and interpretation |
|---|---|
| Coordinate error | Euclidean pixel error against independent visible landmark annotations; report misses separately |
| PCK | Reference-visible points within 5 percent of maximum reference palm-anchor distance; missing points are failures |
| Static jitter | RMS displacement about the mean or mean point step during a verified stationary task |
| Detected coverage | Accepted detector coordinates divided by declared expected coordinates; not accuracy or annotated recall |
| Held coverage | Held estimates divided by expected coordinates, separate from detected coverage |
| Occlusion behavior | Gap lengths, ID switches, expiry, false controls and reacquisition time |
| Timing | Full-frame and crop-inclusive inference, pipeline p50/p95, processed-frame throughput |
| Gameplay | Collisions, completion time and input failures with track, pilot and difficulty fixed |

Bounding-box mAP may be computed separately with valid box reference labels. It does not directly measure fingertip coordinate jitter or correctness of cached values. The supplied evaluator reports detected-only PCK and output PCK including held points separately; it does not calculate mAP.

Summarize per recording and participant. Adjacent video frames are not independent participants. Report paired differences and effect sizes. Where the sample supports inference, use an appropriate paired analysis or participant-level bootstrap interval while accounting for repeated conditions. A small pilot should emphasize descriptive uncertainty rather than statistical superiority.

The pipeline timer measures frame-request-to-coordinate-output time. It excludes some exposure, capture and display delay. A hand-motion-to-display claim requires synchronized external measurement. Offline video timestamps are not inference FPS, and hardware specifications do not guarantee zero latency.

### 3 13 Reproducibility and limitations

Archive the failed-run evidence, final checkpoint and hash, dataset editions, subject/session split, package versions, thresholds, reference annotations and trial exports. Software checks are separate from detector validation. Limitations include 2D self-occlusion, low pixel detail, association errors, smoothing lag, crop overhead and dependence on a suitable detector. Long or complete occlusion cannot be eliminated by caching.

## Chapter Four Results and Discussion

### 4 1 Evidence available

The current evidence establishes software behavior. It does not establish a completed baseline-versus-enhanced YOLO26 hand-model comparison. The reported training failure is a development finding whose cause still requires the original notebook and logs. Accuracy and gameplay conclusions remain pending actual model tests and independent reference annotations.

### 4 2 Software verification

The current project passes 37 JavaScript unit tests, 91 JavaScript syntax checks and a production build containing the game, research panel and SOP evidence workbench. Five browser checks cover the evidence capture/review/export workflow, garage persistence, selected-ship race launch, per-race calibration, gameplay storage and tracking-loss recovery with drift and pilot ability. The evidence check uses synthetic images and known coordinate inputs to verify that missing visible points are counted as failures, held points are separated from detections, unreviewed accuracy remains unmeasured and edited references invalidate their prior contribution. Three Python geometry/merge tests were verified in the earlier adapter check. These are engineering checks, not YOLO accuracy, participant findings or proof that the SOPs are resolved.

The live camera and game must also be rehearsed on the defense computer. An earlier test feed produced hand landmarks, but slow software graphics prevented establishing useful camera-to-game throughput under normal rendering. Therefore no real-device FPS, latency or successful participant gameplay result is claimed.

### 4 3 Synthetic coordinate findings

A deterministic software experiment supplied a stationary 21-point hand with sinusoidal coordinate noise for 600 frames at 30 Hz. After the first 30 frames, mean raw index-tip step was 9.07 pixels on a 640-pixel scale, compared with 4.38 pixels after smoothing. This confirms suppression of this injected coordinate noise. It does not establish improved YOLO localization or real-hand recognition.

Another check retained 21 held coordinates at 33, 100, 200 and 300 ms after the last observation. At 301 and 600 ms, no held coordinates remained. This confirms timeout behavior but does not show that held coordinates match hidden moving fingers.

### 4 4 Measurements still required

| Problem | Baseline and enhanced measurements | Status |
|---|---|---|
| SOP 1 | Reference landmark error, PCK, static webcam jitter and movement lag | Not measured |
| SOP 2 | Small-hand fingertip PCK, missed hands and crop cost | Not measured |
| SOP 3 | Detected/held coverage, output PCK, ID switches, false controls and reacquisition | Not measured |
| Playability | Real device pipeline p95, camera-to-display delay, collisions and completion | Not measured |

For SOP 1, a smoother steering trace supports reduced output jitter, while spatial precision requires lower independent coordinate error without unacceptable lag. For SOP 2, a larger crop preview is not evidence of better small-fingertip recognition. Evaluate small visible fingers, complete hand misses and added cost on identical frames.

For SOP 3, higher output coverage can result from repeating stale values. Interpret detected coverage separately from held coverage and evaluate actual coordinate and command correctness. Include long occlusion and withdrawal failures rather than excluding them. The software addresses these failure modes operationally; empirical resolution of the SOPs remains open.

### 4 5 Discussion

The available findings support a reproducible prototype and measurement workflow. They do not validate a learned architecture enhancement or absolute superiority over YOLO26. The original finger-loss proposal remains unimplemented in this pipeline. Complete the matched experiments before making claims about localization, small targets, occlusion robustness or user performance. Report negative or inconclusive outcomes when supported by the measurements.

## Chapter Five Conclusions and Recommendations

### 5 1 Summary

The Hoverline game/frontend is the target Trained YOLOv26 Model system. MediaPipe temporarily supplies hand landmarks for a playable preview. The current preview exposes prototype smoothing, crop refinement and bounded holding; these do not implement the paper’s proposed model changes. The stride-4 P2 architecture is configured but still needs training and controlled evaluation with a verified checkpoint. The weighted loss and occlusion-training package still require implementation, training and evaluation.

### 5 2 Conclusions by research problem

The current prototype cannot conclude that any of the three proposed YOLOv26 interventions improved results. SOP 1 needs the weighted loss implemented and trained, followed by separate held-out palm/fingertip localization measurements. SOP 2 needs the configured P2 model trained and evaluated on independent small-visible-fingertip data. SOP 3 needs the specified occlusion training package and separate visible/occluded landmark evaluation. Existing UI controls can demonstrate gameplay or compare downstream processing behavior, but they do not resolve these model-level questions.

The present conclusion is that an experimental pipeline and evaluation tools are available. A successful learned enhancement of YOLO26 has not yet been demonstrated. The final research claim must match the trained model and experimental evidence, and a change to the approved scope should be discussed with the adviser.

### 5 3 Recommendations

Diagnose the failed run using its original evidence. Confirm anatomical label order, inspect a small batch, preserve usable checkpoints and separate execution failures from generalization failures. Use participant/session-separated testing and independently reviewed reference labels.

Run the controlled ablations on one verified YOLO hand checkpoint and identical recordings. Report smoothing delay and crop cost alongside any gain. Test small hands, low light, crossing, withdrawal and prolonged camera loss. Narrow distance and real-time claims to measured conditions.

If a learned architectural contribution is required, train and evaluate the configured high-resolution P2 pathway, and implement a precisely defined palm/fingertip keypoint loss if needed. Use matched budgets and ablations; the architecture alone is not evidence of improvement. A complete demonstration can support feasibility but cannot replace that research evidence.

## Appendix A Corrections to the Existing Paper

The supplied PDF uses inconsistent release dates for YOLO26; use January 2026 for the official release and a current primary source. Replace generic fixed-grid, objectness and loss pseudocode with the pinned implementation or label it conceptual. Do not attribute YOLOv1 errors from 2016 to a later Progressive Loss mechanism.

Remove the claim that NMS-free inference inherently drops overlapping boxes. Occlusion removes visual information; a claimed causal mechanism needs evidence. Replace promises of elimination, absolute coordinate retention, flawless control and zero latency with measurable hypotheses and observed limitations.

Correct the authors of arXiv:1809.05911 to Han, Ban, Wang and Wu; it is not a Shukla paper. Use Ramos and Sappa for arXiv:2504.18586, Jegham and colleagues for arXiv:2411.00201, and Chakrabarty for arXiv:2601.12882. The final identifier in the paper's bibliography is truncated. Verify exact editions and all remaining references.

Separate EgoHands from HaGRID population claims and annotation types. Identify automatic landmarks explicitly. A proposed image count is not an actual dataset count. Three hundred milliseconds is 0.3 seconds, and box mAP cannot stand in for coordinate jitter, lag or held-point correctness.

## Appendix B Defense Preparation

Open the project: game and camera panels appear together. Identify the backend and allow camera access. Every new race and restart waits for a five-second preparation countdown and fresh two-hand calibration; hand controls enable automatically on success. Demonstrate steering, braking, smoothing and the 300 ms expiry. The header shows automatic gameplay image collection. Export the training-data ZIP and, separately, one real coordinate/timing trial with its backend and settings. Use research/DEFENSE_SETUP.md and research/GAMEPLAY_DATA.md for exact steps. Collecting predictions does not train a model or establish empirical improvement.

Suggested explanation: The Trained YOLOv26 Model is the target system for the completed racing game. MediaPipe temporarily provides landmarks to demonstrate the frontend and gameplay. The paper’s changes include a palm/finger-weighted coordinate loss, a stride-4 P2 path, and an occlusion-training package. The P2 architecture is configured but not trained or evaluated; the other interventions are not implemented. MediaPipe measurements and prototype controls are not presented as YOLOv26 results.

Be ready to explain why held values are estimates, why mAP alone is insufficient and why MediaPipe is included as a demonstration route. Answer the training-failure question only from the actual traceback and logs. Bring the notebook, configuration, labels, checkpoints, real exports and independent annotations. A clearly labeled rehearsal recording is a contingency, not a replacement for measured results.

## References

Casiez, G., Roussel, N., and Vogel, D. (2012). 1 Euro Filter: A simple speed-based low-pass filter for noisy input in interactive systems. CHI 2012, 2527-2530. https://gery.casiez.net/1euro/

Google. (n.d.). Hand landmarks detection guide for Web. https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker/web_js

HaGRID authors. (n.d.). Dataset repository and annotation documentation. https://github.com/hukenovs/hagrid

Han, Z., Ban, X., Wang, X., and Wu, D. (2018). Robust and customized methods for real-time hand gesture recognition under object-occlusion. https://arxiv.org/abs/1809.05911

Jocher, G., Qiu, J., Liu, M., Lyu, S., Akyon, F. C., and Kalfaoglu, M. E. (2026). Ultralytics YOLO26: Unified real-time end-to-end vision models. https://arxiv.org/abs/2606.03748

Ramos, L. T., and Sappa, A. D. (2025). A decade of You Only Look Once for object detection: A review. IEEE Access, 13, 192747-192794. https://arxiv.org/abs/2504.18586

Jegham, N., Koh, C. Y., Abdelatti, M., and Hendawi, A. (2025). YOLO evolution: A comprehensive benchmark and architectural review. arXiv:2411.00201, version 4. https://arxiv.org/abs/2411.00201

Chakrabarty, S. (2026). YOLO26: An analysis of NMS-free end to end framework for real-time object detection. arXiv:2601.12882, version 2. https://arxiv.org/abs/2601.12882

Ultralytics. (n.d.-a). Pose estimation. https://docs.ultralytics.com/tasks/pose/

Ultralytics. (n.d.-b). Hand keypoints dataset. https://docs.ultralytics.com/datasets/pose/hand-keypoints/

Ultralytics. (n.d.-c). YOLO26 documentation. https://docs.ultralytics.com/models/yolo26/
