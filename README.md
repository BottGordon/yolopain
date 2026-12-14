# Hoverline

The complete editable Hoverline browser-game project, with the FM1 selection screens, original character artwork, animated Hoverline welcome and distinct pilot ships. The trained YOLOv26 hand-pose checkpoint is the gameplay controller. Compare mode shows its output beside plain COCO YOLOv26-Pose on the same camera frame; the baseline never controls the game.

## Research dashboard

Open **http://127.0.0.1:5173** and allow camera access. The **Game** tab opens the game and camera together. Use **Full screen** to put the camera and current hand control above the race.

| Tab       | What to do                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| Game      | Choose a pilot and track, calibrate both hands and race. The control guide stays below the game.           |
| SOP Tests | Choose a scenario. A five-second preparation countdown starts a ten-second recording.                      |
| Results   | Mark reference points, compare matched source photos, find saved tests, and download a PDF or defense ZIP. |

**Camera setup** opens photo review and model tools. Run `Start-YOLO.cmd` or `npm run yolo`, then open **Manage model and logs → Check connection**. This branch includes the trained 21-keypoint hand checkpoint and the generic 17-keypoint comparison model; select **Use this model** after the helper detects the hand checkpoint.

Leaving Game pauses an active race. Each new race requires fresh calibration. If hand tracking is lost, show both palms again; a five-second countdown runs before the same race resumes.

Gameplay photos collect automatically while racing. Labels need human review before training. Evaluation photos stay in their own collection. The P3 hand checkpoint and generic COCO pose comparison checkpoint are included under `backend/local_models/`; the 26,677-image training dataset is in the separate private training repository, and training-run artifacts are not included here. Dashboard comparisons measure prototype processing controls; they do not evaluate the separate validation-only P2-P5 run. The weighted coordinate loss and occlusion-training proposal are not implemented in the active game checkpoint.

Start with [the short dashboard guide](research/DASHBOARD_GUIDE.md). Data collection and evidence workflows are documented in [GAMEPLAY_DATA.md](research/GAMEPLAY_DATA.md) and [SOP_EVIDENCE.md](research/SOP_EVIDENCE.md).

## Start in VS Code

