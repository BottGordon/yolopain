/* Corner quality and clean exits.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRacingLine(runtime) {
  /* ---------- Racing line: corner entry/apex/exit recognition + light reward ----------
     Reuses the ideal-line data already computed in buildTrackData() (track.line, track.k).
     Tracks, per vehicle, how well it took the corner it just left, and hands out a small
     "clean exit" nudge (through the existing Boost pipeline) for a tight, fast exit. This
     never overrides steering by itself — it only informs HUD feedback and AI target lines
     (AI already steers at Track.lineAt() in Drive/AI.control). */
  runtime.Line = {
    KIN: 0.0018,
    KOUT: 0.0012,
    // hysteresis so corner in/out doesn't flicker at the boundary
    st: new Map(),
    reset() {
      this.st.clear();
    },
    get(v) {
      let s = this.st.get(v.id);
      if (!s) {
        s = {
          in: false,
          t: 0,
          entrySpd: 0,
          minErr: 99,
          minSpd: 1e9,
        };
        this.st.set(v.id, s);
      }
      return s;
    },
    update(v, dt) {
      const s = this.get(v),
        k = Math.abs(runtime.Track.kAt(v.dist)),
        err = v.lat - runtime.Track.lineAt(v.dist);
      if (!s.in) {
        if (k > this.KIN) {
          s.in = true;
          s.t = 0;
          s.entrySpd = v.spd;
          s.minErr = Math.abs(err);
          s.minSpd = v.spd;
        }
        return;
      }
      s.t += dt;
      s.minErr = Math.min(s.minErr, Math.abs(err));
      s.minSpd = Math.min(s.minSpd, v.spd);
      if (k < this.KOUT) {
        s.in = false;
        if (s.t > 0.35) this.grade(v, s);
      }
    },
    grade(v, s) {
      v.stats.corners = (v.stats.corners || 0) + 1;
      const heldLine = s.minErr < 1.6,
        goodExit = v.spd > s.minSpd + 4 && v.spd > s.entrySpd * 0.8;
      if (heldLine && goodExit) {
        v.stats.cleanCorners = (v.stats.cleanCorners || 0) + 1;
        runtime.Boost.apply(v, 'exit');
        if (v.isPlayer) runtime.HUD.popup('Clean exit', 'good');
      } else if (v.isPlayer) {
        if (s.minErr > 4.5) runtime.HUD.popup('Wide line', 'warn');
        else if (!goodExit) runtime.HUD.popup('Slow exit', 'warn');
      }
    },
  };
}
