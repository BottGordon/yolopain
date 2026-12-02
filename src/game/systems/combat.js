/* Damage, wrecks, recovery and manual resets.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeCombat(runtime) {
  /* ---------- Combat: damage, wreck, respawn ---------- */
  runtime.Combat = {
    damage(v, amount, force, kind) {
      if (v.state !== 'run' || v.invuln > 0) return;
      amount *= v.isPlayer ? runtime.DIFFS[runtime.S.diff].dmg : 0.6;
      v.integrity = Math.max(0, v.integrity - amount);
      v.cleanLap = false;
      v.flash = 0.3;
      v.stats.hits++;
      runtime.Combo.break(v);
      if (v.drift.on && force > 3) runtime.Drift.cancel(v);
      if (v.isPlayer) {
        runtime.HUD.hit(kind, amount);
        runtime.Cam.add(runtime.clamp(0.2 + force * 0.02, 0.2, 0.9));
        runtime.FX.vignette(runtime.clamp(force / 30, 0.3, 1));
        if (runtime.coarse && navigator.vibrate) {
          try {
            navigator.vibrate(runtime.clamp(force * 4, 12, 70));
          } catch (e) {}
        }
      }
      runtime.sfx.hit(v.isPlayer ? force : force * 0.4);
      if (v.integrity <= 0) this.wreck(v);
    },
    wreck(v) {
      v.state = 'wrecked';
      v.wreckT = 2.6;
      v.spd = 0;
      v.latV = 0;
      v.stats.wrecks++;
      runtime.Drift.cancel(v);
      runtime.Boost.clear(v);
      v.tow.active = false;
      v.tow.charge = 0;
      runtime.FX.sparks(v.g.position, 70, 0xffa040, 40);
      runtime.FX.sparks(v.g.position, 30, 0xffffff, 55);
      runtime.sfx.crash();
      if (v.isPlayer) {
        runtime.HUD.wreck(true);
        runtime.Cam.add(1);
        runtime.FX.vignette(1);
      }
    },
    respawn(v) {
      v.state = 'run';
      v.dist = v.safeDist;
      v.lat = runtime.Track.lineAt(v.dist) * 0.5;
      v.spd = 26;
      v.latV = 0;
      v.steerSm = 0;
      v.integrity = 60;
      v.invuln = 2.6;
      v.stun = 0;
      v.slick = 0;
      v.hazCd = 0.5;
      v.aiIn = null;
      if (v.isPlayer) {
        runtime.HUD.wreck(false);
        runtime.HUD.banner('Back on track', 'accent', 1200);
        runtime.Cam.snap = true;
        runtime.sfx.beep(660, 0.18, 'triangle', 0.22);
      }
    },
    /* Anti-stuck watchdog: eases a near-stationary runner back to its last safe spot without the wreck penalty. Same rule for player and AI. */
    unstick(v) {
      v.dist = v.safeDist;
      v.lat = runtime.Track.lineAt(v.dist) * 0.5;
      v.spd = 22;
      v.latV = 0;
      v.steerSm = 0;
      v.stun = 0;
      v.invuln = 1.6;
      v.idleT = 0;
      if (v.isPlayer) {
        runtime.HUD.banner('Back on track', 'accent', 1000);
        runtime.Cam.snap = true;
        runtime.sfx.beep(660, 0.15, 'triangle', 0.2);
      }
    },
    /* Manual reset (R): returns to the track for a small integrity cost. */
    reset(v) {
      if (v.state !== 'run' || v.resetCd > 0 || v.finished) return;
      v.resetCd = 5;
      v.integrity = Math.max(5, v.integrity - 12);
      v.dist = v.safeDist;
      v.lat = runtime.Track.lineAt(v.dist) * 0.5;
      v.spd = 22;
      v.latV = 0;
      v.steerSm = 0;
      v.invuln = 2;
      v.stun = 0;
      runtime.Drift.cancel(v);
      runtime.Boost.clear(v);
      runtime.Combo.break(v);
      runtime.HUD.banner('Reset to track', 'accent', 900);
      runtime.Cam.snap = true;
      runtime.sfx.beep(660, 0.15, 'triangle', 0.2);
    },
  };
}
