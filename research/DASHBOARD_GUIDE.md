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
4. Open **Compare results**. Use the matched-photo playback and measurements to inspect what changed. Unreviewed photos keep predictions hidden.
5. Download **PDF report** or **Defense pack**. Use **Saved tests** to find or repeat a test later.

## Connect the trained model

Ask the person who trained it for **best.pt** (or **last.pt**) and **results.csv**.

1. Install Python 3.11 or 3.12. Open **Start-YOLO.cmd** and let setup finish. Leave the terminal open. On macOS/Linux use `npm run yolo`.
2. In **Training**, select **Check connection → Choose best.pt → Use this model**.
3. Import **results.csv** to view the actual training history.

The target model is the Trained YOLOv26 Model and must predict 21 hand landmarks. MediaPipe temporarily supplies landmarks for the playable preview; no trained YOLOv26 checkpoint is included. Reports must identify MediaPipe as their runtime provider and are not YOLOv26 results. Current comparisons cover prototype processing controls, not the paper’s proposed SOP training changes.

Camera options and participant ID are inside **Camera setup**. Technical measurements are inside expandable sections. Leaving Game pauses an active race; return to Game and use its pause menu to continue.
