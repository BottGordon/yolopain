/* Race telemetry, warning messages and minimap drawing.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeHUD(runtime) {
  /* =====================================================================
     5. HUD
     ===================================================================== */
  runtime.fmt = function (t) {
    const tt = Math.max(0, Math.floor(t * 10)),
      m = Math.floor(tt / 600),
      s = Math.floor((tt % 600) / 10);
    return m + ':' + String(s).padStart(2, '0') + '.' + (tt % 10);
  };
  runtime.show = function (id, on) {
    runtime.$(id).classList.toggle('hidden', !on);
  };
  runtime.HUD = {
    mmBase: null,
    init() {
      const g = (id) => runtime.$(id);
      this.e = {
        pos: g('hPos'),
        of: g('hOf'),
        lap: g('hLap'),
        gap: g('hGap'),
        clean: g('hClean'),
        int: g('hInt'),
        intV: g('hIntV'),
        pips: g('hTurbo').children,
        time: g('hTime'),
        best: g('hBest'),
        speed: g('hSpeed'),
        boost: g('mBoost'),
        boostL: g('mBoostL'),
        boostV: g('mBoostV'),
        boostBar: g('mBoostBar'),
        drift: g('mDrift'),
        driftL: g('mDriftL'),
        driftV: g('mDriftV'),
        driftSeg: g('mDriftSeg').children,
        tow: g('mTow'),
        towL: g('mTowL'),
        towBar: g('mTowBar'),
        hazard: g('hazard'),
        hazardTxt: g('hazardTxt'),
        finish: g('hFinish'),
        pct: g('hLapPct'),
        raceBar: g('hRaceBar'),
        lights: g('lights'),
        lamps: g('lampRow'),
        rev: g('revBox'),
        revFill: g('revFill'),
        revTxt: g('lightTxt'),
        combo: g('combo'),
        hitfx: g('hitfx'),
        wreck: g('wreck'),
        wreckSub: g('wreckSub'),
        banner: g('banner'),
        status: g('hudStatus'),
        hint: g('hint'),
        hud: g('hud'),
      };
      this.mm = g('mm');
      this.mmc = this.mm.getContext('2d');
    },
    t(node, v) {
      if (node._t !== v) {
        node.textContent = v;
        node._t = v;
      }
    },
    reset() {
      const e = this.e;
      clearTimeout(this._bt);
      clearTimeout(this._pt);
      e.banner.className = '';
      e.hitfx.className = '';
      e.wreck.classList.remove('show');
      e.combo.className = '';
      e.combo.textContent = '';
      ['boost', 'drift', 'tow'].forEach((k) => e[k].classList.remove('on'));
      e.hazard.classList.remove('show');
      this._hzId = null;
      this._scId = null;
      this.lights(0, false);
      e.lights.classList.remove('show');
      e.hint.classList.remove('show');
    },
    banner(text, cls, ms) {
      const b = this.e.banner;
      b.className = '';
      void b.offsetWidth;
      b.textContent = text;
      b.style.animationDuration = (ms || 1400) + 'ms';
      b.className = 'show ' + (cls || '');
      clearTimeout(this._bt);
      this._bt = setTimeout(() => {
        b.className = '';
      }, ms || 1400);
    },
    popup(text, kind) {
      const h = this.e.hitfx;
      h.className = '';
      void h.offsetWidth;
      h.textContent = text;
      h.className = 'show ' + (kind || '');
      clearTimeout(this._pt);
      this._pt = setTimeout(() => {
        h.className = '';
      }, 1100);
    },
    hit(kind, amt) {
      if (amt >= 0.8)
        this.popup(
          ({
            wall: 'Wall',
            barrier: 'Barrier',
            crash: 'Crash',
            shunt: 'Crash',
            scrape: 'Scrape',
          }[kind] || 'Hit') +
            ' −' +
            Math.round(amt) +
            '%',
          'bad',
        );
      const c = this.e.status;
      c.classList.remove('hit');
      void c.offsetWidth;
      c.classList.add('hit');
    },
    combo(n) {
      const el = this.e.combo;
      el.className = '';
      void el.offsetWidth;
      if (n > 0) {
        el.textContent = '×' + n + ' combo';
        el.className = 'on';
      } else if (n < 0) {
        el.textContent = 'Chain broken';
        el.className = 'bad';
      } else el.textContent = '';
    },
    wreck(on) {
      this.e.wreck.classList.toggle('show', on);
    },
    lights(n, go) {
      const l = this.e.lamps.children;
      for (let i = 0; i < l.length; i++) l[i].classList.toggle('on', i < n);
      this.e.lamps.classList.toggle('go', !!go);
    },
    /* Static map layer: track, pads, hazards and the finish line. Progress and ships are drawn each frame. */
    buildMinimap() {
      const b = runtime.track.bounds,
        W = this.mm.width,
        pad = 18,
        sc = Math.min((W - pad * 2) / (b.maxx - b.minx), (W - pad * 2) / (b.maxz - b.minz));
      const ox = (W - (b.maxx - b.minx) * sc) / 2,
        oz = (W - (b.maxz - b.minz) * sc) / 2;
      const cv = document.createElement('canvas');
      cv.width = cv.height = W;
      this.mmBase = {
        sc,
        ox,
        oz,
        cv,
      };
      const c = runtime.CIRCUITS[runtime.S.circuit],
        g = cv.getContext('2d');
      const X = (p) => (p.x - b.minx) * sc + ox,
        Y = (p) => (p.z - b.minz) * sc + oz;
      const trace = (from, to) => {
        g.beginPath();
        for (let s = from, first = true; s <= to; s += runtime.track.ds * 2) {
          const p = runtime.track.pos[Math.floor(s / runtime.track.ds) % runtime.track.N];
          first ? g.moveTo(X(p), Y(p)) : g.lineTo(X(p), Y(p));
          first = false;
        }
      };
      g.lineJoin = 'round';
      g.lineCap = 'round';
      const bg = g.createRadialGradient(W / 2, W / 2, 10, W / 2, W / 2, W * 0.7);
      bg.addColorStop(0, 'rgba(8,14,28,.64)');
      bg.addColorStop(1, 'rgba(3,6,14,.22)');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, W);
      trace(0, runtime.track.L);
      g.closePath();
      g.lineWidth = 11;
      g.strokeStyle = 'rgba(0,0,0,.34)';
      g.stroke();
      g.shadowBlur = 10;
      g.shadowColor = c.accent;
      g.lineWidth = 7;
      g.strokeStyle = 'rgba(255,255,255,.12)';
      g.stroke();
      g.shadowBlur = 0;
      g.lineWidth = 2.4;
      g.strokeStyle = 'rgba(225,240,255,.56)';
      g.stroke();
      const at = (s) => runtime.sampleTrack(s, runtime.tmpA);
      for (const h of runtime.Hazards.list) {
        if (h.enabled === false) continue; // slicks as purple stretches, barriers as orange bars
        if (h.kind === 'slick') {
          trace(h.s - h.len / 2, h.s + h.len / 2);
          g.lineWidth = 6;
          g.strokeStyle = 'rgba(181,140,255,.95)';
          g.stroke();
        }
      }
      for (const h of runtime.Hazards.list) {
        if (h.enabled === false) continue;
        if (h.kind !== 'barrier') continue;
        const p = at(h.s).pos,
          nx = -runtime.tmpA.tan.z,
          nz = runtime.tmpA.tan.x,
          x = X(p),
          y = Y(p);
        g.beginPath();
        g.moveTo(x - nx * 6, y - nz * 6);
        g.lineTo(x + nx * 6, y + nz * 6);
        g.lineWidth = 4;
        g.strokeStyle = '#ff6a3c';
        g.stroke();
      }
      for (const pd of runtime.track.pads) {
        const p = at(pd.s).pos;
        g.beginPath();
        g.arc(X(p), Y(p), 2.4, 0, runtime.TAU);
        g.fillStyle = c.accent2;
        g.fill();
      }
      const p0 = at(0).pos,
        nx = -runtime.tmpA.tan.z,
        nz = runtime.tmpA.tan.x,
        fx = X(p0),
        fy = Y(p0); // finish line: chequered bar
      for (let i = 0; i < 6; i++) {
        const t = (i - 2.5) * 3.2;
        g.fillStyle = i % 2 ? '#111' : '#fff';
        g.fillRect(fx + nx * t - 2.2, fy + nz * t - 2.2, 4.4, 4.4);
      }
      this.mmBase.fin = {
        x: fx,
        y: fy,
      };
    },
    drawMinimap() {
      const m = this.mmBase;
      if (!m || !runtime.player) return;
      const b = runtime.track.bounds,
        W = this.mm.width,
        c = this.mmc,
        p = runtime.player,
        acc = runtime.CIRCUITS[runtime.S.circuit].accent;
      c.clearRect(0, 0, W, W);
      c.drawImage(m.cv, 0, 0);
      const X = (q) => (q.x - b.minx) * m.sc + m.ox,
        Y = (q) => (q.z - b.minz) * m.sc + m.oz;
      // distance covered on this lap, in the accent colour; what is left stays grey
      const sp = Math.max(0, ((p.dist % runtime.track.L) + runtime.track.L) % runtime.track.L),
        inLap = p.dist >= 0,
        done = inLap ? Math.min(runtime.track.N - 1, Math.floor(sp / runtime.track.ds)) : 0;
      if (done > 1) {
        c.beginPath();
        for (let i = 0; i <= done; i += 2) {
          const q = runtime.track.pos[i];
          i ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q));
        }
        c.lineWidth = 3.5;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.strokeStyle = acc;
        c.stroke();
      }
      const last = Math.max(0, p.lapIdx) >= runtime.S.laps - 1; // pulse the finish line on the final lap
      if (last && runtime.G.phase === 'racing') {
        const k = (runtime.G.time * 1.6) % 1;
        c.beginPath();
        c.arc(m.fin.x, m.fin.y, 6 + k * 12, 0, runtime.TAU);
        c.lineWidth = 2;
        c.strokeStyle = 'rgba(255,255,255,' + (1 - k) * 0.9 + ')';
        c.stroke();
      }
      for (const v of runtime.vehicles) {
        if (v.state === 'wrecked') continue;
        const q = v.g.position,
          x = X(q),
          y = Y(q);
        c.beginPath();
        c.arc(x, y, v.isPlayer ? 6 : 4, 0, runtime.TAU);
        c.fillStyle = runtime.hexCss(v.pilot.color);
        c.fill();
        if (v.isPlayer) {
          c.lineWidth = 2;
          c.strokeStyle = '#fff';
          c.stroke();
        }
      }
    },
    /* Distance to the finish, race progress, and a warning for the next hazard. */
    updateProgress() {
      const p = runtime.player,
        e = this.e,
        total = runtime.S.laps * runtime.track.L,
        remain = Math.max(0, total - p.dist);
      this.t(
        e.finish,
        'Finish ' +
          (remain >= 1000
            ? (remain / 1000).toFixed(1) + ' km'
            : Math.round(remain / 10) * 10 + ' m'),
      );
      const pc = runtime.clamp(p.dist / total, 0, 1);
      this.t(e.pct, Math.round(pc * 100) + '% done');
      e.raceBar.style.width = pc * 100 + '%';
      const a =
          runtime.G.phase === 'racing' && p.state === 'run' ? runtime.Hazards.advice(p) : null,
        hz = e.hazard;
      if (a && (a.inWay || a.dist < 50)) {
        const slick = a.h.kind === 'slick',
          dist = Math.round(a.dist / 5) * 5;
        const hint = !a.inWay
          ? 'clear'
          : !a.open
            ? 'brake'
            : a.side < 0
              ? 'steer left'
              : a.side > 0
                ? 'steer right'
                : 'hold line';
        this.t(e.hazardTxt, (slick ? 'Slick patch ' : 'Barrier ') + dist + ' m · ' + hint);
        hz.classList.add('show');
        hz.classList.toggle('slick', slick);
        hz.classList.toggle('near', a.inWay && a.dist < 45);
        if (a.inWay && this._hzId !== a.h) {
          this._hzId = a.h;
          runtime.sfx.beep(slick ? 520 : 760, 0.09, 'square', 0.12);
        }
      } else {
        hz.classList.remove('show', 'near');
        this._hzId = null;
      }
      for (const pad of runtime.track.pads) {
        // "SHORTCUT" callout: once per approach on a risk-gate pad
        if (!pad.risky) continue;
        let d = pad.s - (p.dist % runtime.track.L);
        if (d < 0) d += runtime.track.L;
        if (d < 130 && d > 85) {
          if (this._scId !== pad) {
            this._scId = pad;
            runtime.HUD.popup('Shortcut ahead', 'good');
            runtime.sfx.beep(600, 0.1, 'triangle', 0.14);
          }
        } else if (this._scId === pad && (d > 140 || d < 40)) this._scId = null;
      }
    },
    update() {
      const p = runtime.player,
        e = this.e;
      if (!p) return;
      this.t(e.pos, 'P' + p.rank);
      this.t(e.of, '/' + runtime.vehicles.length);
      this.t(
        e.lap,
        'Lap ' + runtime.clamp(Math.max(0, p.lapIdx) + 1, 1, runtime.S.laps) + '/' + runtime.S.laps,
      );
      e.int.style.width = p.integrity + '%';
      e.int.classList.toggle('low', p.integrity < 30);
      this.t(e.intV, Math.round(p.integrity) + '%');
      for (let i = 0; i < 3; i++) e.pips[i].classList.toggle('on', i < p.turbo);
      this.t(e.time, runtime.fmt(runtime.G.raceTime));
      this.t(
        e.best,
        'Best lap: ' + (runtime.G.bestLap === null ? 'none yet' : runtime.fmt(runtime.G.bestLap)),
      );
      this.t(e.speed, String(Math.round(p.spd * 3.6)));
      this.t(
        e.clean,
        p.cleanLap && p.lapIdx >= 0 && runtime.G.phase === 'racing' ? 'Clean lap' : '',
      );
      // boost timer
      const b = p.boost,
        on = b.t > 0;
      e.boost.classList.toggle('on', on);
      if (on) {
        this.t(e.boostL, runtime.BOOSTS[b.kind].name);
        this.t(e.boostV, b.t.toFixed(1) + 's');
        e.boostBar.style.width = (b.t / Math.max(0.01, b.dur)) * 100 + '%';
        e.boost.style.setProperty('--c', runtime.hexCss(runtime.BOOSTS[b.kind].color));
      }
      // drift meter
      const d = p.drift;
      e.drift.classList.toggle('on', d.on);
      if (d.on) {
        const L = runtime.TUNE.driftLevels;
        for (let i = 0; i < 3; i++) {
          const lo = i ? L[i - 1] : 0,
            f = runtime.clamp((d.charge - lo) / (L[i] - lo), 0, 1) * 100;
          e.driftSeg[i].style.background =
            'linear-gradient(90deg,var(--c) ' + f + '%,rgba(255,255,255,.14) ' + f + '%)';
        }
        this.t(e.driftL, d.level ? 'Drift boost ' + d.level : 'Drift');
        this.t(e.driftV, d.charge.toFixed(1) + 's');
        e.drift.style.setProperty(
          '--c',
          runtime.hexCss(runtime.DRIFT_COLORS[Math.max(1, d.level)]),
        );
      }
      // slipstream meter: Draft -> Slipstream -> Charged!, tiered with the charge level
      const t = p.tow,
        showTow = t.charge > 0.03 && p.state === 'run';
      e.tow.classList.toggle('on', showTow);
      if (showTow) {
        const ready = t.charge >= runtime.TUNE.towSling;
        const label = ready
          ? 'Charged!'
          : t.charge >= runtime.TUNE.towSling * 0.5
            ? 'Slipstream'
            : 'Draft';
        this.t(e.towL, label);
        e.towBar.style.width = t.charge * 100 + '%';
        e.towBar.classList.toggle('gold', ready);
      }
      if (p.state === 'wrecked')
        this.t(e.wreckSub, 'Respawning in ' + Math.max(1, Math.ceil(p.wreckT)));
      // gaps to nearby rivals, in seconds, estimated from track-distance and current speed
      if (runtime.G.phase === 'racing') {
        let aheadD = 1e9,
          behindD = 1e9;
        for (const v of runtime.vehicles) {
          if (v === p) continue;
          const dd = v.dist - p.dist;
          if (dd > 0) aheadD = Math.min(aheadD, dd);
          else if (dd < 0) behindD = Math.min(behindD, -dd);
        }
        const ref = Math.max(p.spd, 20),
          ag = aheadD / ref,
          bg = behindD / ref,
          parts = [];
        if (aheadD < 1e9) parts.push('▲ ' + ag.toFixed(1) + 's');
        if (behindD < 1e9) parts.push('▼ ' + bg.toFixed(1) + 's');
        this.t(e.gap, parts.join('  '));
        e.gap.className =
          'sub' + (aheadD < 1e9 && ag < 1 ? ' chase' : behindD < 1e9 && bg < 1 ? ' threat' : '');
      } else this.t(e.gap, '');
      this.updateProgress();
      this.drawMinimap();
    },
  };
}
