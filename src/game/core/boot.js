import { installRaceCalibrationGate } from '../../vision/race-gate.js';
/* Launch parameters, world construction and parent UI messages.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeBoot(runtime) {
  runtime.syncOrientationGate = function () {
    const blocked = runtime.needsLandscape();
    runtime.show('rotateGate', blocked);
    if (blocked && ['intro', 'countdown', 'racing', 'finishing'].includes(runtime.G.phase))
      runtime.Game.togglePause();
    if (!blocked && runtime.pendingLandscapeStart) {
      runtime.pendingLandscapeStart = false;
      runtime.Race.begin();
    }
  };
  /* =====================================================================
     9. BOOT
     ===================================================================== */
  /* The race entry receives launch parameters from the app bridge before
     initializing these systems. Hash parameters remain available when
     opening race.html as a standalone development page. */
  (function readLaunchParams() {
    const L = window.__LAUNCH || {};
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    const sel = runtime.store.get('sel', {});
    const diffRaw =
      L.diff !== undefined ? L.diff : h.has('diff') ? parseInt(h.get('diff'), 10) : undefined;
    if (diffRaw !== undefined) {
      const d = runtime.clamp(diffRaw || 0, 0, runtime.DIFFS.length - 1);
      runtime.S.diff = d;
      sel.diff = d;
    }
    const pilotRaw =
      L.pilot !== undefined ? L.pilot : h.has('pilot') ? parseInt(h.get('pilot'), 10) : undefined;
    if (pilotRaw !== undefined) {
      const p = runtime.clamp(pilotRaw || 0, 0, runtime.PILOTS.length - 1);
      runtime.S.pilot = p;
      sel.pilot = p;
    }
    const circuitRaw =
      L.circuit !== undefined
        ? L.circuit
        : h.has('circuit')
          ? parseInt(h.get('circuit'), 10)
          : undefined;
    if (circuitRaw !== undefined) {
      const c = runtime.clamp(circuitRaw || 0, 0, runtime.CIRCUITS.length - 1);
      runtime.S.circuit = c;
      sel.circuit = c;
    }
    const lapsRaw =
      L.laps !== undefined ? L.laps : h.has('laps') ? parseInt(h.get('laps'), 10) : undefined;
    if (lapsRaw !== undefined && runtime.LAP_OPTS.includes(+lapsRaw)) {
      runtime.S.laps = +lapsRaw;
      sel.laps = +lapsRaw;
    }
    if (L.opts && typeof L.opts === 'object') {
      if (typeof L.opts.sound === 'boolean') runtime.S.opts.sound = L.opts.sound;
      if (typeof L.opts.glow === 'boolean') runtime.S.opts.glow = L.opts.glow;
      if (typeof L.opts.shake === 'boolean') runtime.S.opts.shake = L.opts.shake;
      if (typeof L.opts.volume === 'number')
        runtime.S.opts.volume = runtime.clamp(L.opts.volume, 0, 1);
      runtime.store.set('opts', runtime.S.opts);
    }
    runtime.store.set('sel', sel);
    try {
      parent.postMessage(
        {
          type: 'hoverline:state',
          state: {
            circuit: runtime.S.circuit,
            pilot: runtime.S.pilot,
            diff: runtime.S.diff,
            laps: runtime.S.laps,
          },
        },
        '*',
      );
    } catch (e) {}
    runtime.S.autostart = L.start === true || h.get('start') === '1';
  })();
  runtime.HUD.init();
  runtime.FX.init();
  runtime.Input.init();
  installRaceCalibrationGate(runtime);
  runtime.Menu.build();
  runtime.setupComposer();
  addEventListener('resize', runtime.syncOrientationGate);
  addEventListener('orientationchange', () => setTimeout(runtime.syncOrientationGate, 120));
  runtime.syncOrientationGate();
  setTimeout(() => {
    try {
      runtime.buildWorld(runtime.S.circuit);
      runtime.HUD.buildMinimap();
      runtime.setupRace();
      runtime.Menu.refresh();
      runtime.$('loading').style.display = 'none';
      if (runtime.S.autostart) runtime.Race.begin();
      else runtime.show('menu', true);
      requestAnimationFrame(runtime.frame);
    } catch (e) {
      console.error(e);
      runtime.fatal();
    }
  }, 40);

  // FM1 interface bridge. Physics, AI, circuits, cameras and audio stay in Hoverline.
  if (window.__LAUNCH?.embeddedFM1) {
    const css = document.createElement('style');
    css.textContent =
      '#hud,#pause,#hint,#results{display:none!important}@media(pointer:coarse) and (orientation:landscape){#tP{left:calc(50% - 23px);right:auto;top:14px}}';
    document.head.appendChild(css);
    addEventListener('message', (e) => {
      if (e.source !== parent || e.data?.type !== 'hoverline:control') return;
      const a = e.data.action;
      if (a === 'togglePause') runtime.Game.togglePause();
      else if (a === 'pause' && runtime.G.phase !== 'paused') runtime.Game.togglePause();
      else if (a === 'resume' && runtime.G.phase === 'paused') runtime.Game.togglePause();
      else if (a === 'restart') runtime.Race.begin();
      else if (a === 'skip' && runtime.G.phase === 'intro') runtime.G.introT = 2.31;
      else if (a === 'settings') {
        Object.assign(runtime.S.opts, e.data.options || {});
        runtime.store.set('opts', runtime.S.opts);
        runtime.setupComposer();
        if (!runtime.S.opts.sound) runtime.sfx.engine(0, false);
      }
    });
    const go = (setup) => {
      runtime.sfx.engine(0, false);
      runtime.G.phase = 'menu';
      parent.postMessage(
        {
          type: 'hoverline:return',
          setup,
        },
        '*',
      );
    };
    runtime.$('pMenu').addEventListener(
      'click',
      (e) => {
        e.stopImmediatePropagation();
        go(false);
      },
      true,
    );
    runtime.$('rMenu').addEventListener(
      'click',
      (e) => {
        e.stopImmediatePropagation();
        go(true);
      },
      true,
    );
    setInterval(() => {
      const p = runtime.player;
      if (!p || !runtime.track) return;
      parent.postMessage(
        {
          type: 'hoverline:telemetry',
          data: {
            phase: runtime.G.phase,
            raceId: runtime.GestureGate?.raceId || null,
            lap: runtime.clamp(Math.max(0, p.lapIdx) + 1, 1, runtime.S.laps),
            laps: runtime.S.laps,
            rank: p.rank,
            field: runtime.vehicles.length,
            time: runtime.fmt(runtime.G.raceTime),
            speed: Math.round(p.spd * 2.236936),
            integrity: p.integrity,
            turbo: p.turbo,
            clean: p.cleanLap && runtime.G.phase === 'racing',
            camera: runtime.Cam.mode,
            ships: runtime.vehicles.map((v) => ({
              player: v.isPlayer,
              progress:
                (((v.dist % runtime.track.L) + runtime.track.L) % runtime.track.L) /
                runtime.track.L,
            })),
          },
        },
        '*',
      );
    }, 100);
  }
  window.HoverlineDispose = () => {
    if (window.__hoverlineDisposed) return;
    window.__hoverlineDisposed = true;
    try {
      runtime.A.ctx?.close()?.catch(() => {});
    } catch (e) {}
    runtime.renderer.dispose();
    runtime.renderer.forceContextLoss();
  };
  window.HoverlineRaceState = () => ({
    phase: runtime.G.phase,
    pilot: runtime.player?.pilot?.id,
    ships: runtime.vehicles.map((v) => ({
      pilot: v.pilot.id,
      style: v.ship.model.userData.profile.style,
      meshCount: v.ship.model.children.length,
    })),
    speed: runtime.player?.spd,
    lap: runtime.player?.lapIdx,
  });
}
