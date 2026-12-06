# Hoverline gesture control

Open the **Hoverline** folder containing package.json in VS Code, then run:

```powershell
npm install
npm run dev
```

Visit http://127.0.0.1:5173. The game and camera panel open together and camera
initialization starts automatically. Allow camera access. Use Chrome or Edge. If PowerShell blocks npm.ps1,
run `npm.cmd install` and `npm.cmd run dev`.

## Demonstration

1. The **Game** tab presents the Trained YOLOv26 Model target system. MediaPipe temporarily supplies landmarks for the playable preview until a compatible trained checkpoint is connected. **Camera setup** lets you select the runtime provider or participant ID. Identify the actual provider whenever showing results.
   This is an identified demonstration backend, not evidence of enhanced YOLO.
2. Allow camera access; if you stopped it, click **Start camera** again. Show two separated hands.
3. Choose your track and pilot, and confirm. A required calibration screen appears
   before the race; restart and race-again actions also require fresh calibration.
4. Raise both hands during the automatic five-second countdown.
   Keep them apart and level, palms facing the camera. The lab automatically
   calibrates and enables driving when two freshly detected palms are available.
   No second person or extra click is needed. The race stays blocked if a hand is
   missing or the camera is unavailable. After a 20-second timeout, click **Try
   calibration again**. **Back to selection** cancels the pending race.
5. Tilt your palms like a steering wheel. Pinch on the preview left to brake;
   pinch on the preview right once for turbo. These use thumb + index.
   Hold thumb + middle on preview left to drift while turning at speed.
   Pinch thumb + middle once on preview right for the pilot ability.
   Release the right pinch fully between discrete actions; ability cooldowns apply.
6. Hide a hand: after the short 300 ms continuity window the race pauses and asks
   for calibration. Show two freshly detected palms for at least 500 ms. After
   calibration, a **five-second countdown** runs before resuming the same race.
   Missing/stale hands during that countdown return to recalibration.
   Position, laps and race time are preserved. Interrupted drift charge is
   cancelled to avoid a release boost from lost input.
7. Use **Stop hand driving** or **Stop camera** to end or cancel the countdown.

The optional **Game → Manual control tools → Manual calibration** section retains the separate calibration
and arm buttons. Changing settings or stopping the camera cancels pending setup.

The game and lab should stay visible in the same page. Gesture input drives the
race; menus and pause still use normal UI controls. Recalibrate after changing
tracker settings. Inference slower than 350 ms causes braking. The game has a
separate 350 ms stale-command fallback. The fresh two-hand watchdog also pauses
the race after 300 ms without a valid two-hand update. Checks run on the next
game update; camera sampling runs independently of render callbacks. Test performance on the
defense computer; a working detector alone does not establish usable gameplay FPS.

The fallback model and runtime are local, with no CDN needed during the demo.
Gameplay image collection is enabled by default and saves matched JPEG images and
predictions locally, at up to 2 Hz while racing. The header displays the saved
image count. Use **Dataset → Collection & original backup → Back up original photos** before moving browsers, clearing
site data or changing the address. See **GAMEPLAY_DATA.md** for review and training.
Manual trial exports remain separate coordinate/timing files without images.
Saved samples also include calibration revisions and drift/turbo/ability requests.
A recovery resumes the same data session; a race restart creates a new session.
An ability request is not proof of activation when the ability is on cooldown.

## Your YOLO checkpoint

Install Python 3.11 or 3.12, then:

1. On Windows, open **Start-YOLO.cmd** in the extracted Hoverline folder. On macOS/Linux, run `npm run yolo` in a second terminal. The first launch installs the Python dependencies; leave that terminal open.
2. In Hoverline choose **Training → Check connection**.
3. Select **Choose best.pt** and choose your actual trained `best.pt` or `last.pt`. The local helper checks its landmark interface and saves the selected checkpoint locally for later launches.
4. Select **Use this model**. The camera restarts through the YOLO helper. A new race still requires calibration. Check the header/model details to confirm the backend actually changed.
5. Import the training run's **results.csv** to see its actual recorded metrics. **Read local training log** reads `results.csv` from `HOVERLINE_RUN_DIR` or a run under `runs/hoverline/`. Imported checkpoint bytes do not include the CSV; import that separately when needed. Saved epochs are not proof a training process is still running.

Advanced manual launch remains supported:

