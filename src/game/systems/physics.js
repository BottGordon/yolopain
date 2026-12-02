/* Shared longitudinal and lateral vehicle simulation.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializePhysics(runtime) {
  /* ---------- Physics: the single vehicle model ---------- */
  runtime.Physics = {
    timers(v, dt) {
      v.invuln = Math.max(0, v.invuln - dt);
      v.stun = Math.max(0, v.stun - dt);
      v.flash = Math.max(0, v.flash - dt);
      v.wallCd = Math.max(0, v.wallCd - dt);
      v.hazCd = Math.max(0, v.hazCd - dt);
      v.launchPen = Math.max(0, v.launchPen - dt);
      v.padChainT = Math.max(0, v.padChainT - dt);
      if (v.padChainT <= 0) v.padChain = 0;
      v.scrape = Math.max(0, v.scrape - dt);
      runtime.Boost.tick(v, dt);
      v.safeT += dt;
      if (v.safeT > 0.4 && v.wallCd <= 0 && v.stun <= 0 && v.hazCd <= 0) {
        v.safeT = 0;
        v.safeDist = v.dist - 12;
      }
      // anti-stuck watchdog: if a runner sits near-stationary for too long (wedged in geometry, e.g.), ease it back to its last safe spot
      if (runtime.G.phase === 'racing' && v.state === 'run' && !v.finished) {
        if (Math.abs(v.spd) < 2 && v.stun <= 0) v.idleT = (v.idleT || 0) + dt;
        else v.idleT = 0;
        if (v.idleT > 4.5) runtime.Combat.unstick(v);
      } else v.idleT = 0;
    },
    step(v, inp, dt) {
      v.resetCd = Math.max(0, v.resetCd - dt);
      if (v.state === 'wrecked') {
        v.wreckT -= dt;
        if (v.wreckT <= 0) runtime.Combat.respawn(v);
        return;
      }
      if (v.state !== 'run') return;
      this.timers(v, dt);
      const pil = v.pilot,
        s = runtime.Extras.Events.sample(v, v._k),
        b = v.boost,
        stunned = v.stun > 0;
      const steerIn = stunned ? 0 : inp.steer,
        thr = stunned ? 0 : inp.throttle;
      runtime.Drift.update(v, inp, dt);

      // longitudinal
      let cap = runtime.TUNE.top * pil.top * v.capMul;
      cap = Math.max(cap, runtime.Extras.Ability.cap(v));
      if (v.tow.active) cap += 5 + 7 * v.tow.charge; // slipstream lifts the base cap...
      if (b.t > 0) cap = Math.max(cap, b.cap * (1 + (pil.top - 1) * 0.5)); // ...but never stacks on top of a boost
      if (v.slick > 0) cap *= 0.94;
      v.cap = cap;
      const acc =
        (b.t > 0 ? runtime.TUNE.boostAccel : runtime.TUNE.accel) *
        pil.accel *
        (v.tow.active ? 1.2 : 1) *
        (v.launchPen > 0 ? 0.55 : 1);
      if (v.spd > cap)
        v.spd = Math.max(cap, v.spd - Math.max(8, (v.spd - cap) * runtime.TUNE.overDecay) * dt);
      else if (thr > 0.05 || b.t > 0)
        v.spd = Math.min(cap, v.spd + acc * dt * (thr > 0.05 ? 1 : 0.8));
      else v.spd = Math.max(0, v.spd - runtime.TUNE.coast * dt);
      if (v.drift.on) v.spd = Math.max(0, v.spd - runtime.TUNE.driftBleed * dt);
      else if (inp.brake > 0.05) v.spd = Math.max(0, v.spd - runtime.TUNE.brake * inp.brake * dt);
      if (v.slick > 0) v.spd = Math.max(0, v.spd - 5 * dt);

      // lateral
      const drifting = v.drift.on,
        g = pil.grip * (v.slick > 0 ? 0.42 : 1);
      v.steerSm += (steerIn - v.steerSm) * Math.min(1, dt * 9);
      const sa =
        runtime.TUNE.steerAcc *
        g *
        runtime.clamp(v.spd / 20, 0, 1) *
        (drifting ? runtime.TUNE.driftSteer : 1);
      const push =
        s.k *
        v.spd *
        v.spd *
        runtime.TUNE.push *
        (runtime.Extras.active(v, 'geli') ? 0.45 : 1) *
        (drifting ? runtime.TUNE.driftPush : 1);
      v.latV += (v.steerSm * sa + push) * dt;
      v.latV *= Math.exp(-(drifting ? runtime.TUNE.driftDamp : runtime.TUNE.latDamp) * dt);
      v.lat += v.latV * dt;
      v.slip = runtime.damp(
        v.slip,
        drifting ? v.drift.dir * (0.32 + 0.12 * Math.abs(v.steerSm)) : 0,
        8,
        dt,
      );
      const lim = v.route ? 3.1 : runtime.track.halfW - 2.1;
      if (Math.abs(v.lat) > lim) this.wall(v, lim, dt);
      v.dist += v.spd * dt;
      runtime.Pads.test(v, dt);
      runtime.Hazards.test(v, dt);
      runtime.Line.update(v, dt);
      if (v.spd > v.stats.top) v.stats.top = v.spd;
    },
    wall(v, lim, dt) {
      const sd = Math.sign(v.lat),
        outward = sd * v.latV > 0,
        imp = outward ? Math.abs(v.latV) : 0;
      if (imp > 6 && v.wallCd <= 0) {
        v.wallCd = 0.45;
        runtime.Combat.damage(v, runtime.clamp((imp - 4) * 0.55, 1.5, 8), imp, 'wall');
        runtime.FX.sparks(v.g.position, 14, 0xffd070, 18);
      }
      v.lat = sd * lim;
      if (outward) v.latV = -v.latV * 0.3;
      if (v.spd > 25) {
        v.spd = Math.max(0, v.spd - 40 * dt);
        v.scrape = 0.12;
        if (v.drift.on) runtime.Drift.cancel(v);
        if (
          v.invuln <= 0 &&
          v.state === 'run' &&
          !runtime.Extras.active(v, 'dom') &&
          !runtime.Extras.active(v, 'gail')
        ) {
          runtime.Combo.break(v);
          v.integrity = Math.max(
            0,
            v.integrity - 1.4 * (v.isPlayer ? runtime.DIFFS[runtime.S.diff].dmg : 1) * dt,
          );
          v.cleanLap = false;
          if (v.integrity <= 0) runtime.Combat.wreck(v);
        }
      }
    },
  };
}
