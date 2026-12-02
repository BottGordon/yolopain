import { initializeRuntime } from './core/runtime.js';
import { initializeRaceConfig } from './config/race-config.js';
import { initializeRenderer } from './rendering/renderer.js';
import { initializeGeometry } from './rendering/geometry.js';
import { initializeTrack } from './world/track.js';
import { initializeEnvironment } from './world/environment.js';
import { initializeWorldHazards } from './world/hazards.js';
import { initializeShipRendering } from './ships/ship.js';
import { initializeRaceState } from './systems/race-state.js';
import { initializeBoost } from './systems/boost.js';
import { initializeCombo } from './systems/combo.js';
import { initializeCombat } from './systems/combat.js';
import { initializeDrift } from './systems/drift.js';
import { initializeRacingLine } from './systems/racing-line.js';
import { initializePads } from './systems/pads.js';
import { initializeHazards } from './systems/hazards.js';
import { initializeSlipstream } from './systems/slipstream.js';
import { initializePhysics } from './systems/physics.js';
import { initializeCollisions } from './systems/collisions.js';
import { initializeVehicles } from './entities/vehicles.js';
import { initializeAI } from './entities/ai.js';
import { initializeEffects } from './rendering/effects.js';
import { initializeControls } from './input/controls.js';
import { initializeAudio } from './audio/engine-audio.js';
import { initializeCamera } from './rendering/camera.js';
import { initializeHUD } from './ui/hud.js';
import { initializeSessionMenu } from './ui/session-menu.js';
import { initializeRaceFlow } from './flow/race.js';
import { initializeFeatures } from './features/index.js';
import { initializeGameLoop } from './core/game-loop.js';
import { initializeBoot } from './core/boot.js';

/** Build one race session. Each subsystem receives the same explicit runtime. */
export function createGame() {
  const runtime = {};
  const initialize = [
    initializeRuntime,
    initializeRaceConfig,
    initializeRenderer,
    initializeGeometry,
    initializeTrack,
    initializeEnvironment,
    initializeWorldHazards,
    initializeShipRendering,
    initializeRaceState,
    initializeBoost,
    initializeCombo,
    initializeCombat,
    initializeDrift,
    initializeRacingLine,
    initializePads,
    initializeHazards,
    initializeSlipstream,
    initializePhysics,
    initializeCollisions,
    initializeVehicles,
    initializeAI,
    initializeEffects,
    initializeControls,
    initializeAudio,
    initializeCamera,
    initializeHUD,
    initializeSessionMenu,
    initializeRaceFlow,
    initializeFeatures,
    initializeGameLoop,
    initializeBoot,
  ];
  for (const subsystem of initialize) {
    subsystem(runtime);
    if (runtime.failed) break;
  }
  return runtime;
}
