/* Simulation substeps, pause handling and the render loop.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeGameLoop(runtime) {
  runtime.frame = function (now) {
    if (window.__hoverlineDisposed) return;
    requestAnimationFrame(runtime.frame);
    const real = runtime.clamp((now - runtime.last) / 1000, 0, 0.05);
    runtime.last = now;
    runtime.Game.update(real);
    if (runtime.G.phase === 'calibrating' || runtime.GestureGate?.blocked) return;
    if (runtime.composer) {
      try {
        runtime.composer.render();
      } catch (e) {
        runtime.composer = null;
        runtime.applyBackground();
        runtime.renderer.render(runtime.scene, runtime.camera);
      }
    } else runtime.renderer.render(runtime.scene, runtime.camera);
  };
  /* =====================================================================
     8. GAME LOOP
     ===================================================================== */
  runtime.Game = {
    togglePause() {
      if (['intro', 'countdown', 'racing', 'finishing', 'replay'].includes(runtime.G.phase)) {
        runtime.G.prev = runtime.G.phase;
        runtime.G.phase = 'paused';
        const pl = runtime.player;
        runtime.$('pauseCircuitName').textContent = runtime.CIRCUITS[runtime.S.circuit].name;
        runtime.$('pauseLapValue').textContent =
          Math.min(((pl && pl.lap) || 0) + 1, runtime.S.laps) + '/' + runtime.S.laps;
        runtime.$('pausePositionValue').textContent =
          (runtime.$('hPos').textContent || 'P1') + (runtime.$('hOf').textContent || '/5');
        runtime.$('pausePilotValue').textContent = runtime.PILOTS[runtime.S.pilot].name;
        runtime.show('pause', true);
        runtime.sfx.engine(0, false);
      } else if (runtime.G.phase === 'paused') {
        runtime.G.phase = runtime.G.prev;
        runtime.show('pause', false);
      }
    },
    update(real) {
      runtime.GestureGate?.checkTracking();
      runtime.G.time += real;
      runtime.animateWorld(runtime.G.time, real);
      const ph = runtime.G.phase,
        p = runtime.player;
      if (!p) return;
      runtime.Input.read(p);
      if (ph === 'paused' || ph === 'calibrating') return;
      if (ph === 'replay') {
        runtime.Extras.Finish.update(real);
        return;
      }
      if (ph === 'results' && runtime.Extras.Finish.result) {
        runtime.Extras.Finish.podiumCamera(real);
        return;
      }
      if (ph === 'menu' || ph === 'results') {
        runtime.Vis.placeAll(runtime.G.time, real);
        runtime.Cam.update(real);
        runtime.FX.update(real, 0, false);
        return;
      }
      if (ph === 'intro') {
        runtime.G.introT += real;
        runtime.Vis.placeAll(runtime.G.time, real);
        runtime.Cam.update(real);
        runtime.HUD.update();
        runtime.FX.update(real, 0, false);
        if (runtime.G.introT >= 2.3) {
          runtime.G.phase = 'countdown';
          runtime.G.cdT = 0;
          runtime.G.lamps = 0;
          runtime.HUD.e.lights.classList.add('show');
        }
        return;
      }
      if (ph === 'countdown') {
        runtime.Race.countdown(real);
        runtime.Vis.placeAll(runtime.G.time, real);
        runtime.Cam.update(real);
        runtime.HUD.update();
        runtime.FX.update(real, 0, false);
        runtime.sfx.engine(runtime.G.rev * 0.25 + 0.05, true);
        return;
      }
      // racing or finishing: fixed-size substeps keep the physics consistent at any frame rate
      if (ph === 'finishing') {
        runtime.G.finT += real;
        runtime.G.timeScale = runtime.lerp(
          0.35,
          1,
          runtime.clamp((runtime.G.finT - 0.4) / 1.4, 0, 1),
        );
      }
      if (runtime.G.raceTime > 12 && runtime.HUD.e.hint.classList.contains('show'))
        runtime.HUD.e.hint.classList.remove('show');
      runtime.Input.flush();
      runtime.Race.rubber();
      const dt = real * runtime.G.timeScale,
        n = Math.max(1, Math.ceil(dt / (1 / 90))),
        h = dt / n;
      for (let i = 0; i < n; i++) runtime.Race.sim(h);
      runtime.Vis.placeAll(runtime.G.time, real);
      runtime.FX.vehicles(real);
      runtime.Cam.update(real);
      runtime.HUD.update();
      runtime.FX.update(real, p.spd, p.boost.t > 0);
      runtime.sfx.engine(runtime.clamp(p.spd / 130, 0, 1), p.state === 'run');
      if (runtime.G.phase === 'finishing' && runtime.G.finT >= 0.9) runtime.Race.results();
    },
  };
  runtime.last = performance.now();
}