```powershell
$env:HOVERLINE_WEIGHTS = 'C:\path\to\best.pt'
$env:HOVERLINE_DEVICE = 'cpu'
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

The YOLO route requires a **hand-trained 21-point pose
checkpoint**. Stock YOLO26 pose predicts 17 body landmarks and cannot replace it.
Detection-only palm/finger boxes also do not satisfy this landmark interface.
No YOLO weights are included. Check model provenance against the original training
configuration; landmark count alone does not prove YOLO26 architecture.
NVIDIA users may install an appropriate CUDA-enabled PyTorch build and use device 0.

## Recover training

Preserve the notebook, full traceback, data.yaml, label examples, results.csv,
hyperparameters, package versions and any best.pt or last.pt. A crash, interrupted
run and completed model with poor predictions need different remedies.

```powershell
.\.venv\Scripts\python.exe research/audit_dataset.py C:\data\hands\data.yaml
.\.venv\Scripts\python.exe research/train_hand_pose.py --data C:\data\hands\data.yaml --epochs 5 --batch 4 --device cpu --name sanity_check
```

Five epochs test execution, not convergence. The script's full recipe defaults to
300 epochs with early stopping. It performs **standard fine-tuning** and does not
modify ProgLoss, STAL, the backbone or a class-specific loss. To resume a valid run:

```powershell
.\.venv\Scripts\python.exe research/train_hand_pose.py --data C:\data\hands\data.yaml --resume C:\runs\last.pt --device cpu
```

To run the P2 architecture experiment, keep P3/P4/P5 and add a stride-4 P2
prediction level. At 640-pixel input, the four feature grids are 160, 80, 40,
and 20 pixels wide. Initialize compatible layers from the standard pose weights:

```powershell
.\.venv\Scripts\python.exe research/train_hand_pose.py --data C:\data\hands\data.yaml --model research/yolo26n-pose-p2.yaml --pretrained yolo26n-pose.pt --epochs 5 --batch 4 --device cpu --name hand_p2_sanity
```

The new P2 path, shifted bottom-up path, and pose output layers that do not
match the source checkpoint start initialized for training; a successful model
build is not evidence of trained accuracy. Compare the trained P2-P5 model
with the P3-P5 baseline using the same data split, image size, training budget,
and evaluation frames before making performance claims.

## Collect SOP evidence

- SOP 1: independent landmark error and PCK, stationary jitter, movement lag.
- SOP 2: visible fingertip PCK and misses in small-hand bins, with crop latency.
- SOP 3: detected versus held coverage, reference error, false commands, identity
  switches, expiry and reacquisition time.

Use **SOP Tests → Start guided check** to record one scenario. **Results** then opens automatically for independent source-photo marking, comparison, PDF/defense ZIP downloads and saved-test history. Detailed instructions and metric limits are in **SOP_EVIDENCE.md**. Coverage is not accuracy, and a processing switch being enabled is not an SOP verdict.

Advanced manual trial exports remain under **SOP Tests → Advanced measurements**. Independent reference images or videos need consent and must stay out of training. Split people and sessions before extracting adjacent frames or applying augmentation.

For all eight conditions on identical recorded YOLO frames:

```powershell
.\.venv\Scripts\python.exe -m backend.infer_video --video clip.mp4 --weights C:\runs\best.pt --out sequence.json
node research/compare_sequence.mjs sequence.json research/results 2
node research/evaluate_annotations.mjs research/results/smooth_1_roi_1_hold_1.json reference.json
node research/summarize_trial.mjs your_trial_coordinates.json --static
```

The annotation format is documented in evaluate_annotations.mjs. Match hand IDs
manually for raw/enhanced output after gaps. Its PCK definition uses a threshold of
5% of the maximum reference palm-anchor distance. Missing visible points count as
failures. No mAP is calculated. Use --static only when hands were actually still.

Pipeline timing is capture-request-to-coordinate-output time, excluding some camera
and display delay. Offline video timestamps are not inference throughput.

## Verification and limits

```powershell
npm test
npm run check
npm run build
npm run vision:synthetic
.\.venv\Scripts\python.exe -m unittest backend.test_adapter
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-test.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_backend_dashboard.py
```

The synthetic report is a software check, not a YOLO, webcam or participant result.
The adapter's geometry tests do not validate your weights. Full camera-to-race
performance must be tested on your own computer. The extra crop requires an initial
hand proposal; interpolation does not restore absent detail. Held values cannot
observe a hidden moving finger. Distance-based identity association can fail during
crossing. The implementation changes the inference/control pipeline, not the learned
YOLO architecture. The proposed learned loss enhancement remains unfinished.

The original Hoverline gameplay and FM1 interface remain in src/game and src/app.
The new control layer is in src/vision, the worker in public/vision, optional YOLO
inference in backend, and evaluation/recovery tools in research.
