/* Particles, drift sparks and speed effects.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeEffects(runtime) {
  /* =====================================================================
     4. FX, INPUT, AUDIO, CAMERA
     ===================================================================== */
  runtime.FX = {
    N: runtime.SMALL ? 200 : 320,
    head: 0,
    _p: new runtime.T.Vector3(),
    init() {
      const N = this.N;
      this.pos = new Float32Array(N * 3);
      this.col = new Float32Array(N * 3);
      this.vel = new Float32Array(N * 3);
      this.base = new Float32Array(N * 3);
      this.life = new Float32Array(N);
      this.max = new Float32Array(N);
      for (let i = 0; i < N; i++) this.pos[3 * i + 1] = -1e4;
      const g = new runtime.T.BufferGeometry();
      g.setAttribute('position', new runtime.T.BufferAttribute(this.pos, 3));
      g.setAttribute('color', new runtime.T.BufferAttribute(this.col, 3));
      this.points = new runtime.T.Points(
        g,
        new runtime.T.PointsMaterial({
          size: 3.4,
          sizeAttenuation: false,
          vertexColors: true,
          transparent: true,
          blending: runtime.T.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      this.points.frustumCulled = false;
      runtime.scene.add(this.points);
      // speed lines + dust attached to the camera
      this.SL = runtime.SMALL ? 64 : 120;
      this.slPos = new Float32Array(this.SL * 6);
      this.slData = [];
      for (let i = 0; i < this.SL; i++)
        this.slData.push({
          a: runtime.rand(0, runtime.TAU),
          r: runtime.rand(3.5, 10),
          z: -runtime.rand(4, 110),
        });
      this.slGeo = new runtime.T.BufferGeometry();
      this.slGeo.setAttribute('position', new runtime.T.BufferAttribute(this.slPos, 3));
      this.slMat = new runtime.T.LineBasicMaterial({
        color: 0xcfe9ff,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
        blending: runtime.T.AdditiveBlending,
      });
      const sl = new runtime.T.LineSegments(this.slGeo, this.slMat);
      sl.frustumCulled = false;
      runtime.camera.add(sl);
      this.DN = runtime.SMALL ? 180 : 320;
      this.dPos = new Float32Array(this.DN * 3);
      for (let i = 0; i < this.DN; i++) {
        this.dPos[3 * i] = runtime.rand(-40, 40);
        this.dPos[3 * i + 1] = runtime.rand(-22, 22);
        this.dPos[3 * i + 2] = -runtime.rand(4, 140);
      }
      this.dGeo = new runtime.T.BufferGeometry();
      this.dGeo.setAttribute('position', new runtime.T.BufferAttribute(this.dPos, 3));
      const dust = new runtime.T.Points(
        this.dGeo,
        new runtime.T.PointsMaterial({
          color: 0xbfe0ff,
          size: 2,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.55,
          fog: false,
          depthWrite: false,
        }),
      );
      dust.frustumCulled = false;
      runtime.camera.add(dust);
    },
    sparks(p, n, hex, speed) {
      const c = runtime.col(hex),
        N = this.N;
      for (let k = 0; k < n; k++) {
        const i = this.head;
        this.head = (this.head + 1) % N;
        const o = i * 3,
          a = runtime.rand(0, runtime.TAU),
          sp = runtime.rand(0.4, 1) * speed;
        this.pos[o] = p.x + runtime.rand(-0.6, 0.6);
        this.pos[o + 1] = p.y + runtime.rand(-0.3, 0.5);
        this.pos[o + 2] = p.z + runtime.rand(-0.6, 0.6);
        this.vel[o] = Math.cos(a) * sp;
        this.vel[o + 1] = runtime.rand(0.2, 1) * sp * 0.7;
        this.vel[o + 2] = Math.sin(a) * sp;
        this.base[o] = c.r;
        this.base[o + 1] = c.g;
        this.base[o + 2] = c.b;
        this.life[i] = this.max[i] = runtime.rand(0.3, 0.8);
      }
    },
    vignette(a) {
      const v = runtime.$('vig');
      v.style.setProperty('--vi', a);
      v.classList.remove('hit');
      void v.offsetWidth;
      v.classList.add('hit');
    },
    /* per-ship emitters: drift sparks, wall scrape, damage sputter */
    vehicles(dt) {
      if (runtime.G.phase !== 'racing' && runtime.G.phase !== 'finishing') return;
      for (const v of runtime.vehicles) {
        if (v.state !== 'run') continue;
        const s = v._s,
          p = this._p;
        v.sparkT += dt;
        if (v.drift.on && v.sparkT > 0.03) {
          v.sparkT = 0;
          p.copy(v.g.position)
            .addScaledVector(s.tan, -2.6)
            .addScaledVector(s.right, v.drift.dir * -0.9);
          this.sparks(p, 2, runtime.DRIFT_COLORS[Math.max(1, v.drift.level)], 12);
        } else if (v.scrape > 0 && v.sparkT > 0.04) {
          v.sparkT = 0;
          p.copy(v.g.position).addScaledVector(s.right, Math.sign(v.lat) * 1.6);
          this.sparks(p, 2, 0xffd070, 14);
        } else if (v.integrity < 30 && Math.random() < dt * 4)
          this.sparks(v.g.position, 3, 0xff8a3c, 10);
      }
    },
    update(dt, spd, boosting) {
      const N = this.N;
      for (let i = 0; i < N; i++) {
        if (this.life[i] <= 0) continue;
        const o = i * 3;
        this.life[i] -= dt;
        if (this.life[i] <= 0) {
          this.pos[o + 1] = -1e4;
          this.col[o] = this.col[o + 1] = this.col[o + 2] = 0;
          continue;
        }
        this.pos[o] += this.vel[o] * dt;
        this.pos[o + 1] += this.vel[o + 1] * dt;
        this.pos[o + 2] += this.vel[o + 2] * dt;
        this.vel[o + 1] -= 30 * dt;
        const f = this.life[i] / this.max[i];
        this.col[o] = this.base[o] * f;
        this.col[o + 1] = this.base[o + 1] * f;
        this.col[o + 2] = this.base[o + 2] * f;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
      // speed lines and dust
      const inten = runtime.clamp((spd - 48) / 78, 0, 1) * (runtime.Cam.mode === 2 ? 0.7 : 1),
        len = spd * 0.05 * (boosting ? 1.28 : 1);
      this.slMat.opacity = inten * (boosting ? 0.72 : 0.42);
      if (runtime.player && runtime.player.boost.t > 0)
        this.slMat.color.copy(runtime.BOOST_COL[runtime.player.boost.kind]);
      else this.slMat.color.set(0xcfe9ff).convertSRGBToLinear();
      for (let i = 0; i < this.SL; i++) {
        const d = this.slData[i];
        d.z += spd * 0.55 * dt;
        if (d.z > -3) {
          d.z = -runtime.rand(90, 115);
          d.a = runtime.rand(0, runtime.TAU);
          d.r = runtime.rand(3.5, 10);
        }
        const x = Math.cos(d.a) * d.r,
          y = Math.sin(d.a) * d.r * 0.6,
          o = i * 6;
        this.slPos[o] = x;
        this.slPos[o + 1] = y;
        this.slPos[o + 2] = d.z;
        this.slPos[o + 3] = x;
        this.slPos[o + 4] = y;
        this.slPos[o + 5] = d.z - len;
      }
      this.slGeo.attributes.position.needsUpdate = true;
      const ice = runtime.CIRCUITS[runtime.S.circuit].kind === 'ice';
      for (let i = 0; i < this.DN; i++) {
        const o = 3 * i;
        this.dPos[o + 2] += spd * 0.8 * dt;
        if (ice) {
          this.dPos[o] -= (7 + spd * 0.025) * dt;
          this.dPos[o + 1] -= 3.2 * dt;
        }
        if (this.dPos[o + 2] > -3 || this.dPos[o + 1] < -22 || this.dPos[o] < -48) {
          this.dPos[o] = runtime.rand(-40, 46);
          this.dPos[o + 1] = runtime.rand(-22, 22);
          this.dPos[o + 2] = -runtime.rand(100, 145);
        }
      }
      this.dGeo.attributes.position.needsUpdate = true;
    },
  };
}
