# Architecture

## Main application

`src/main.js` imports the stylesheet files and mounts `src/app/layout.html` with the individual templates in `src/app/screens/`.

The app starts its controllers in this order:

1. The local Three.js renderer and post-processing files.
2. Shared career data and ship models.
3. The original animated welcome scene and generated music.
4. The ship picker preview.
5. The race bridge.
6. Screen navigation and pilot selection.
7. Garage, challenges, feature HUD and finish-screen controls.

`src/shared/data/` holds editable data tables. Pilot names, circuit coordinates and ship profiles are shared between screens and racing.

## Race session

The bridge creates an iframe pointing at `race.html`. The race page requests launch parameters with `hoverline:ready`; the parent answers with `hoverline:launch`. Both endpoints check the message source and origin for this handshake.

`src/game/create-game.js` initializes the race subsystems. Each receives the same `runtime` object, so values such as `runtime.player`, `runtime.vehicles`, `runtime.G` and `runtime.track` remain live across modules.

| Folder | Responsibility |
| --- | --- |
| `core/` | Browser helpers, startup, game loop and session lifetime |
| `config/` | Race tuning and selected pilot/circuit/options |
| `world/` | Spline track samples, environments and static hazard visuals |
| `ships/` | Racing lights, engines and visual wrappers around shared chassis |
| `systems/` | Boosts, combos, damage, drift, drafting, pads, physics and collisions |
| `entities/` | Grid construction, vehicle placement and AI steering |
| `rendering/` | WebGL renderer, effects, textures and cameras |
| `input/` | Keyboard, touch and gamepad controls |
| `audio/` | Generated engine and impact audio |
| `ui/` | Telemetry and standalone race controls |
| `flow/` | Countdown, launch, laps, ranking and finish detection |
| `features/` | Abilities, dynamic events, ghosts, replay, podium and career hooks |

The feature integration layer wraps the existing vehicle and race rules. This retains the original physics while allowing shields, phase drive, custom exhaust, rival personalities and career events to operate on those same vehicles.

## Timing

Racing uses fixed-size simulation substeps. Lateral position and forward distance are simulated on the authored spline. The alternate service bridge has its own geometry and distance ratio; entering it changes the route used to place the ship and the rate of progress along the main lap.

Ghosts record lap-relative distance, lateral offset and route state. Replays record recent participant transforms and engine effects. Final classification sorts actual finish times, including finishes occurring within the same simulation step.

## UI messages

The race sends telemetry, ability status, career changes and finish results to the main app. The app sends pause, resume, restart, ability and replay commands. The native FM1-style screens render that state; the race frame renders the world and touch controls.

Leaving a race closes its audio context and releases its renderer. Restarting a race rebuilds the grid and feature state while retaining the career and loadouts.

## Assets

- `public/assets/pilots/`: original character/portrait image files.
- `public/assets/fonts/`: local Chakra Petch font files and their license.
- `public/vendor/`: the preserved Three.js renderer, post-processing files and license.

All project assets are local. No image/font CDN is needed while playing after the project has been built.
