# Start here

Open the Hoverline folder in VS Code. In its terminal run `npm install`, then `npm run dev`. Open **http://127.0.0.1:5173** and allow the camera.

## Play and collect

1. In **Game**, choose your pilot and track.
2. Show both palms during calibration. The race starts after the countdown.
3. Tilt your hands to steer. The gesture guide stays below the game. Photos save automatically while racing.
4. Optional: enable **Hand pointer** in the camera dock to point at game menus with one hand. Open your hand once after enabling, then pinch thumb and index to click; release to re-arm. It is off by default and unavailable during races.

## Prepare training photos

1. Open **Camera setup → Review gameplay photos** and open a photo thumbnail.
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

This branch includes the trained P3 hand checkpoint and the generic COCO comparison checkpoint. The 26,677-image training set is stored in the separate private training repository. Raw run artifacts and `results.csv` files remain in the local training workspace; they are not on either remote branch.

1. Install Python 3.11 or 3.12. Open **Start-YOLO.cmd** and let setup finish. Leave the terminal open. On macOS/Linux use `npm run yolo`.
2. In **Camera setup → Manage model and logs**, select **Check connection**. The helper should detect the bundled P3 checkpoint; select **Use this model** to activate it. Use **Choose best.pt** only when switching to another hand checkpoint.
3. Import the actual **results.csv** from a training run to view its history. The dataset and training log are not bundled with this branch.

The Game workspace uses the trained 21-keypoint YOLOv26 hand-pose checkpoint. **Compare models** opens a same-frame view of that checkpoint and plain `yolo26n-pose.pt`, the generic COCO body-pose model with 17 keypoints. The plain model is comparison-only and never drives gameplay; its body landmarks are not hand points and cannot be scored as hand-keypoint accuracy. Evidence reports identify the checkpoint and keep evaluation photos separate from gameplay training captures.

Camera options and participant ID are inside **Camera setup**. Technical measurements are inside expandable sections. Leaving Game pauses an active race; return to Game and use its pause menu to continue.
