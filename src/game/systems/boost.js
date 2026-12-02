/* Turbo, pads and combined boost rules.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeBoost(runtime) {
  /* ---------- Boost: one rule set for every boost source ---------- */
  runtime.Boost = {
    apply(v, kind, dur) {
      const b = v.boost;
      if (
        b.t > 0 &&
        ((kind === 'pad' && b.kind === 'turbo') || (kind === 'turbo' && b.kind === 'pad'))
      ) {
        kind = 'over';
        dur = 0;
      }
      const d = runtime.BOOSTS[kind];
      dur = dur || d.dur;
      if (b.t <= 0) {
        runtime.Combo.reset(v);
        b.dur = 0;
      }
      if (b.t <= 0 || d.cap >= b.cap) {
        b.kind = kind;
        b.cap = d.cap;
        b.t = Math.max(b.t, dur);
      } else b.t += dur * 0.25;
      b.dur = Math.max(b.dur, b.t);
      v.spd = Math.min(v.spd + d.kick, Math.max(v.spd, b.cap));
      if (v.g && v.state === 'run')
        runtime.FX.sparks(
          v.g.position,
          kind === 'over' ? 20 : kind === 'turbo' ? 12 : 7,
          d.color,
          kind === 'over' ? 34 : 22,
        );
      if (v.isPlayer) this.feel(kind);
      return kind;
    },
    tick(v, dt) {
      const b = v.boost;
      if (b.t > 0) {
        b.t -= dt;
        if (b.t <= 0) {
          b.t = 0;
          b.kind = null;
          b.dur = 0;
          b.cap = 0;
          runtime.Combo.reset(v);
        }
      }
    },
    clear(v) {
      const b = v.boost;
      b.t = 0;
      b.kind = null;
      b.dur = 0;
      b.cap = 0;
      runtime.Combo.reset(v);
    },
    /* Turbo can't be wasted on top of another turbo. */
    turbo(v) {
      if (v.state !== 'run') return false;
      if (v.turbo <= 0) {
        if (v.isPlayer) {
          runtime.HUD.popup('No turbo charges', 'warn');
          runtime.sfx.beep(160, 0.12, 'square', 0.15);
        }
        return false;
      }
      if (v.boost.t > 0 && (v.boost.kind === 'turbo' || v.boost.kind === 'over')) return false;
      v.turbo--;
      this.apply(v, 'turbo');
      return true;
    },
    feel(kind) {
      if (kind === 'over') {
        runtime.HUD.banner('Overboost', 'gold', 1300);
        runtime.Cam.add(0.55);
        runtime.sfx.whoosh(1.1, 300, 3200, 0.35);
      } else if (kind === 'turbo') {
        runtime.Cam.add(0.3);
        runtime.sfx.whoosh(0.8, 400, 2400, 0.28);
      } else if (kind === 'sling') {
        runtime.HUD.popup('Slingshot', 'good');
        runtime.Cam.add(0.25);
        runtime.sfx.whoosh(0.7, 600, 3000, 0.28);
      } else {
        runtime.Cam.add(0.22);
        runtime.sfx.whoosh(0.6, 500, 2000, 0.22);
      }
    },
  };
}