1. Extract the ZIP.
2. Open the **Hoverline** folder in VS Code, or open **Hoverline.code-workspace**.
3. Install [Node.js](https://nodejs.org/en/download) if you do not have it. This project supports Node 20.19+ or 22.12+; it was verified with Node 24.
4. In VS Code choose **Terminal → New Terminal**. The terminal should be in the folder containing `package.json`.
5. Run:

```sh
npm install
npm run dev
```

6. Open **http://127.0.0.1:5173**. Save a source file to update the running project. A change to a game module reloads the running page or race frame.

On Windows, if PowerShell blocks `npm.ps1`, use these commands in the same terminal:

```powershell
npm.cmd install
npm.cmd run dev
```

Press **Ctrl + C** in the terminal to stop the development server.

## Trained-model helper

Open a second terminal and run `npm run yolo`. The helper loads the local 21-keypoint hand
checkpoint from `backend/local_models/` and serves gameplay inference at `127.0.0.1:8000`.
By default, the launcher creates a project-local Python environment and installs the pinned
backend requirements. To use an existing CUDA-enabled Python environment, set its interpreter
before starting the helper:

```powershell
$env:HOVERLINE_PYTHON = 'C:\path\to\cuda-python\python.exe'
npm run yolo
```

That selected environment must already contain the backend requirements; the launcher does not
install packages into an external environment.

## Where to edit

| Change                                                    | Files                                                                |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| Welcome, player select, map select, HUD and pause layouts | `src/app/screens/`                                                   |
| Main app layout and options dialog                        | `src/app/layout.html`                                                |
| Hoverline colours, typography and screen layout           | `src/styles/hoverline.css`                                           |
| Garage, challenges and extra race HUD styles              | `src/styles/features.css`                                            |
| Pilot names and performance values                        | `src/shared/data/pilots.js`                                          |
| Ship paint profiles and chassis choices                   | `src/shared/data/ships.js`                                           |
| Actual 3D ship geometry                                   | `src/shared/ship-models.js`                                          |
| Character pictures                                        | `public/assets/pilots/`                                              |
| Circuit routes, scenery settings and static hazards       | `src/shared/data/circuits.js`                                        |
| Acceleration, speed, drifting and boost tuning            | `src/game/config/race-config.js`                                     |
| Vehicle physics and collisions                            | `src/game/systems/`                                                  |
| AI racing behaviour                                       | `src/game/entities/ai.js`                                            |
| Ability names, durations and cooldowns                    | `src/shared/data/abilities.js`                                       |
| Actual ability effects                                    | `src/game/features/abilities.js`                                     |
| Moving barriers, cargo, storms and the service bridge     | `src/game/features/track-events.js`                                  |
| Best-lap recording and ghost playback                     | `src/game/features/ghost.js`                                         |
| Finish replay, classification and podium scene            | `src/game/features/finish.js`                                        |
| Rival personalities                                       | `src/shared/data/rivals.js`                                          |
| Engine sound signatures                                   | `src/shared/data/engines.js`                                         |
| Audio synthesis                                           | `src/game/audio/engine-audio.js`, `src/game/features/integration.js` |
| Cosmetic choices and challenge conditions                 | `src/shared/data/cosmetics.js`, `src/shared/data/challenges.js`      |
| Saved career and loadouts                                 | `src/shared/profile.js`                                              |
| Cameras                                                   | `src/game/rendering/camera.js`                                       |
| Keyboard, touch and controller input                      | `src/game/input/controls.js`                                         |

Use **Ctrl + P** in VS Code to open a file by its name.

## Build and preview

```sh
npm run build
npm run preview
```

Open **http://127.0.0.1:4173** to check the production build. `dist/` is the generated site folder. It contains `index.html`, `research.html`, `race.html`, `evidence.html` and the required assets. Deploy that whole folder when hosting the game.

The Vite configuration uses relative asset paths so the build can also be hosted in a subfolder.

## Checks

```sh
npm run check
npm test
```

For browser checks, install Playwright's Chromium once and run:

```sh
npx playwright install chromium
npm run test:e2e
```

Browser checks start a development server automatically. The unit tests cover turbo consumption, overboost, drift release, ability cooldowns and grip restoration. Browser tests also cover calibration, tracking recovery, dataset review/export, actual CSV display, independent reference marking, embedded comparisons, PDF/ZIP exports and smaller-screen navigation.

## Controls

| Input                 | Action                                  |
| --------------------- | --------------------------------------- |
| W / Up                | Accelerate                              |
| S / Down              | Brake                                   |
| A / D or Left / Right | Steer                                   |
| Shift / X             | Drift; release a charged drift to boost |
| Space / E             | Turbo                                   |
| Q                     | Pilot ability                           |
| C                     | Change camera                           |
| R                     | Reset to the track                      |
| Esc / P               | Pause / resume                          |
| Controller B          | Pilot ability                           |

Touch controls appear on touch devices. Race in landscape orientation.

## Saved progress

Career, unlocks, loadouts and best-lap ghosts are stored in the browser under `hoverline:career:v1`. The address is part of the save location: the development server on port 5173 and the preview on port 4173 have separate saves.

## Project architecture

`src/main.js` mounts the screen templates, loads the local Three.js renderer, and starts the menu controllers. The welcome scene stays in `src/app/welcome/atmosphere.js`.

`race.html` is the race entry point. `src/game/main.js` receives the selected pilot, circuit, options and career from the main app through a same-origin message, then starts `src/game/create-game.js`.

Race subsystems receive one explicit `runtime` object. `create-game.js` shows their initialization order. This keeps live state, physics, AI, rendering and features connected without an encoded game document. The race iframe loads a normal project page.

Shared pilot data, ship models and profiles are used by both selection and gameplay. Changes to a ship's geometry therefore affect its picker, garage, race and podium versions.

In development, the race frame exposes `window.HoverlineDebug` for inspecting the runtime in browser developer tools. That development-only reference is removed from production builds. Read-only race telemetry remains available for the UI.

See `docs/ARCHITECTURE.md` and `docs/module-map.json` for the subsystem map.

## VS Code tools

- **Terminal → Run Task → Hoverline: development server** runs the game.
- **Terminal → Run Task → Hoverline: YOLO local helper** starts the optional local hand-model service.
- **Ctrl + Shift + B** builds it.
- **Run and Debug → Hoverline: debug in Chrome** launches a debugging session after starting Vite.
- The recommended Prettier extension formats source files on save. `npm run format` formats the project from the terminal.

## Credits

The character pictures and pilot designs come from the supplied FM1 project. The Hoverline welcome, racing systems and authored environments are retained from the existing game.

Three.js r128 and its post-processing files are included in `public/vendor/` to preserve the existing rendering. Their MIT license is in `public/vendor/LICENSE-three.txt`. The bundled Chakra Petch fonts use the SIL Open Font License; see `public/assets/fonts/OFL.txt`.

Tooling: [Vite](https://vite.dev/guide/), [Playwright](https://playwright.dev/docs/intro), [Prettier](https://prettier.io/).
