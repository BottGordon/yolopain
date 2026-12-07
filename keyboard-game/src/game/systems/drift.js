/* Charged drifting and release boosts.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeDrift(runtime) {
  /* ---------- Drift / powerslide ----------
     Hold X (or brake + steer above the minimum speed). Charge builds while you
     slide; releasing gives a boost by level. Counter-steering slows the charge. */
  runtime.Drift = {
    cancel(v) {
      const d = v.drift;
      d.on = false;
      d.charge = 0;
      d.level = 0;
      d.grace = 0;
    },
    end(v, release) {
      const d = v.drift;
      if (release && d.level > 0) {
        runtime.Boost.apply(v, 'drift' + d.level);
        v.stats.drifts++;
        if (v.isPlayer) runtime.HUD.popup('Drift boost ' + d.level, 'good');
      }
      this.cancel(v);
    },
    update(v, inp, dt) {
      const d = v.drift,
        sp = v.spd,
        can = v.stun <= 0;
      if (!d.on) {
        if (
          can &&
          inp.drift &&
          Math.abs(inp.steer) > 0.3 &&
          sp > runtime.TUNE.driftMin &&
          v.slick <= 0
        ) {
          d.on = true;
          d.dir = Math.sign(inp.steer);
          d.charge = 0;
          d.level = 0;
          d.grace = 0;
          if (v.isPlayer) runtime.sfx.driftStart();
        }
        return;
      }
      if (inp.drift && can) d.grace = 0;
      else d.grace += dt;
      if (d.grace > 0.16 || sp < runtime.TUNE.driftKeep || !can) {
        this.end(v, can && d.grace > 0.16 && sp >= runtime.TUNE.driftKeep);
        return;
      }
      if (v.slick <= 0 && Math.abs(v.lat) < runtime.track.halfW - 2.2) {
        const align = runtime.clamp(0.55 + inp.steer * d.dir * 0.5, 0.25, 1.05);
        d.charge += dt * align * (0.75 + 0.5 * runtime.clamp(sp / runtime.TUNE.top, 0, 1));
      }
      const L = runtime.TUNE.driftLevels,
        lv = d.charge >= L[2] ? 3 : d.charge >= L[1] ? 2 : d.charge >= L[0] ? 1 : 0;
      if (lv > d.level) {
        d.level = lv;
        if (v.isPlayer) runtime.sfx.driftLevel(lv);
      }
    },
  };
}
