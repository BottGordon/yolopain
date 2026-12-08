# Start here

Open the Hoverline folder in VS Code. In its terminal run `npm install`, then `npm run dev`. Open **http://127.0.0.1:5173** and allow the camera.

If you feel lost, select **Overview**. It shows one next step.

## Play and collect

1. In **Game**, choose your pilot and track.
2. Show both palms during calibration. The race starts after the countdown.
3. Tilt your hands to steer. The gesture guide stays below the game. Photos save automatically while racing.
4. Optional: enable **Hand pointer** in the camera dock to point at game menus with one hand. Open your hand once after enabling, then pinch thumb and index to click; release to re-arm. It is off by default and unavailable during races.

## Prepare training photos

1. Select **Dataset** and open a photo thumbnail.
2. Correct its hand count, points and box. Check visibility.
3. Confirm your review, then choose **Approve & next** or **Reject photo**.
4. Open **Prepare a training dataset**. Assign different participants to Training and Validation, then download the ready dataset. Every session from one participant stays together.

## Test an SOP

1. Select **SOP Tests**, choose a scenario, and click **Start guided check**.
2. Get ready during five seconds, then follow the instruction for ten seconds.
3. **Results** opens automatically. Click the named hand points in each photo. The example hand shows which point to find. Save each photo to continue.
4. Open **Compare results** and run **Run generic pretrained YOLOv26 control on these photos**. It evaluates the exact saved JPEGs from the hand-model check, so a second live capture is unnecessary. The control is COCO-pretrained `yolo26n.pt`, not an untrained model; it returns person boxes and no hand landmarks, so control hand PCK is **not applicable**.
5. Use matched-photo playback to inspect the hand model and feature variants. The report separately lists control person boxes, hand-model predictions and reference-hand recall, and hand-model PCK. Do not interpret the raw-vs-processing charts as a model-capability comparison.
6. Download **PDF report** or **Defense pack**. Use **Saved tests** to find or repeat a test later.

## Connect the trained model

Ask the person who trained it for **best.pt** (or **last.pt**) and **results.csv**.

1. Install Python 3.11 or 3.12. Open **Start-YOLO.cmd** and let setup finish. Leave the terminal open. On macOS/Linux use `npm run yolo`.
2. In **Training**, select **Check connection → Choose best.pt**. **Use this model** runs its 21 hand landmarks; **Use hand boxes + MediaPipe** uses its hand boxes to propose crops while MediaPipe supplies landmarks.
3. Import **results.csv** to view the actual training history.

The research page defaults to the connected 21-landmark YOLOv26-Pose hand checkpoint. The paired capability control is the generic `yolo26n.pt` COCO detector: it returns whole-person boxes and no hand/fingertip landmarks. Its hand PCK is not applicable; do not describe it as an untrained model. The saved-check workflow applies it to the same source photos used by the hand model. The optional MediaPipe route is only a temporary preview; reports name the runtime provider so its measurements are not mistaken for YOLO results. The optional hybrid route is explicitly labeled YOLOv26 hand-box-assisted MediaPipe; it is not YOLO fingertip tracking or P2. To limit lag, YOLO box assistance is requested only for sampled photos in the **Small visible fingertips** SOP 2 check; live controls and other evidence scenarios remain MediaPipe-only. Hybrid reports distinguish YOLO box proposals from crop attempts and successful landmark scoring.

Camera options and participant ID are inside **Camera setup**. Technical measurements are inside expandable sections. Leaving Game pauses an active race; return to Game and use its pause menu to continue.
