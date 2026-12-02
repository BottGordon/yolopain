import { circuits as circuitDefinitions } from '../../shared/data/circuits.js';
import { racePilots as pilotDefinitions } from '../../shared/data/pilots.js';
import { difficulties as difficultyDefinitions } from '../../shared/data/difficulty.js';

/* Pilot data, circuits, difficulty and physics tuning.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRaceConfig(runtime) {
  /* =====================================================================
     1. CONFIG: circuits, pilots, difficulty, tuning
     ===================================================================== */
  runtime.CIRCUITS = circuitDefinitions;
  runtime.PILOTS = pilotDefinitions;
  runtime.DIFFS = difficultyDefinitions;
  runtime.LAP_OPTS = [1, 3, 5];
  /* One set of physics numbers shared by the player and every AI ship. */
  runtime.SECTORS = 3;
  // lightweight lap split for telemetry: best-sector tracking and delta popups (section 6)
  runtime.TUNE = {
    top: 78,
    // base top speed, m/s (about 280 km/h)
    accel: 36,
    boostAccel: 70,
    coast: 12,
    brake: 75,
    overDecay: 1.6,
    steerAcc: 60,
    latDamp: 3.4,
    push: 0.5,
    // lateral handling; "push" is the corner push-out
    driftMin: 42,
    driftKeep: 30,
    driftSteer: 1.35,
    driftPush: 0.55,
    driftDamp: 2.3,
    driftBleed: 5,
    driftLevels: [0.7, 1.5, 2.5],
    // seconds of charge for level 1, 2, 3
    towMin: 5,
    towMax: 36,
    towSling: 0.6,
    aiLat: 40,
  };
  /* cap = speed ceiling while active, dur = seconds, kick = instant speed added. */
  runtime.BOOSTS = {
    pad: {
      name: 'Speed pad',
      cap: 100,
      dur: 1.4,
      kick: 9,
      color: 0xff3d8a,
    },
    padRisk: {
      name: 'Risk gate',
      cap: 108,
      dur: 1.7,
      kick: 12,
      color: 0xffe25a,
    },
    exit: {
      name: 'Clean exit',
      cap: 92,
      dur: 0.5,
      kick: 3,
      color: 0x9fffc0,
    },
    launchLite: {
      name: 'Good start',
      cap: 96,
      dur: 0.8,
      kick: 6,
      color: 0xffc94a,
    },
    launch: {
      name: 'Perfect launch',
      cap: 102,
      dur: 1.5,
      kick: 12,
      color: 0xffc94a,
    },
    sling: {
      name: 'Slingshot',
      cap: 106,
      dur: 1.2,
      kick: 8,
      color: 0x5cf0ff,
    },
    drift1: {
      name: 'Drift boost',
      cap: 96,
      dur: 0.8,
      kick: 5,
      color: 0x4dc3ff,
    },
    drift2: {
      name: 'Drift boost 2',
      cap: 104,
      dur: 1.3,
      kick: 8,
      color: 0xffa640,
    },
    drift3: {
      name: 'Drift boost 3',
      cap: 114,
      dur: 1.9,
      kick: 12,
      color: 0xff4fd8,
    },
    turbo: {
      name: 'Turbo',
      cap: 112,
      dur: 2.4,
      kick: 12,
      color: 0xffc94a,
    },
    over: {
      name: 'Overboost',
      cap: 134,
      dur: 3.2,
      kick: 16,
      color: 0xff5cf0,
    },
  };
  runtime.DRIFT_COLORS = [0xffffff, 0x4dc3ff, 0xffa640, 0xff4fd8];
  runtime.hexCss = (h) => '#' + new runtime.T.Color(h).getHexString();
  /* Menu selections and options. Runtime race state lives in G (see Game section). */
  runtime.sel = runtime.store.get('sel', {});
  runtime.S = {
    circuit: runtime.clamp(runtime.sel.circuit | 0, 0, runtime.CIRCUITS.length - 1),
    pilot: runtime.clamp(runtime.sel.pilot | 0, 0, runtime.PILOTS.length - 1),
    diff: runtime.clamp(runtime.sel.diff === undefined ? 1 : runtime.sel.diff | 0, 0, 2),
    laps: runtime.LAP_OPTS.includes(runtime.sel.laps) ? runtime.sel.laps : 3,
    opts: Object.assign(
      {
        glow: !runtime.SMALL,
        shake: !runtime.reduceMotion,
        sound: true,
        volume: 1,
      },
      runtime.store.get('opts', {}),
    ),
  };
}
