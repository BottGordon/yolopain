/* Boosted contact chains and combo rewards.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeCombo(runtime) {
  /* ---------- Combo: chained shunts while boosting ---------- */
  runtime.Combo = {
    hit(v, victim) {
      if (v.comboSet.has(victim.id)) return;
      v.comboSet.add(victim.id);
      v.combo++;
      v.stats.combos++;
      if (v.boost.t > 0) {
        v.boost.t += 0.35;
        v.boost.dur = Math.max(v.boost.dur, v.boost.t);
      }
      if (v.isPlayer) {
        runtime.HUD.combo(Math.min(v.combo, 9));
        runtime.sfx.beep(520 + v.combo * 110, 0.16, 'square', 0.2);
      }
      if (v.combo === 4) {
        v.turbo = Math.min(3, v.turbo + 1);
        if (v.isPlayer) {
          runtime.HUD.banner('×4 combo: +1 turbo', 'gold', 1500);
          runtime.sfx.beep(1200, 0.3, 'triangle', 0.25);
        }
      }
    },
    break(v) {
      if (v.combo > 0 && v.isPlayer) {
        runtime.HUD.combo(-1);
        runtime.sfx.beep(180, 0.25, 'sawtooth', 0.18);
      }
      v.combo = 0;
      v.comboSet.clear();
    },
    reset(v) {
      if (v.combo > 0 || v.comboSet.size) {
        v.combo = 0;
        v.comboSet.clear();
        if (v.isPlayer) runtime.HUD.combo(0);
      }
    },
  };
}
