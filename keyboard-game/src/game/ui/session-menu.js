/* Session selection and legacy standalone race controls.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeSessionMenu(runtime) {
  /* =====================================================================
     6. MENU
     ===================================================================== */
  runtime.Menu = {
    save() {
      const state = {
        circuit: runtime.S.circuit,
        pilot: runtime.S.pilot,
        diff: runtime.S.diff,
        laps: runtime.S.laps,
      };
      runtime.store.set('sel', state);
      try {
        parent.postMessage(
          {
            type: 'hoverline:state',
            state,
          },
          '*',
        );
      } catch (e) {}
    },
    controlsHTML() {
      const k = (a) => a.map((x) => '<kbd>' + x + '</kbd>').join('');
      const rows = runtime.coarse
        ? [
            [['Left', 'Right'], 'Steer', 'hold the buttons'],
            [['Auto'], 'Accelerate', 'happens on its own'],
            [['Brake'], 'Brake', 'hold to slow down'],
            [['Drift'], 'Drift', 'hold in a corner, release to boost'],
            [['Turbo'], 'Turbo', 'tap; uses one charge'],
            [['Pause'], 'Pause', 'next to the timer'],
          ]
        : [
            [['A', 'D'], 'Steer', 'arrow keys also work'],
            [['W'], 'Accelerate', 'or the up arrow'],
            [['S'], 'Brake', 'or the down arrow'],
            [['Shift'], 'Drift', 'or X, or brake + steer at speed'],
            [['Space'], 'Turbo', 'uses one charge'],
            [['C'], 'Camera', 'chase, close, cockpit'],
            [['R'], 'Reset', 'back on track, costs 12%'],
            [['Esc'], 'Pause', 'or P'],
          ];
      const tips = [];
      if (!runtime.coarse)
        tips.push(
          '<b>Launch:</b> hold accelerate during the lights and keep the rev bar in the green.',
        );
      tips.push(
        '<b>Drift:</b> hold it through a corner, then release. Longer slides give bigger boosts.',
      );
      tips.push('<b>Overboost:</b> hit a speed pad while turbo is active.');
      tips.push('<b>Slipstream:</b> follow a rival to fill the meter, then pull out to slingshot.');
      tips.push('<b>Combo:</b> ram different rivals while boosting. A ×4 earns a turbo charge.');
      tips.push('<b>Hazards:</b> orange barriers block you. Slick patches cut your grip.');
      return (
        '<ul class="ctl">' +
        rows
          .map(
            (r) =>
              '<li><span class="keys">' +
              k(r[0]) +
              '</span><span>' +
              r[1] +
              '<small>' +
              r[2] +
              '</small></span></li>',
          )
          .join('') +
        '</ul><ul class="tips">' +
        tips.map((t) => '<li>' + t + '</li>').join('') +
        '</ul>'
      );
    },
    pilotDetail(p) {
      const pc = (v) => runtime.clamp((v - 0.8) / 0.4, 0.1, 1);
      const row = (label, v) =>
        '<div class="stat"><span>' +
        label +
        '</span><div class="sbar"><b style="--w:' +
        Math.round(pc(v) * 100) +
        '%"></b></div><em>' +
        Math.round(pc(v) * 10) +
        '</em></div>';
      return (
        '<div class="pdetail" style="--c:' +
        runtime.hexCss(p.color) +
        '"><div class="pname">' +
        p.name +
        '</div><div class="ptag">' +
        p.tag +
        '</div>' +
        row('Acceleration', p.accel) +
        row('Top speed', p.top) +
        row('Grip', p.grip) +
        '</div>'
      );
    },
    build() {
      runtime.$('mCircuits').innerHTML = runtime.CIRCUITS.map(
        (c, i) =>
          '<button class="choice" data-c="' +
          i +
          '" style="--a:' +
          c.accent +
          '"><b>' +
          c.name +
          '</b><span>' +
          c.blurb +
          '</span></button>',
      ).join('');
      runtime.$('mPilots').innerHTML = runtime.PILOTS.map(
        (p, i) =>
          '<button class="chip" data-p="' +
          i +
          '" aria-label="' +
          p.name +
          '" style="--c:' +
          runtime.hexCss(p.color) +
          '"><i></i><span>' +
          p.name.split(' ')[0] +
          '</span></button>',
      ).join('');
      runtime.$('mDiff').innerHTML = runtime.DIFFS.map(
        (d, i) => '<button data-d="' + i + '">' + d.name + '</button>',
      ).join('');
      runtime.$('mLaps').innerHTML = runtime.LAP_OPTS.map(
        (n) => '<button data-l="' + n + '">' + n + '</button>',
      ).join('');
      runtime.$('menuControls').innerHTML = runtime.$('pauseControls').innerHTML =
        this.controlsHTML();
      runtime.$('menu').addEventListener('click', (e) => this.click(e));
      runtime.$('btnStart').addEventListener('click', () => runtime.Race.begin());
      runtime.$('rAgain').addEventListener('click', () => runtime.Race.begin());
      runtime.$('rMenu').addEventListener('click', () => this.open());
      runtime.$('pMenu').addEventListener('click', () => this.open());
      runtime.$('pRestart').addEventListener('click', () => runtime.Race.begin());
      runtime.$('pResume').addEventListener('click', () => runtime.Game.togglePause());
      this.refresh();
    },
    refresh() {
      document.querySelectorAll('[data-c]').forEach((b) => {
        const on = +b.dataset.c === runtime.S.circuit;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-p]').forEach((b) => {
        const on = +b.dataset.p === runtime.S.pilot;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-d]').forEach((b) => {
        const on = +b.dataset.d === runtime.S.diff;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('[data-l]').forEach((b) => {
        const on = +b.dataset.l === runtime.S.laps;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      document.querySelectorAll('.tog').forEach((b) => {
        const on = !!runtime.S.opts[b.dataset.o];
        b.classList.toggle('on', on);
        b.textContent = b.dataset.label + ' ' + (on ? 'on' : 'off');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      runtime.$('mPilotDetail').innerHTML = this.pilotDetail(runtime.PILOTS[runtime.S.pilot]);
      const c = runtime.CIRCUITS[runtime.S.circuit],
        br = runtime.store.get('race:' + c.id + ':' + runtime.S.diff + ':' + runtime.S.laps, null),
        bl = runtime.store.get('lap:' + c.id, null);
      runtime.$('mRecords').innerHTML =
        'Best race: <b>' +
        (br === null ? 'none yet' : runtime.fmt(br)) +
        '</b> &nbsp; Best lap: <b>' +
        (bl === null ? 'none yet' : runtime.fmt(bl)) +
        '</b>';
    },
    click(e) {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.c !== undefined) {
        const i = +b.dataset.c;
        if (i !== runtime.S.circuit) {
          runtime.S.circuit = i;
          runtime.buildWorld(i);
          runtime.HUD.buildMinimap();
          runtime.setupRace();
        }
      } else if (b.dataset.p !== undefined) {
        runtime.S.pilot = +b.dataset.p;
        runtime.setupRace();
      } else if (b.dataset.d !== undefined) {
        runtime.S.diff = +b.dataset.d;
        runtime.setupRace();
      } else if (b.dataset.l !== undefined) runtime.S.laps = +b.dataset.l;
      else if (b.dataset.o) {
        runtime.S.opts[b.dataset.o] = !runtime.S.opts[b.dataset.o];
        runtime.store.set('opts', runtime.S.opts);
        try {
          parent.postMessage(
            {
              type: 'hoverline:settings',
              opts: runtime.S.opts,
            },
            '*',
          );
        } catch (e) {}
        if (b.dataset.o === 'glow') runtime.setupComposer();
        if (b.dataset.o === 'sound' && !runtime.S.opts.sound) runtime.sfx.engine(0, false);
      }
      this.save();
      this.refresh();
    },
    open() {
      runtime.G.phase = 'menu';
      runtime.G.timeScale = 1;
      ['hud', 'touch', 'pause', 'results'].forEach((i) => runtime.show(i, false));
      runtime.show('menu', true);
      runtime.HUD.reset();
      runtime.setupRace();
      this.refresh();
      this.save();
      runtime.sfx.engine(0, false);
    },
  };
}
