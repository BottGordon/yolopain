/* Chase, close, cockpit and cinematic camera phases.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeCamera(runtime) {
  /* ---------- Camera: chase / close / cockpit plus cinematic phases ---------- */
  runtime.Cam = {
    mode: 0,
    snap: true,
    pos: new runtime.T.Vector3(),
    up: new runtime.T.Vector3(0, 1, 0),
    fov: 68,
    shake: 0,
    orbit: 0,
    _d: new runtime.T.Vector3(),
    _l: new runtime.T.Vector3(),
    cycle() {
      this.mode = (this.mode + 1) % 3;
      this.snap = true;
    },
    add(x) {
      this.shake = Math.max(this.shake, x);
    },
    setFov(target, dt) {
      this.fov = runtime.damp(this.fov, target, 5, dt);
      if (Math.abs(runtime.camera.fov - this.fov) > 0.02) {
        runtime.camera.fov = this.fov;
        runtime.camera.updateProjectionMatrix();
      }
    },
    update(dt) {
      const p = runtime.player,
        s = p._s,
        P = p.g.position,
        ph = runtime.G.phase,
        d = this._d,
        look = this._l;
      if (ph === 'menu' || ph === 'results') {
        this.orbit += dt * (ph === 'menu' ? 0.25 : 0.18);
        runtime.camera.up.copy(runtime.WORLD_UP);
        const r = ph === 'menu' ? 15 : 13;
        runtime.camera.position.set(
          P.x + Math.cos(this.orbit) * r,
          P.y + 4.5,
          P.z + Math.sin(this.orbit) * r,
        );
        runtime.camera.lookAt(P.x, P.y + 0.6, P.z);
        this.setFov(50, dt);
        this.snap = true;
        return;
      }
      this.up.lerp(s.up, this.snap ? 1 : 1 - Math.exp(-dt * 4));
      runtime.camera.up.copy(this.up).lerp(runtime.WORLD_UP, 0.4).normalize();
      if (ph === 'intro') {
        // sweep from the front of the grid round to the chase position
        const k = runtime.clamp(runtime.G.introT / 2.3, 0, 1),
          e = k * k * (3 - 2 * k),
          ang = runtime.lerp(2.6, 0, e),
          r = runtime.lerp(17, 9.5, e),
          h = runtime.lerp(5.5, 3.5, e);
        this.pos
          .copy(P)
          .addScaledVector(s.tan, -Math.cos(ang) * r)
          .addScaledVector(s.right, Math.sin(ang) * r)
          .addScaledVector(s.up, h);
        look
          .copy(P)
          .addScaledVector(s.tan, runtime.lerp(0, 16, e))
          .addScaledVector(s.up, runtime.lerp(0.8, 1.2, e));
        runtime.camera.position.copy(this.pos);
        this.snap = false;
        runtime.camera.lookAt(look);
        this.setFov(runtime.lerp(52, 68, e), dt);
        return;
      }
      if (ph === 'finishing') {
        // swing round to the front as the ship coasts
        const k = runtime.clamp(runtime.G.finT / 3.2, 0, 1),
          e = k * k * (3 - 2 * k),
          ang = runtime.lerp(0, 2.4, e),
          r = runtime.lerp(9.5, 13, e),
          h = runtime.lerp(3.5, 4.2, e);
        d.copy(P)
          .addScaledVector(s.tan, -Math.cos(ang) * r)
          .addScaledVector(s.right, Math.sin(ang) * r)
          .addScaledVector(s.up, h);
        this.pos.lerp(d, 1 - Math.exp(-dt * 7));
        runtime.camera.position.copy(this.pos);
        look
          .copy(P)
          .addScaledVector(s.tan, runtime.lerp(16, 0, e))
          .addScaledVector(s.up, 1);
        runtime.camera.lookAt(look);
        this.setFov(64, dt);
        return;
      }
      if (this.mode === 2) {
        runtime.camera.position.copy(P).addScaledVector(s.up, 0.85).addScaledVector(s.tan, 0.2);
        this.pos.copy(runtime.camera.position);
        look.copy(P).addScaledVector(s.tan, 40).addScaledVector(s.up, 0.9);
      } else {
        const back = this.mode === 0 ? 9.5 : 6.2,
          up = this.mode === 0 ? 3.5 : 2.1,
          ahead = this.mode === 0 ? 16 : 14,
          k = this.mode === 0 ? 11 : 13;
        d.copy(P)
          .addScaledVector(s.tan, -back)
          .addScaledVector(s.up, up)
          .addScaledVector(s.right, -p.slip * 2.2);
        if (this.snap) this.pos.copy(d);
        else this.pos.lerp(d, 1 - Math.exp(-dt * k));
        runtime.camera.position.copy(this.pos);
        look.copy(P).addScaledVector(s.tan, ahead).addScaledVector(s.up, 1.2);
      }
      this.snap = false;
      runtime.camera.lookAt(look);
      if (runtime.S.opts.shake && this.mode !== 2)
        runtime.camera.rotateZ(runtime.clamp(-p.steerSm * 0.032 - p.slip * 0.018, -0.055, 0.055));
      this.shake = Math.max(0, this.shake - dt * 2.2);
      if (runtime.S.opts.shake) {
        const speedV = runtime.clamp((p.spd - 92) / 50, 0, 1) * 0.06,
          a = this.shake * 0.35 + speedV;
        if (a > 0) {
          runtime.camera.position.x += (Math.random() - 0.5) * a;
          runtime.camera.position.y += (Math.random() - 0.5) * a;
          runtime.camera.position.z += (Math.random() - 0.5) * a;
        }
      }
      const finalLap = ph === 'racing' && p.lapIdx >= runtime.S.laps - 1; // subtle extra intensity on the last lap
      this.setFov(
        (this.mode === 2 ? 78 : 68) +
          runtime.clamp((p.spd - 40) / 90, 0, 1) * 10 +
          (p.boost.t > 0 ? 9 : 0) +
          (p.drift.on ? 3 : 0) +
          (p.tow.active ? runtime.clamp(p.tow.charge, 0, 1) * 2.5 : 0) +
          (finalLap ? 2 : 0),
        dt,
      );
    },
  };
}
