/* Obstacle collisions, slicks and avoidance advice.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeHazards(runtime) {
  /* ---------- Hazards: barriers block, slicks cut grip ---------- */
  runtime.Hazards = {
    list: [],
    test(v, dt) {
      if (v.route) {
        v.slick = 0;
        return;
      }
      v.slick = runtime.Extras.active(v, 'geli') ? 0 : Math.max(0, v.slick - dt);
      for (const h of this.list) {
        if (h.enabled === false) continue;
        const ds = runtime.gapAhead(h.s, v.dist); // > 0: the ship is past the hazard's centre
        if (h.kind === 'barrier') {
          if (v.hazCd <= 0 && Math.abs(ds) < 3 && Math.abs(v.lat - h.lat) < h.w / 2 + 1.3)
            this.hit(v, h, ds);
        } else if (
          !runtime.Extras.active(v, 'geli') &&
          Math.abs(ds) < h.len / 2 &&
          Math.abs(v.lat - h.lat) < h.w / 2 + 1
        ) {
          if (v.slick <= 0 && v.isPlayer) runtime.HUD.popup('Slick patch', 'warn');
          v.slick = 0.3;
        }
      }
    },
    /* What is ahead of this ship? Finds the nearest hazard (or gate of hazards) and which way to steer to clear it. */
    advice(p) {
      let best = null,
        bd = 1e9;
      for (const h of this.list) {
        if (h.enabled === false) continue;
        const d = runtime.gapAhead(p.dist, h.s);
        if (d > 6 && d < 110 && d < bd) {
          bd = d;
          best = h;
        }
      }
      if (!best) return null;
      const grp = this.list.filter(
        (h) =>
          h.enabled !== false &&
          h.kind === best.kind &&
          Math.abs(runtime.gapAhead(best.s, h.s)) < 6,
      );
      const lim = runtime.track.halfW - 2.1,
        pad = best.kind === 'barrier' ? 1.6 : 0.6;
      const blocked = grp
        .map((h) => [h.lat - h.w / 2 - pad, h.lat + h.w / 2 + pad])
        .sort((a, b) => a[0] - b[0]);
      const free = [];
      let cur = -lim;
      for (const b of blocked) {
        if (b[0] > cur) free.push([cur, Math.min(b[0], lim)]);
        cur = Math.max(cur, b[1]);
      }
      if (cur < lim) free.push([cur, lim]);
      const usable = free.filter((f) => f[1] - f[0] > 4.4);
      const inWay = blocked.some((b) => p.lat > b[0] - 1.5 && p.lat < b[1] + 1.5);
      let side = 0;
      if (inWay && usable.length) {
        let bc = 0,
          bdist = 1e9;
        for (const f of usable) {
          const c = (f[0] + f[1]) / 2,
            dd = Math.abs(c - p.lat);
          if (dd < bdist) {
            bdist = dd;
            bc = c;
          }
        }
        side = Math.sign(bc - p.lat);
      }
      return {
        h: best,
        dist: bd,
        inWay,
        side,
        open: usable.length > 0,
      };
    },
    hit(v, h, ds) {
      const side = v.lat === h.lat ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(v.lat - h.lat),
        impact = v.spd;
      v.dist = v.dist - ds + (ds < 0 ? -3.05 : 3.05); // hazard position in this ship's unwrapped lap coordinates
      v.spd *= 0.35;
      v.latV += side * 10;
      v.hazCd = 0.7;
      v.stun = Math.max(v.stun, 0.35);
      v.spinDir = side;
      h.flash = 1;
      runtime.Combat.damage(v, 6 + impact * 0.06, impact * 0.5, 'barrier');
      runtime.FX.sparks(v.g.position, 26, 0xff7a3c, 22);
    },
  };
}
