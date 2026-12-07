/* Race clock, phase and vehicle references.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRaceState(runtime) {
  /* =====================================================================
     2. GAMEPLAY SYSTEMS (shared by the player and AI ships)
     Boost, Combo, Combat, Drift, Pads, Hazards, Draft (slipstream),
     Physics, Collide.
     ===================================================================== */
  runtime.G = {
    // runtime game state
    phase: 'menu',
    prev: 'menu',
    time: 0,
    raceTime: 0,
    timeScale: 1,
    introT: 0,
    cdT: 0,
    lamps: 0,
    rev: 0,
    bog: 0,
    bogAt: -9,
    finT: 0,
    finPlace: 0,
    bestLap: null,
  };
  runtime.vehicles = [];
  runtime.player = null;
}
