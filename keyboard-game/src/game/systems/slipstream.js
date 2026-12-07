/* Drafting and slingshot boosts.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeSlipstream(runtime) {
  /* ---------- Slipstream: build a tow, then slingshot out of it ---------- */
  runtime.Draft = {
    step(all, dt) {
      for (const v of all) {
        const t = v.tow;
        if (v.finished || v.state !== 'run') {
          t.active = false;
          t.charge = 0;
          continue;
        }
        let best = 1e9;
        for (const o of all) {
          if (o === v || o.state !== 'run' || o.spd < 25) continue;
          const d = runtime.gapAhead(v.dist, o.dist);
          if (d < runtime.TUNE.towMin || d > runtime.TUNE.towMax || d >= best) continue;
          if (Math.abs(o.lat - v.lat) > 2 + d * 0.055) continue;
          best = d;
        }
        const was = t.active,
          wasCharge = t.charge;
        t.active = best < 1e9 && v.slick <= 0;
        if (t.active)
          t.charge = Math.min(1, t.charge + dt * (0.35 + 0.4 * (1 - best / runtime.TUNE.towMax)));
        else if (was && t.charge >= runtime.TUNE.towSling) {
          runtime.Boost.apply(v, 'sling', 0.6 + 0.8 * t.charge);
          t.charge = 0;
        } else t.charge = Math.max(0, t.charge - dt * 0.9);
        // audio buildup: a soft rising beep the moment the draft crosses into "slipstream", then "charged"
        if (v.isPlayer) {
          if (wasCharge < runtime.TUNE.towSling * 0.5 && t.charge >= runtime.TUNE.towSling * 0.5)
            runtime.sfx.beep(560, 0.1, 'triangle', 0.12);
          else if (wasCharge < runtime.TUNE.towSling && t.charge >= runtime.TUNE.towSling)
            runtime.sfx.beep(880, 0.14, 'triangle', 0.18);
        }
      }
    },
  };
}
