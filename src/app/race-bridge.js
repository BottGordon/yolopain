import { trackSpecs } from '../shared/data/track-previews.js';
window.FN1TrackSpecs = trackSpecs;
(() => {
  const root = document.getElementById('raceIntro');
  const mount = document.getElementById('race3d');
  const pilots = ['lia', 'eli', 'dom', 'xav', 'geli', 'tris', 'gail', 'ethan'];
  const settings = window.HoverlineAtmosphere.settings,
    Music = window.HoverlineAtmosphere.Music;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let frame = null,
    config = null,
    phase = 'idle',
    activeMap = null,
    launchParams = null,
    pendingCalibrationId = null;
  const text = (id, value) => {
    const e = document.getElementById(id);
    if (e && e.textContent !== String(value)) e.textContent = String(value);
  };
  function send(action, options) {
    if (frame?.contentWindow)
      frame.contentWindow.postMessage(
        {
          type: 'hoverline:control',
          action,
          options,
        },
        '*',
      );
  }
  function gameOptions() {
    const detail = document.querySelector('#qualitySeg .active')?.textContent.trim();
    const shake = [...document.querySelectorAll('#optionsModal .setting')]
      .find((e) => e.textContent.includes('Camera shake'))
      ?.querySelector('.active')
      ?.textContent.trim();
    return {
      sound: Number(document.getElementById('fxRange').value) > 0,
      volume: Number(document.getElementById('fxRange').value) / 100,
      glow: detail !== 'Performance',
      shake: shake !== 'Off',
    };
  }
  function syncOptions() {
    settings.vol = Number(document.getElementById('music').value) / 100;
    settings.music = settings.vol > 0;
    settings.fx = Number(document.getElementById('fxRange').value) > 0;
    Music.refresh();
    send('settings', gameOptions());
  }
  document.getElementById('music').addEventListener('input', syncOptions);
  document.getElementById('fxRange').addEventListener('input', syncOptions);
  document
    .getElementById('optionsModal')
    .addEventListener('click', () => setTimeout(syncOptions, 0));
  addEventListener(
    'pointerdown',
    () => {
      if (phase === 'idle') Music.start();
    },
    {
      passive: true,
    },
  );
  addEventListener('keydown', () => {
    if (phase === 'idle') Music.start();
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('button') && phase === 'idle') Music.tick();
  });
  document.addEventListener('visibilitychange', () => {
    Music.setSuspended(document.hidden || phase !== 'idle');
    if (document.hidden) send('pause');
  });
  function buildMap(id) {
    const T = window.THREE,
      spec = window.FN1TrackSpecs[id];
    const curve = new T.CatmullRomCurve3(
      spec.routePts.map((p) => new T.Vector3(p[0], p[2], p[1])),
      true,
      'centripetal',
    );
    const points = Array.from(
      {
        length: 240,
      },
      (_, i) => curve.getPointAt(i / 240),
    );
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    const scale = Math.min(210 / (maxX - minX), 160 / (maxZ - minZ)),
      cx = (maxX + minX) / 2,
      cz = (maxZ + minZ) / 2;
    const d =
      points
        .map(
          (p, i) =>
            `${i ? 'L' : 'M'}${(120 + (p.x - cx) * scale).toFixed(1)},${(95 + (p.z - cz) * scale).toFixed(1)}`,
        )
        .join(' ') + ' Z';
    for (const name of ['raceMiniShadow', 'raceMiniPath', 'raceMiniInner'])
      document.getElementById(name).setAttribute('d', d);
    activeMap = document.getElementById('raceMiniPath');
  }
  function updateTelemetry(t) {
    phase = t.phase;
    root.classList.toggle('racing', !['menu', 'results'].includes(phase));
    root.classList.toggle('paused', phase === 'paused');
    document.getElementById('pauseOverlay').setAttribute('aria-hidden', String(phase !== 'paused'));
    root.style.setProperty('--integrity', clamp(t.integrity, 0, 100) + '%');
    text('raceHudLapCurrent', t.lap);
    text('raceHudLapTotal', t.laps);
    text('racePosition', t.rank);
    text('raceFieldSize', t.field);
    text('raceTime', t.time);
    text('raceSpeed', t.speed);
    text('raceIntegrity', Math.round(t.integrity));
    text(
      'raceIntegrityState',
      t.integrity > 65 ? 'Stable' : t.integrity > 30 ? 'Damaged' : 'Critical',
    );
    text('raceCleanLap', t.clean ? 'Clean Lap' : '');
    text('raceTurboCount', t.turbo);
    text('raceCameraMode', ['chase', 'close chase', 'cockpit'][t.camera] || 'chase');
    const pips = document.getElementById('raceTurboPips');
    const count = Math.max(3, t.turbo);
    while (pips.children.length < count) pips.appendChild(document.createElement('i'));
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < t.turbo));
    text('pauseCircuit', config.trackName);
    text('pausePilot', config.racerName);
    text('pauseLap', t.lap + '/' + t.laps);
    text('pausePosition', 'P' + t.rank + '/' + t.field);
    if (activeMap && t.ships) {
      const svgNS = 'http://www.w3.org/2000/svg',
        markers = document.getElementById('raceMiniMarkers');
      while (markers.children.length < t.ships.length) {
        const circle = document.createElementNS(svgNS, 'circle');
        markers.appendChild(circle);
      }
      const length = activeMap.getTotalLength();
      t.ships.forEach((s, i) => {
        const pos = activeMap.getPointAtLength(s.progress * length),
          circle = markers.children[i];
        circle.setAttribute('cx', pos.x);
        circle.setAttribute('cy', pos.y);
        circle.setAttribute('r', s.player ? 4.5 : 3);
        circle.setAttribute('class', s.player ? 'mini-player-core' : 'mini-ai');
      });
    }
    if (phase === 'paused' && !document.getElementById('optionsModal').classList.contains('open')) {
      if (document.activeElement === frame)
        document.getElementById('pauseContinue').focus({
          preventScroll: true,
        });
    }
  }
  function stop() {
    if (parent !== window) parent.postMessage({ type: 'hoverline:race-ended' }, location.origin);
    const oldFrame = frame;
    frame = null;
    pendingCalibrationId = null;
    phase = 'idle';
    root.classList.remove('racing', 'paused', 'hud-preview');
    if (oldFrame) {
      try {
        oldFrame.contentWindow?.HoverlineDispose?.();
      } catch (e) {}
      oldFrame.src = 'about:blank';
      oldFrame.remove();
    }
    Music.setSuspended(document.hidden);
    Music.refresh();
  }
  function startIntro(c) {
    stop();
    config = c;
    phase = 'intro';
    root.style.setProperty('--race-accent', c.racerColor || '#55e6ff');
    buildMap(c.track);
    const params = {
      start: true,
      embeddedFM1: true,
      gestureRequired: true,
      pilot: pilots.indexOf(c.racer),
      circuit: c.track === 'boreal' ? 1 : 0,
      diff:
        {
          Rookie: 0,
          Standard: 1,
          Expert: 2,
          Legend: 2,
        }[c.difficulty] ?? 1,
      laps: 3,
      career: window.HoverlineProfile.data,
      opts: gameOptions(),
    };
    launchParams = params;
    window.__hoverlineLastLaunch = {
      ...params,
      racer: c.racer,
      track: c.track,
    };
    frame = document.createElement('iframe');
    frame.id = 'hoverlineGame';
    frame.title = 'Hoverline race';
    frame.allow = 'autoplay';
    mount.replaceChildren(frame);
    frame.addEventListener(
      'load',
      () => {
        frame?.focus();
        frame?.contentWindow?.focus();
      },
      {
        once: true,
      },
    );
    frame.src = new URL('race.html', document.baseURI).href;
    Music.confirm();
    Music.fadeOut(0.15);
    Music.setSuspended(true);
    config.onRaceStart?.();
  }
  addEventListener('message', (e) => {
    if (e.source === parent && e.origin === location.origin) {
      if (e.data?.type === 'hoverline:workspace-visibility') {
        window.__hoverlineWorkspaceActive = e.data.active === true;
        if (!e.data.active) send('pause');
      }
      if (
        e.data?.type === 'hoverline:calibration-complete' &&
        e.data.requestId === pendingCalibrationId
      )
        frame?.contentWindow?.postMessage(e.data, location.origin);
      if (
        e.data?.type === 'hoverline:calibration-cancelled' &&
        e.data.requestId === pendingCalibrationId
      ) {
        const cb = config?.onContinue;
        stop();
        cb?.();
      }
      return;
    }
    if (!frame || e.source !== frame.contentWindow || !e.data) return;
    if (e.origin !== location.origin) return;
    if (e.data.type === 'hoverline:calibration-required') {
      pendingCalibrationId = e.data.requestId;
      if (parent !== window) parent.postMessage(e.data, location.origin);
      return;
    }
    if (e.data.type === 'hoverline:ready') {
      frame.contentWindow.postMessage(
        {
          type: 'hoverline:launch',
          params: launchParams,
        },
        location.origin,
      );
      return;
    }
    if (e.data.type === 'hoverline:telemetry') {
      updateTelemetry(e.data.data);
      if (parent !== window)
        parent.postMessage(
          { type: 'hoverline:race-telemetry', data: e.data.data },
          location.origin,
        );
    }
    if (e.data.type === 'hoverline:return') {
      const cb = e.data.setup ? config?.onContinue : config?.onMainMenu;
      stop();
      cb?.();
    }
  });
  document.getElementById('pauseContinue').addEventListener('click', () => {
    send('resume');
    frame?.focus();
    frame?.contentWindow?.focus();
  });
  document.getElementById('pauseRestart').addEventListener('click', () => {
    send('restart');
    frame?.focus();
    frame?.contentWindow?.focus();
  });
  document.getElementById('pauseMainMenu').addEventListener('click', () => {
    const cb = config?.onMainMenu;
    stop();
    cb?.();
  });
  document
    .getElementById('pauseSettings')
    .addEventListener('click', () => document.getElementById('openOptions').click());
  document
    .querySelectorAll(
      '#raceIntro .race-titleblock,#raceIntro .race-controls,#raceIntro .race-system,#raceIntro .race-skip,#raceIntro .race-countdown',
    )
    .forEach((e) => (e.hidden = true));
  window.FN1Race = {
    startIntro,
    stop,
    control: send,
    goSetup() {
      const cb = config?.onContinue;
      stop();
      cb?.();
    },
    goMenu() {
      const cb = config?.onMainMenu;
      stop();
      cb?.();
    },
    skip() {
      send('skip');
    },
    pause() {
      send('pause');
    },
    resume() {
      send('resume');
    },
    togglePause() {
      send('togglePause');
    },
    restart() {
      send('restart');
    },
    get phase() {
      return phase;
    },
  };
})();
