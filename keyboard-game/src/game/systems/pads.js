/* Boost-pad and risk-gate activation.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializePads(runtime) {
  /* ---------- Speed pads: instant kick, chains and a visible flash ---------- */
  runtime.Pads = {
    test(v, dt) {
      if (v.route) return;
      v.padCd -= dt;
      if (v.padCd > 0) return;
      const L = runtime.track.L,
        sp = ((v.dist % L) + L) % L;
      for (const pad of runtime.track.pads) {
        let d = sp - pad.s;
        if (d > L / 2) d -= L;
        else if (d < -L / 2) d += L;
        if (Math.abs(d) < 7 && Math.abs(v.lat - pad.lat) < 5.7) {
          v.padCd = 0.6;
          this.hit(v, pad);
          break;
        }
      }
    },
    hit(v, pad) {
      v.padChain = v.padChainT > 0 ? Math.min(3, v.padChain + 1) : 1;
      v.padChainT = 4.5;
      pad.flash = 1;
      const kind = pad.risky ? 'padRisk' : 'pad';
      runtime.Boost.apply(v, kind, runtime.BOOSTS[kind].dur + 0.3 * (v.padChain - 1));
      if (v.isPlayer) {
        if (pad.risky) runtime.HUD.popup('Risk gate!', 'good');
        else if (v.padChain > 1) runtime.HUD.popup('Pad chain ×' + v.padChain, 'good');
      }
    },
  };
}
