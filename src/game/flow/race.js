/* Countdown, lap timing, finish detection and race order.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRaceFlow(runtime) {
  /* =====================================================================
     7. RACE FLOW: intro, lights, launch, laps, finish, results
     ===================================================================== */
  runtime.ORD = ['1st', '2nd', '3rd', '4th', '5th'];
  runtime.pendingLandscapeStart = false;
  runtime.needsLandscape = () => runtime.coarse && innerHeight > innerWidth;
  runtime.Race = {
    order: [],
    begin() {
      if (runtime.needsLandscape()) {
        runtime.pendingLandscapeStart = true;
        runtime.show('rotateGate', true);
        return;
      }
      runtime.pendingLandscapeStart = false;
      runtime.show('rotateGate', false);
      runtime.audioInit();
      runtime.Menu.save();
      runtime.show('menu', false);
      runtime.show('results', false);
      runtime.show('pause', false);
      runtime.show('hud', true);
      runtime.show('touch', runtime.coarse);
      const hud = runtime.HUD.e.hud;
      hud.classList.remove('out');
      hud.classList.toggle('touch', runtime.coarse);
      runtime.setupRace();
      runtime.HUD.reset();
      runtime.G.phase = 'intro';
      runtime.G.introT = 0;
      runtime.G.cdT = 0;
      runtime.G.lamps = 0;
      runtime.G.rev = 0;
      runtime.G.bog = 0;
      runtime.G.bogAt = -9;
      runtime.G.finT = 0;
      runtime.G.finPlace = 0;
    },
    /* Red lights, then green. Hold accelerate to rev; the green zone gives the best launch. */
    countdown(dt) {
      runtime.G.cdT += dt;
      const t = runtime.G.cdT,
        n = t >= 2.4 ? 3 : t >= 1.5 ? 2 : t >= 0.6 ? 1 : 0,
        p = runtime.player,
        ip = runtime.Input.cur;
      if (n !== runtime.G.lamps) {
        runtime.G.lamps = n;
        runtime.HUD.lights(n, false);
        if (n > 0) runtime.sfx.beep(440, 0.18, 'square', 0.2);
      }
      if (runtime.G.bog > 0) {
        runtime.G.bog -= dt;
        runtime.G.rev = Math.min(runtime.G.rev, 0.3);
      } else if (runtime.coarse) runtime.G.rev = runtime.damp(runtime.G.rev, 0.62, 3, dt);
      else if (ip.throttle > 0) {
        runtime.G.rev = Math.min(1.05, runtime.G.rev + 0.85 * dt);
        if (runtime.G.rev > 0.97) {
          runtime.G.bog = 0.9;
          runtime.G.bogAt = runtime.G.cdT;
          runtime.G.rev = 0.3;
          runtime.HUD.t(runtime.HUD.e.revTxt, 'Over-rev! Ease off');
          runtime.sfx.beep(120, 0.3, 'sawtooth', 0.25);
        }
      } else runtime.G.rev = Math.max(0, runtime.G.rev - 1.3 * dt);
      p.rev = runtime.G.rev;
      for (const v of runtime.vehicles)
        if (!v.isPlayer) v.rev = runtime.damp(v.rev, v.ai.revTarget, 4, dt);
      const r = runtime.HUD.e.revFill;
      r.style.width = runtime.clamp(runtime.G.rev, 0, 1) * 100 + '%';
      r.className =
        'rfill' + (runtime.G.rev > 0.93 ? ' hot' : runtime.G.rev >= 0.72 ? ' good' : '');
      if (runtime.G.bog <= 0)
        runtime.HUD.t(
          runtime.HUD.e.revTxt,
          n >= 3 ? 'Get ready' : 'Hold accelerate. Keep the bar in the green.',
        );
      runtime.HUD.e.rev.classList.toggle('hidden', runtime.coarse);
      if (t >= 3.3) this.go();
    },
    go() {
      runtime.HUD.lights(3, true);
      runtime.G.phase = 'racing';
      runtime.G.raceTime = 0;
      runtime.HUD.banner('Go!', 'count accent', 900);
      runtime.sfx.beep(880, 0.4, 'square', 0.25);
      setTimeout(() => {
        if (runtime.G.phase !== 'countdown') runtime.HUD.e.lights.classList.remove('show');
      }, 1000);
      for (const v of runtime.vehicles) {
        v.state = 'run';
        v.spd = 0;
        if (v.isPlayer) {
          const r = runtime.G.rev,
            bogged = runtime.G.bog > 0 || runtime.G.cdT - runtime.G.bogAt < 1.2;
          if (bogged) {
            v.launchPen = 1.1;
            runtime.HUD.popup('Wheelspin', 'bad');
          } else if (r >= 0.72 && r <= 0.93) {
            runtime.Boost.apply(v, 'launch');
            runtime.HUD.popup('Perfect launch', 'good');
          } else if (r >= 0.45 && r <= 0.97) {
            runtime.Boost.apply(v, 'launchLite');
            runtime.HUD.popup('Good start', 'good');
          }
        } else {
          const q = Math.random(),
            sk = (v.ai.skill - 0.85) * 2;
          if (q < 0.08) v.launchPen = 1.1;
          else if (q < 0.2 + sk * 0.3) runtime.Boost.apply(v, 'launch');
          else if (q < 0.6) runtime.Boost.apply(v, 'launchLite');
        }
      }
      if (!runtime.coarse) runtime.HUD.e.hint.classList.add('show');
    },
    /* AI catch-up: gentle, capped by difficulty. Speeds AI up when it's fallen well behind the player;
       eases off when it's built a big lead, so races stay close without ever teleporting or ignoring physics. */
    rubber() {
      const dif = runtime.DIFFS[runtime.S.diff];
      for (const v of runtime.vehicles) {
        if (v.isPlayer) continue;
        const gap = v.dist - runtime.player.dist;
        let m = 1;
        if (gap > 160) m = 1 - dif.rubber * Math.min(1, (gap - 160) / 300);
        else if (gap < -160) m = 1 + dif.rubber * 1.2 * Math.min(1, (-gap - 160) / 300);
        v.capMul = v.ai.skill * m;
      }
    },
    sim(h) {
      runtime.G.raceTime += h;
      for (const v of runtime.vehicles) {
        let inp;
        if (v.isPlayer)
          inp =
            !v.finished && runtime.G.phase === 'racing'
              ? runtime.Input.cur
              : runtime.Drive.autopilot(v);
        else {
          v.aiT -= h;
          if (v.aiT <= 0 || !v.aiIn) {
            v.aiT = 1 / 30;
            v.aiIn = v.finished ? runtime.Drive.autopilot(v) : runtime.AI.control(v, 1 / 30);
          }
          inp = v.aiIn;
        }
        runtime.Physics.step(v, inp, h);
      }
      runtime.Draft.step(runtime.vehicles, h);
      runtime.Collide.step(runtime.vehicles, h);
      for (const v of runtime.vehicles) {
        this.lap(v);
        if (v.isPlayer) this.sector(v);
      }
      this.rank();
    },
    /* Lightweight sector split (telemetry only — the dist accumulator already makes real progress un-skippable,
       so this isn't a validation system, just best-sector tracking + a small delta popup per split). */
    sector(v) {
      const frac = (v.dist % runtime.track.L) / runtime.track.L,
        idx = Math.min(runtime.SECTORS - 1, Math.floor(frac * runtime.SECTORS));
      if (v.sectorIdx === undefined) {
        v.sectorIdx = idx;
        v.sectorT = runtime.G.raceTime;
        return;
      }
      if (idx === v.sectorIdx || runtime.G.phase !== 'racing') return;
      const t = runtime.G.raceTime - v.sectorT,
        prevIdx = v.sectorIdx,
        best = runtime.G.sectorBest[prevIdx];
      if (best === null || t < best - 0.02) {
        const gain = best === null ? 0 : best - t;
        runtime.G.sectorBest[prevIdx] = t;
        if (v.isPlayer && best !== null)
          runtime.HUD.popup('S' + (prevIdx + 1) + ' -' + gain.toFixed(1) + 's', 'good');
      } else if (v.isPlayer && t - best > 0.15)
        runtime.HUD.popup('S' + (prevIdx + 1) + ' +' + (t - best).toFixed(1) + 's', 'warn');
      v.sectorIdx = idx;
      v.sectorT = runtime.G.raceTime;
    },
    lap(v) {
      const li = Math.floor(v.dist / runtime.track.L);
      if (li > v.lapIdx) {
        v.lapIdx = li;
        if (li === 0) {
          v.lapStart = runtime.G.raceTime;
          v.cleanLap = true;
        } else {
          const t = runtime.G.raceTime - v.lapStart;
          v.laps.push(t);
          v.lapStart = runtime.G.raceTime;
          if (v.cleanLap && li < runtime.S.laps) {
            v.turbo = Math.min(3, v.turbo + 1);
            v.stats.clean++;
          }
          if (v.isPlayer) this.playerLap(li, t, v.cleanLap);
          v.cleanLap = true;
        }
      }
      if (!v.finished && li >= runtime.S.laps) this.finish(v);
    },
    playerLap(li, t, clean) {
      const prevBest = runtime.G.bestLap,
        isPB = prevBest === null || t < prevBest;
      if (isPB) {
        runtime.G.bestLap = t;
        runtime.store.set('lap:' + runtime.CIRCUITS[runtime.S.circuit].id, t);
      }
      if (li >= runtime.S.laps) return;
      const delta = prevBest !== null ? t - prevBest : null,
        dd = delta !== null ? ' (' + (delta >= 0 ? '+' : '') + delta.toFixed(1) + 's)' : '';
      if (isPB && li > 0) {
        runtime.HUD.banner('New best lap!', 'gold', 1600);
        runtime.sfx.beep(660, 0.1, 'triangle', 0.16);
        setTimeout(() => runtime.sfx.beep(880, 0.16, 'triangle', 0.2), 90);
      } else if (clean) {
        runtime.HUD.banner('Clean lap: +1 turbo' + dd, 'gold', 1500);
        runtime.sfx.beep(560, 0.12, 'triangle', 0.18);
      } else {
        runtime.HUD.banner('Lap ' + (li + 1) + dd, 'accent', 1100);
        runtime.sfx.beep(440, 0.08, 'sine', 0.12);
      }
      if (li === runtime.S.laps - 1)
        setTimeout(() => {
          if (runtime.G.phase === 'racing') {
            runtime.HUD.banner('Final lap', 'accent', 1300);
            runtime.sfx.beep(340, 0.1, 'sawtooth', 0.18);
            setTimeout(() => runtime.sfx.beep(500, 0.16, 'sawtooth', 0.2), 130);
          }
        }, 1600);
    },
    finish(v) {
      v.finished = true;
      v.finishTime =
        runtime.G.raceTime -
        Math.max(0, v.dist - runtime.S.laps * runtime.track.L) / Math.max(v.spd, 1);
      v.invuln = 9999;
      this.order.push(v);
      if (!v.isPlayer) return;
      runtime.G.phase = 'finishing';
      runtime.G.finT = 0;
      runtime.G.finPlace = this.order.length;
      runtime.G.timeScale = 0.35;
      runtime.HUD.banner('Finish', 'count accent', 1800);
      runtime.HUD.combo(0);
      runtime.HUD.wreck(false);
      runtime.HUD.e.hud.classList.add('out');
      runtime.HUD.e.hint.classList.remove('show');
      runtime.sfx.beep(660, 0.5, 'triangle', 0.25);
    },
    rank() {
      const arr = runtime.vehicles
        .slice()
        .sort(
          (a, b) =>
            b.finished - a.finished ||
            (a.finished && b.finished ? a.finishTime - b.finishTime : b.dist - a.dist),
        );
      arr.forEach((v, i) => {
        v.rank = i + 1;
      });
      const p = runtime.player;
      if (
        p &&
        runtime.G.phase === 'racing' &&
        p.state === 'run' &&
        p._lastRank !== undefined &&
        p._lastRank !== p.rank &&
        runtime.G.raceTime - (p._rankNotifyAt || -9) > 1.2
      ) {
        if (p.rank < p._lastRank) {
          runtime.HUD.popup('Overtake! P' + p.rank, 'good');
          runtime.sfx.beep(700, 0.12, 'triangle', 0.16);
        } else runtime.HUD.popup('P' + p.rank, 'warn');
        p._rankNotifyAt = runtime.G.raceTime;
      }
      if (p) p._lastRank = p.rank;
    },
    results() {
      runtime.G.phase = 'results';
      runtime.G.timeScale = 1;
      runtime.sfx.engine(0, false);
      runtime.show('hud', false);
      runtime.show('touch', false);
      runtime.HUD.reset();
      const total = runtime.S.laps * runtime.track.L,
        c = runtime.CIRCUITS[runtime.S.circuit];
      const list = runtime.vehicles
        .map((v) => ({
          v,
          est: !v.finished,
          t: v.finished
            ? v.finishTime
            : runtime.G.raceTime +
              Math.max(0, total - v.dist) / Math.max(v.spd, 35) +
              (v.state === 'wrecked' ? 2.6 : 0),
        }))
        .sort((a, b) => a.t - b.t);
      const pos = list.findIndex((x) => x.v === runtime.player) + 1,
        win = list[0].t,
        p = runtime.player;
      runtime.$('resMedal').textContent = pos;
      runtime.$('resMedal').className = 'medal m' + Math.min(pos, 4);
      runtime.$('resTitle').textContent =
        pos === 1
          ? 'You won'
          : pos <= 3
            ? pos === 2
              ? 'Second place'
              : 'Third place'
            : 'Finished ' + runtime.ORD[pos - 1];
      const key = 'race:' + c.id + ':' + runtime.S.diff + ':' + runtime.S.laps,
        prev = runtime.store.get(key, null);
      let sub;
      if (prev === null || p.finishTime < prev) {
        runtime.store.set(key, p.finishTime);
        sub = '<span class="rec">New record</span> ' + runtime.fmt(p.finishTime);
      } else
        sub =
          runtime.fmt(p.finishTime) +
          ' <span class="dim">(record ' +
          runtime.fmt(prev) +
          ')</span>';
      runtime.$('resSub').innerHTML =
        sub + ' &middot; ' + c.name + ' &middot; ' + runtime.DIFFS[runtime.S.diff].name;
      runtime.$('resList').innerHTML = list
        .map(
          (x, i) =>
            '<li style="--i:' +
            i +
            '" class="' +
            (x.v === runtime.player ? 'me' : '') +
            '"><span>' +
            (i + 1) +
            '</span><i style="background:' +
            runtime.hexCss(x.v.pilot.color) +
            '"></i><span>' +
            x.v.pilot.name +
            '</span><em>' +
            (i === 0 ? runtime.fmt(x.t) : '+' + (x.t - win).toFixed(2)) +
            '</em></li>',
        )
        .join('');
      const best = p.laps.length ? Math.min.apply(null, p.laps) : null,
        st = p.stats;
      const tiles = [
        ['Best lap', best === null ? 'n/a' : runtime.fmt(best)],
        ['Top speed', Math.round(st.top * 3.6) + ' km/h'],
        ['Drift boosts', st.drifts],
        ['Combo hits', st.combos],
        ['Impacts', st.hits],
        ['Clean laps', st.clean],
        ['Clean corners', st.cleanCorners + '/' + st.corners],
      ];
      runtime.$('resStats').innerHTML = tiles
        .map(
          (t, i) =>
            '<div style="--i:' +
            (list.length + i) +
            '"><small>' +
            t[0] +
            '</small><b>' +
            t[1] +
            '</b></div>',
        )
        .join('');
      const panel = runtime.$('resPanel');
      panel.classList.remove('in');
      void panel.offsetWidth;
      panel.classList.add('in');
      runtime.show('results', true);
    },
  };
}
