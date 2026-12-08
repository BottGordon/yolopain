(() => {
  'use strict';
  const D = window.HoverlineFeatures,
    P = window.HoverlineProfile,
    U = window.HoverlineUI,
    $ = (id) => document.getElementById(id);
  const cap = (s) => s[0].toUpperCase() + s.slice(1),
    fmt = (t) => {
      const n = Math.max(0, Number(t) || 0);
      return Math.floor(n / 60) + ':' + (n % 60).toFixed(2).padStart(5, '0');
    };
  let garagePilot = U.state.racer,
    returnTo = 'landing',
    lastScreen = 'landing',
    garage = null,
    toastTimer;
  const frame = () => $('hoverlineGame');
  function control(action) {
    window.FN1Race.control(action);
    if (!['watchReplay', 'skipReplay'].includes(action)) {
      frame()?.focus();
      frame()?.contentWindow?.focus();
    }
  }
  function toast(text, kind = 'info', duration = 2200) {
    const box = $('featureToast');
    clearTimeout(toastTimer);
    box.textContent = text;
    box.className = 'feature-toast show ' + kind;
    toastTimer = setTimeout(() => box.classList.remove('show'), duration);
  }
  function renderPilot(id) {
    const a = D.abilities[id],
      r = D.rivals[id];
    $('pilotAbilityName').textContent = 'Q // ' + a.name;
    $('pilotAbilityDetail').textContent =
      a.short + ' · ' + a.duration + 's active · ' + a.cooldown + 's recharge';
    $('pilotAbilityDetail').title = a.text + ' Rival style: ' + r.text;
  }
  function renderChallenges() {
    const s = P.data.stats;
    $('careerSummary').innerHTML = [
      ['Races', s.races],
      ['Wins', s.wins],
      ['Podiums', s.podiums],
      ['Clean laps', s.cleanLaps],
      ['Top speed', Math.round(s.topSpeed) + ' km/h'],
    ]
      .map(([l, n]) => '<div><b>' + n + '</b><span>' + l + '</span></div>')
      .join('');
    $('challengeCount').textContent =
      D.challenges.filter((c) => P.data.done[c.id]).length + ' / 8 completed';
    $('progressStorage').textContent = P.persistent
      ? 'Progress saved in this browser'
      : 'Session progress · browser storage unavailable';
    $('challengeCards').innerHTML = D.challenges
      .map((c, i) => {
        const n = Math.min(c.goal, P.value(c)),
          done = P.data.done[c.id];
        return (
          '<article class="challenge-card ' +
          (done ? 'done' : '') +
          '"><header><span>' +
          String(i + 1).padStart(2, '0') +
          ' // CHALLENGE</span><span>' +
          (done ? 'COMPLETE ✓' : n + ' / ' + c.goal) +
          '</span></header><h3>' +
          c.name +
          '</h3><p>' +
          c.text +
          '</p><div class="challenge-track"><i style="width:' +
          (n / c.goal) * 100 +
          '%"></i></div><footer><span>↗ ' +
          c.reward +
          '</span><span>' +
          (done ? 'Unlocked' : 'Cosmetic reward') +
          '</span></footer></article>'
        );
      })
      .join('');
  }
  function renderSetup() {
    $('enableGhost').checked = P.data.settings.ghost;
    $('enableEvents').checked = P.data.settings.events;
    const diff = { Rookie: 0, Standard: 1, Legend: 2 }[U.state.difficulty] ?? 1,
      g = P.data.ghosts[P.ghostKey(U.state.track, diff)];
    $('setupGhostInfo').textContent = g
      ? 'Best lap ' + fmt(g.time) + ' · ' + cap(g.pilot) + ' ghost ready'
      : 'Your first complete lap records a personal-best ghost.';
  }
  const unlocked = (p) => !p.unlock || P.data.done[p.unlock];
  function renderGarage() {
    const load = P.loadout(garagePilot),
      base = window.HoverlineFleet.profiles[garagePilot];
    $('garagePilots').innerHTML = D.ids
      .map(
        (id) =>
          '<button data-garage-pilot="' +
          id +
          '" class="' +
          (id === garagePilot ? 'active' : '') +
          '" aria-pressed="' +
          (id === garagePilot) +
          '">' +
          cap(id) +
          '</button>',
      )
      .join('');
    $('garagePilotName').textContent = cap(garagePilot);
    $('garageChassis').textContent = base.style + ' chassis';
    $('garageNumberCaption').textContent = String(load.number).padStart(2, '0');
    $('shipNumber').value = load.number;
    $('garageVoice').textContent = D.engines[garagePilot].name;
    for (const [kind, list, el] of [
      ['paint', D.paints, 'paintChoices'],
      ['trail', D.trails, 'trailChoices'],
    ])
      $(el).innerHTML = list
        .map(
          (p) =>
            '<button class="swatch ' +
            (load[kind] === p.id ? 'active ' : '') +
            (!unlocked(p) ? 'locked' : '') +
            '" data-kind="' +
            kind +
            '" data-value="' +
            p.id +
            '" style="--swatch:' +
            (p.color || '#738ba5') +
            '" title="' +
            p.name +
            (!unlocked(p) ? ' · ' + D.challenges.find((c) => c.id === p.unlock).text : '') +
            '" aria-label="' +
            p.name +
            (!unlocked(p) ? ' (locked)' : '') +
            '" aria-pressed="' +
            (load[kind] === p.id) +
            '"></button>',
        )
        .join('');
    $('effectChoices').innerHTML = D.effects
      .map(
        (p) =>
          '<button class="effect-choice ' +
          (load.effect === p.id ? 'active ' : '') +
          (!unlocked(p) ? 'locked' : '') +
          '" data-kind="effect" data-value="' +
          p.id +
          '" title="' +
          p.text +
          '" aria-pressed="' +
          (load.effect === p.id) +
          '">' +
          p.name +
          (!unlocked(p) ? ' ◇' : '') +
          '</button>',
      )
      .join('');
    if (!garage) createGarage();
    garage.setPilot(garagePilot);
  }
  function createGarage() {
    const T = window.THREE,
      mount = $('garageViewport');
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    } catch (e) {
      mount.textContent = 'Ship preview unavailable. Your saved livery still applies in races.';
      garage = { setPilot() {} };
      return;
    }
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    mount.appendChild(renderer.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(39, 1, 0.1, 100);
    camera.position.set(7.8, 5.4, 11);
    camera.lookAt(0, 0, 0);
    scene.add(new T.HemisphereLight(0xd6eaff, 0x14192a, 0.65));
    const key = new T.DirectionalLight(0xffffff, 1.3);
    key.position.set(4, 7, -2);
    scene.add(key);
    const rim = new T.DirectionalLight(0x65f3ff, 0.6);
    rim.position.set(-5, 1, 4);
    scene.add(rim);
    const disk = new T.Mesh(
      new T.CylinderGeometry(4.4, 4.6, 0.12, 64),
      new T.MeshStandardMaterial({
        color: new T.Color(0x183046).convertSRGBToLinear(),
        metalness: 0.6,
        roughness: 0.5,
      }),
    );
    disk.position.y = -0.9;
    scene.add(disk);
    const halo = new T.Mesh(
      new T.TorusGeometry(4.35, 0.025, 5, 80).rotateX(Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x4bc7d8 }),
    );
    halo.position.y = -0.82;
    scene.add(halo);
    let ship = null,
      plumes = [],
      angle = 0.6,
      drag = false,
      lastX = 0;
    function clear() {
      if (!ship) return;
      scene.remove(ship);
      ship.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) {
          o.material.map?.dispose();
          o.material.dispose();
        }
      });
    }
    const resize = () => {
      const w = mount.clientWidth || 1,
        h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(mount);
    resize();
    garage = {
      setPilot(id) {
        clear();
        ship = window.HoverlineFleet.create(id);
        plumes = [];
        const load = P.loadout(id),
          tr = D.trails.find((t) => t.id === load.trail),
          color = tr?.color || window.HoverlineFleet.profiles[id].glow;
        for (const a of ship.userData.enginePositions || []) {
          const p = new T.Mesh(
            new T.ConeGeometry(0.17, 2.8, 8, 1, true).rotateX(Math.PI / 2),
            new T.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.55,
              blending: T.AdditiveBlending,
              depthWrite: false,
            }),
          );
          p.position.set(a[0], a[1], a[2] + 1.4);
          p.userData.baseZ = a[2];
          ship.add(p);
          plumes.push(p);
        }
        scene.add(ship);
      },
    };
    mount.addEventListener('pointerdown', (e) => {
      drag = true;
      lastX = e.clientX;
      mount.setPointerCapture(e.pointerId);
    });
    mount.addEventListener('pointermove', (e) => {
      if (drag) {
        angle += (e.clientX - lastX) * 0.012;
        lastX = e.clientX;
      }
    });
    mount.addEventListener('pointerup', () => (drag = false));
    mount.addEventListener('pointercancel', () => (drag = false));
    function draw(time) {
      requestAnimationFrame(draw);
      if ($('app').dataset.screen !== 'garage' || !ship) return;
      const t = time / 1000,
        l = P.loadout(garagePilot);
      ship.rotation.y = angle;
      ship.position.y = Math.sin(t * 1.5) * 0.045;
      for (const p of plumes) {
        const length = l.effect === 'ribbon' ? 1.5 : 1 + 0.15 * Math.sin(t * 7);
        p.scale.z = length;
        p.position.z = p.userData.baseZ + 1.4 * length;
        if (l.effect === 'prism') p.material.color.setHSL((t * 0.15) % 1, 1, 0.6);
      }
      renderer.render(scene, camera);
    }
    requestAnimationFrame(draw);
  }
  function openGarage() {
    returnTo = lastScreen;
    garagePilot = U.state.racer;
    U.show('garage');
  }
  $('openGarageFromPilot').addEventListener('click', openGarage);
  $('welcomeGarage').addEventListener('click', openGarage);
  $('garageBack').addEventListener('click', () => U.show(returnTo));
  $('garageDone').addEventListener('click', () => {
    U.selectRacer(garagePilot);
    U.show(returnTo === 'landing' ? 'difficulty' : 'racers');
  });
  $('garagePilots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-garage-pilot]');
    if (b) {
      garagePilot = b.dataset.garagePilot;
      U.selectRacer(garagePilot);
      renderGarage();
    }
  });
  $('garage').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    const kind = b.dataset.kind,
      list = kind === 'paint' ? D.paints : kind === 'trail' ? D.trails : D.effects,
      p = list.find((p) => p.id === b.dataset.value);
    if (!unlocked(p)) {
      $('garageLockHint').textContent =
        'Unlock ' + p.name + ': ' + D.challenges.find((c) => c.id === p.unlock).text;
      return;
    }
    P.setLoadout(garagePilot, { [kind]: p.id });
    $('garageLockHint').textContent =
      p.name + ' equipped. The same finish is applied in your next race.';
    renderGarage();
    window.FN1RacerShip.setPilot(garagePilot);
  });
  $('shipNumber').addEventListener('change', () => {
    P.setLoadout(garagePilot, { number: Number($('shipNumber').value) });
    renderGarage();
    window.FN1RacerShip.setPilot(garagePilot);
  });
  let sampleContext = null;
  $('previewEngine').addEventListener('click', async () => {
    if (sampleContext) {
      await sampleContext.close().catch(() => {});
      sampleContext = null;
    }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = (sampleContext = new C());
    await c.resume();
    const e = D.engines[garagePilot],
      g = c.createGain(),
      filter = c.createBiquadFilter(),
      now = c.currentTime,
      volume = Number($('fxRange').value) / 100;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.07 * volume, now + 0.15);
    g.gain.setValueAtTime(0.07 * volume, now + 1.1);
    g.gain.linearRampToValueAtTime(0, now + 1.6);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.linearRampToValueAtTime(e.filter, now + 1.2);
    filter.Q.value = e.q;
    filter.connect(g);
    g.connect(c.destination);
    [e.a, e.b].forEach((type, i) => {
      const o = c.createOscillator();
      o.type = type;
      const ratio = i ? e.ratio : 1;
      o.frequency.setValueAtTime(e.base * ratio, now);
      o.frequency.exponentialRampToValueAtTime((e.base + e.range) * ratio, now + 1.1);
      o.connect(filter);
      o.start();
      o.stop(now + 1.65);
    });
    setTimeout(() => {
      if (sampleContext === c) {
        c.close().catch(() => {});
        sampleContext = null;
      }
    }, 1800);
  });
  $('enableGhost').addEventListener('change', (e) => P.setSetting('ghost', e.target.checked));
  $('enableEvents').addEventListener('change', (e) => P.setSetting('events', e.target.checked));
  document.addEventListener('click', (e) => {
    if (e.target.closest('.track-card,.choice')) setTimeout(renderSetup, 0);
  });
  $('useAbility').addEventListener('click', () => control('ability'));
  $('skipFinishReplay').addEventListener('click', () => control('skipReplay'));
  $('watchFinishReplay').addEventListener('click', () => {
    $('careerResults').hidden = true;
    control('watchReplay');
  });
  $('debriefObjectiveHelp').addEventListener('click', () => {
    const button = $('debriefObjectiveHelp'),
      detail = $('debriefObjectiveDetail'),
      expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!expanded));
    detail.hidden = expanded;
  });
  $('raceAgain').addEventListener('click', () => {
    resetFinish();
    control('restart');
  });
  $('nextRace').addEventListener('click', () => {
    resetFinish();
    window.FN1Race.goSetup();
  });
  $('debriefMenu').addEventListener('click', () => {
    resetFinish();
    window.FN1Race.goMenu();
  });
  function resetFinish() {
    $('replayHud').hidden = true;
    $('careerResults').hidden = true;
    $('raceIntro').dataset.featurePhase = 'intro';
    $('featureToast').classList.remove('show');
  }
  function result(r) {
    $('raceIntro').dataset.featurePhase = 'results';
    $('careerResults').hidden = false;
    $('replayHud').hidden = true;
    $('debriefCircuit').textContent = r.track + ' // ' + r.difficulty + ' // 3 laps';
    $('debriefTitle').textContent =
      r.rank === 1 ? 'On top of the world.' : r.rank <= 3 ? 'On the podium.' : 'Race complete.';
    $('debriefRank').textContent = String(r.rank).padStart(2, '0');
    $('debriefTime').textContent =
      fmt(r.time) +
      (r.pb ? ' · New race record' : '') +
      (r.photoGap !== null && r.photoGap < 0.25
        ? ' · Photo finish ' + r.photoGap.toFixed(3) + 's'
        : '');
    const winner = r.rows.find((x) => !x.dnf)?.time || 0;
    $('debriefStandings').innerHTML = r.rows
      .map(
        (row) =>
          '<li class="' +
          (row.player ? 'me' : '') +
          '" style="--pilot-color:' +
          row.color +
          '"><b>' +
          row.rank +
          '</b><i></i><span>' +
          row.name +
          ' <small>' +
          (row.player ? 'YOU' : D.rivals[row.id].name) +
          '</small></span><em>' +
          (row.dnf
            ? 'DNF'
            : row.rank === 1
              ? fmt(row.time)
              : '+' + (row.time - winner).toFixed(2)) +
          '</em></li>',
      )
      .join('');
    $('debriefStats').innerHTML = [
      ['Best lap', fmt(r.best)],
      ['Top speed', Math.round(r.stats.top * 3.6) + ' km/h'],
      ['Drift boosts', r.stats.drifts],
      ['Abilities used', r.stats.abilities || 0],
      ['Clean laps', r.stats.clean],
      ['Impacts', r.stats.hits],
    ]
      .map(([l, n]) => '<div><b>' + n + '</b><small>' + l + '</small></div>')
      .join('');
    const objectiveProgress = D.challenges.map((c) => {
      const current = Math.min(c.goal, P.value(c)),
        ratio = current / c.goal;
      return { c, current, ratio };
    });
    const objectivePercent = Math.round(
      (objectiveProgress.reduce((sum, item) => sum + item.ratio, 0) /
        objectiveProgress.length) *
        100,
    );
    $('debriefObjectivePercent').textContent = objectivePercent + '%';
    $('debriefObjectiveFill').style.width = objectivePercent + '%';
    $('debriefObjectiveDetail').innerHTML = `
      <div class="sop-answer">
        <h3>SOP 1: Palm and Finger Localization</h3>
        <p>The paper proposes a differentiable coordinate loss that gives palm and fingertip landmarks separate weights. The current preview does not train this loss. Its separate output smoothing is a temporary downstream control and does not change learned localization accuracy.</p>
        <p><b>Evaluation:</b> compare palm and fingertip coordinate error separately on independently reviewed visible landmarks. Report misses and response delay alongside accuracy.</p>
      </div>
      <div class="sop-answer">
        <h3>SOP 2: Small Visible Fingertips</h3>
        <p>The paper proposes adding a stride-4 P2 feature path to improve spatial detail for small fingertip targets. The current crop refinement is only a prototype comparison; it is not a P2 model change and does not establish improved YOLOv26 detection.</p>
        <p><b>Evaluation:</b> measure fingertip error and missed detections for small but visible hands, and report added computation.</p>
      </div>
      <div class="sop-answer">
        <h3>SOP 3: Occlusion and Self-Occlusion</h3>
        <p>The paper proposes training-time synthetic occlusion, supervision for reliable occluded landmarks, and 2D bone-vector supervision. The preview’s short coordinate hold repeats a recent estimate; it cannot recover a hidden finger or prove that an estimate is correct.</p>
        <p><b>Evaluation:</b> test visible and occluded landmarks separately, report missing points and reacquisition, and avoid treating held estimates as observed predictions.</p>
      </div>
      <div class="sop-answer">
        <h3>Trained YOLOv26 Model: Intended System</h3>
        <p>The completed racing game is designed to receive palm and finger coordinates from a trained YOLOv26-Pose model. A temporary provider supplies this preview until the trained model is connected; preview output, model metadata, and measurements must not be presented as YOLOv26 results.</p>
      </div>
      <div class="sop-answer">
        <h3>Current Implementation Status</h3>
        <ul>
          <li>The game and frontend are available as the target Trained YOLOv26 Model system.</li>
          <li>A temporary provider supplies landmarks so the gameplay and interface can be demonstrated.</li>
          <li>The proposed weighted coordinate loss, stride-4 P2 path, and occlusion-training changes are not implemented in the current preview.</li>
          <li>YOLOv26 model-level conclusions require a compatible trained checkpoint and controlled tests using that checkpoint.</li>
        </ul>
      </div>`;
    $('debriefObjectiveHelp').setAttribute('aria-expanded', 'false');
    $('debriefObjectiveDetail').hidden = true;
    $('debriefUnlocks').textContent = r.unlocks.length
      ? 'UNLOCKED // ' +
        r.unlocks.map((id) => D.challenges.find((c) => c.id === id).reward).join(' · ')
      : 'Keep racing to earn more paints, trails and effects.';
    setTimeout(() => $('raceAgain').focus({ preventScroll: true }), 100);
  }
  addEventListener('message', (e) => {
    if (!frame() || e.source !== frame().contentWindow || !e.data) return;
    const m = e.data;
    if (m.type === 'hoverline:career') P.adopt(m.data);
    if (m.type === 'hoverline:unlocks')
      toast(
        'Unlocked // ' +
          m.ids.map((id) => D.challenges.find((c) => c.id === id)?.reward).join(' · '),
        'unlock',
        3800,
      );
    if (m.type === 'hoverline:toast') toast(m.text, m.kind);
    if (m.type === 'hoverline:extras') {
      const t = m.data,
        a = t.ability,
        g = t.ghost,
        phase = t.phase;
      $('raceIntro').dataset.featurePhase = phase;
      $('abilityName').textContent = a.name;
      $('abilityState').textContent =
        a.active > 0
          ? 'Active · ' + a.active.toFixed(1) + 's'
          : a.cooldown > 0
            ? 'Recharging · ' + Math.ceil(a.cooldown) + 's'
            : 'Ready';
      $('useAbility').classList.toggle('active', a.active > 0);
      $('useAbility').classList.toggle('recharging', a.cooldown > 0 && a.active <= 0);
      $('useAbility').disabled = phase !== 'racing';
      $('useAbility').style.borderColor = a.active > 0 ? a.color : '';
      // The total cooldown is part of the pilot's definition, rather than a frame-dependent timer.
      $('abilityFill').style.width =
        (a.active > 0
          ? a.active / a.duration
          : Math.max(0, 1 - a.cooldown / D.abilities[U.state.racer].cooldown)) *
          100 +
        '%';
      $('liveEvent').textContent = t.event;
      $('ghostStatus').textContent = !g.enabled
        ? 'Best-lap ghost off'
        : !g.exists
          ? 'Complete a lap to record your ghost.'
          : g.delta === null
            ? 'PB ' + fmt(g.time) + ' · ' + cap(g.pilot)
            : 'PB ' + fmt(g.time) + ' // ' + (g.delta >= 0 ? '+' : '') + g.delta.toFixed(2) + 's';
      $('ghostStatus').classList.toggle('ahead', g.delta !== null && g.delta < 0);
      $('ghostStatus').classList.toggle('behind', g.delta !== null && g.delta > 0);
    }
    if (m.type === 'hoverline:replay') {
      $('replayHud').hidden = !m.show;
      if (m.show) {
        $('careerResults').hidden = true;
        $('featureToast').classList.remove('show');
        $('raceIntro').dataset.featurePhase = 'replay';
        $('replayLabel').textContent =
          m.photo !== null && m.photo < 0.25 ? 'Photo finish' : 'Finish replay';
      }
    }
    if (m.type === 'hoverline:replay-progress')
      $('replayProgress').style.width = m.progress * 100 + '%';
    if (m.type === 'hoverline:finish') result(m.data);
    if (m.type === 'hoverline:finish-reset') resetFinish();
  });
  window.HoverlineCareerUI = {
    screen(id) {
      lastScreen = id;
      if (id === 'garage') renderGarage();
      if (id === 'challenges') renderChallenges();
      if (id === 'tracks') renderSetup();
      if (id !== 'raceIntro' && id !== 'race') resetFinish();
      if (id !== 'garage' && sampleContext) {
        sampleContext.close().catch(() => {});
        sampleContext = null;
      }
    },
    pilot: renderPilot,
    closeGarage() {
      U.show(returnTo);
    },
  };
  addEventListener('hoverline:career-changed', () => {
    if ($('app').dataset.screen === 'challenges') renderChallenges();
  });
  renderPilot(U.state.racer);
  renderChallenges();
  renderSetup();
})();
