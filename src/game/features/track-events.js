/* Moving barriers, crossing cargo, storms and the service bridge.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeTrackEvents(runtime) {
  const features = runtime.Extras;
  features.Events = {
    built: false,
    enabled: false,
    group: null,
    list: [],
    storm: {
      s: 0,
      len: 135,
      on: false,
    },
    bridge: null,
    place(obj, s, lat = 0, height = 0) {
      const f = runtime.sampleTrack(s, runtime.mkSample());
      obj.position.copy(f.pos).addScaledVector(f.right, lat).addScaledVector(f.up, height);
      runtime.frameQuat(f, obj.quaternion);
      return obj;
    },
    mesh(w, h, l, color) {
      return new runtime.T.Mesh(
        new runtime.T.BoxGeometry(w, h, l),
        new runtime.T.MeshStandardMaterial({
          color: runtime.col(color),
          metalness: 0.55,
          roughness: 0.35,
          emissive: runtime.col(color),
          emissiveIntensity: 0.2,
        }),
      );
    },
    sign(text, color) {
      const tx = runtime.canvasTex(512, 96, (g, w, h) => {
        g.fillStyle = 'rgba(3,8,18,.9)';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = color;
        g.lineWidth = 5;
        g.strokeRect(2, 2, w - 4, h - 4);
        g.font = '600 28px "Chakra Petch",sans-serif';
        g.fillStyle = color;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, w / 2, h / 2);
      });
      const s = new runtime.T.Sprite(
        new runtime.T.SpriteMaterial({
          map: tx,
          transparent: true,
          depthWrite: false,
        }),
      );
      s.scale.set(23, 4.3, 1);
      return s;
    },
    build() {
      this.enabled = features.P.data.settings.events;
      if (this.built) {
        this.group.visible = this.enabled;
        return;
      }
      this.built = true;
      this.group = new runtime.T.Group();
      runtime.worldGroup.add(this.group);
      const g = this.group;
      const barrier = new runtime.T.Group();
      barrier.add(this.mesh(6.5, 2, 1.4, 0xff6b36));
      const bStrip = this.mesh(6.7, 0.15, 1.6, 0xffd063);
      bStrip.position.y = 1.1;
      barrier.add(bStrip);
      g.add(barrier);
      const cargo = new runtime.T.Group();
      cargo.add(this.mesh(5.6, 1.2, 3.6, 0x234268));
      for (let i = -1; i <= 1; i++) {
        const box = this.mesh(1.55, 1.7, 2.8, i % 2 ? 0xffb34f : 0x718499);
        box.position.set(i * 1.7, 1.3, 0);
        cargo.add(box);
      }
      for (const x of [-2.3, 2.3]) {
        const pod = this.mesh(0.55, 0.4, 4.2, 0x3ee6ff);
        pod.position.set(x, -0.6, 0);
        cargo.add(pod);
      }
      g.add(cargo);
      this.list = [
        {
          dynamic: true,
          event: 'moving',
          name: 'Shifting barrier',
          kind: 'barrier',
          s: runtime.track.L * 0.205,
          lat: 0,
          w: 6.5,
          len: 1.4,
          flash: 0,
          obj: barrier,
          enabled: true,
        },
        {
          dynamic: true,
          event: 'cargo',
          name:
            runtime.CIRCUITS[runtime.S.circuit].kind === 'ice'
              ? 'Supply drone crossing'
              : 'Cargo crossing',
          kind: 'barrier',
          s: runtime.track.L * 0.645,
          lat: -30,
          w: 5.6,
          len: 3.6,
          flash: 0,
          obj: cargo,
          enabled: true,
        },
      ];
      for (const h of this.list) {
        runtime.Hazards.list.push(h);
        const sign = this.sign(
          h.event === 'moving' ? 'CAUTION // MOVING BARRIER' : 'CAUTION // CROSSING TRAFFIC',
          '#ffb65b',
        );
        this.place(sign, h.s - 50, 0, 12);
        g.add(sign);
      }
      this.storm.s = runtime.track.L * 0.815;
      const lightning = new runtime.T.Group();
      this.place(lightning, this.storm.s, 0, 0);
      g.add(lightning);
      this.storm.obj = lightning;
      const verts = [];
      for (let k = 0; k < 5; k++) {
        let x = -14 + k * 7,
          y = 16,
          z = (k - 2) * 22;
        for (let j = 0; j < 6; j++) {
          const nx = x + Math.sin(k * 13 + j * 7) * 2.5,
            ny = y - 2.4;
          verts.push(x, y, z, nx, ny, z + 2);
          x = nx;
          y = ny;
        }
      }
      const geo = new runtime.T.BufferGeometry();
      geo.setAttribute('position', new runtime.T.Float32BufferAttribute(verts, 3));
      this.storm.bolt = new runtime.T.LineSegments(
        geo,
        new runtime.T.LineBasicMaterial({
          color: 0xafc7ff,
          transparent: true,
          opacity: 0.8,
          blending: runtime.T.AdditiveBlending,
        }),
      );
      lightning.add(this.storm.bolt);
      const stormSign = this.sign('ION STORM // UNSTABLE GRIP', '#bda4ff');
      this.place(stormSign, this.storm.s - 95, 0, 13);
      g.add(stormSign);
      // An actual alternate road: a shorter elevated service bridge with timed entry.
      const start = runtime.track.L * 0.332,
        end = runtime.track.L * 0.438,
        a = runtime.sampleTrack(start, runtime.mkSample()),
        b = runtime.sampleTrack(end, runtime.mkSample());
      const p0 = a.pos.clone().addScaledVector(a.right, -9),
        p4 = b.pos.clone().addScaledVector(b.right, -9),
        span = end - start;
      const p1 = p0
          .clone()
          .addScaledVector(a.tan, span * 0.12)
          .add(new runtime.T.Vector3(0, 8, 0)),
        p3 = p4
          .clone()
          .addScaledVector(b.tan, -span * 0.12)
          .add(new runtime.T.Vector3(0, 8, 0));
      const curve = new runtime.T.CubicBezierCurve3(p0, p1, p3, p4);
      curve.arcLengthDivisions = 300;
      curve.updateArcLengths();
      this.bridge = {
        start,
        end,
        span,
        curve,
        length: curve.getLength(),
        open: true,
      };
      const pos = [],
        ix = [],
        edges = [[], []],
        n = 72;
      for (let i = 0; i <= n; i++) {
        const q = i / n,
          p = curve.getPointAt(q),
          tan = curve.getTangentAt(q),
          right = new runtime.T.Vector3().crossVectors(tan, runtime.WORLD_UP).normalize();
        for (const side of [-1, 1]) {
          const v = p.clone().addScaledVector(right, side * 4);
          pos.push(v.x, v.y + 0.07, v.z);
          edges[side < 0 ? 0 : 1].push(v);
        }
        if (i < n) {
          const j = i * 2;
          ix.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
        }
      }
      const roadGeo = new runtime.T.BufferGeometry();
      roadGeo.setAttribute('position', new runtime.T.Float32BufferAttribute(pos, 3));
      roadGeo.setIndex(ix);
      roadGeo.computeVertexNormals();
      g.add(
        new runtime.T.Mesh(
          roadGeo,
          new runtime.T.MeshStandardMaterial({
            color: runtime.col(0x15293d),
            metalness: 0.7,
            roughness: 0.4,
            side: runtime.T.DoubleSide,
          }),
        ),
      );
      for (const edge of edges) {
        const geo = new runtime.T.BufferGeometry().setFromPoints(edge);
        g.add(
          new runtime.T.Line(
            geo,
            new runtime.T.LineBasicMaterial({
              color: 0x4fffe0,
            }),
          ),
        );
      }
      this.bridge.gate = this.mesh(7.5, 0.16, 0.35, 0x58ffd6);
      this.place(this.bridge.gate, start, -9, 3.6);
      g.add(this.bridge.gate);
      const gateSign = this.sign('SERVICE BRIDGE // LEFT LANE', '#67ffe1');
      this.place(gateSign, start - 58, -5, 11);
      g.add(gateSign);
      this.group.visible = this.enabled;
      this.tick();
    },
    tick() {
      if (!this.built) return;
      const t = runtime.G.raceTime;
      this.group.visible = this.enabled;
      for (const h of this.list) {
        h.enabled = this.enabled;
        if (h.event === 'moving') h.lat = Math.sin(t * 0.42) * 7.1;
        else h.lat = -31 + (((t + 6) % 22) / 22) * 62;
        h.obj.visible = this.enabled;
        this.place(h.obj, h.s, h.lat, h.event === 'cargo' ? 1.5 : 1);
      }
      this.storm.on = this.enabled && (t + 5) % 25 < 10;
      this.storm.obj.visible = this.storm.on;
      if (this.storm.on) {
        this.storm.bolt.material.opacity = 0.2 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 31), 5);
        this.storm.bolt.rotation.y = Math.sin(t * 0.8) * 0.08;
      }
      this.bridge.open = this.enabled && (t + 3) % 22 < 12;
      this.bridge.gate.material.color.copy(runtime.col(this.bridge.open ? 0x58ffd6 : 0xff5162));
      this.bridge.gate.material.emissive.copy(this.bridge.gate.material.color);
    },
    sample(v, out) {
      if (!v.route || !this.bridge) return runtime.sampleTrack(v.dist, out);
      const r = this.bridge,
        q = runtime.clamp((v.dist - v.route.start) / r.span, 0, 1),
        p = r.curve.getPointAt(q),
        tan = r.curve.getTangentAt(q);
      out.pos.copy(p);
      out.tan.copy(tan);
      out.right.crossVectors(tan, runtime.WORLD_UP).normalize();
      out.up.crossVectors(out.right, tan).normalize();
      out.k = 0;
      return out;
    },
    vehicle(v, oldDist, dt) {
      if (!this.enabled || v.state !== 'run' || v.finished) {
        v.storm = false;
        return;
      }
      const r = this.bridge,
        lap = Math.floor(v.dist / runtime.track.L),
        sp = ((v.dist % runtime.track.L) + runtime.track.L) % runtime.track.L;
      v.storm =
        this.storm.on &&
        !v.route &&
        Math.abs(runtime.gapAhead(this.storm.s, v.dist)) < this.storm.len / 2;
      if (v.route) {
        const covered = Math.max(0, v.dist - oldDist),
          ratio = r.span / r.length;
        v.dist += covered * (ratio - 1);
        if (v.dist >= v.route.start + r.span) {
          v.route = null;
          v.lat = runtime.clamp(v.lat - 9, -12, 12);
          if (v.isPlayer) features.notice('Service bridge cleared', 'good');
        }
      } else if (
        this.bridge.open &&
        lap >= 0 &&
        sp >= r.start &&
        sp < r.start + Math.max(2, v.spd * dt * 1.6) &&
        v.lat < -6.7 &&
        v.lastBridgeLap !== lap
      ) {
        v.lastBridgeLap = lap;
        v.route = {
          start: lap * runtime.track.L + r.start,
        };
        v.lat += 9;
        v.latV *= 0.3;
        if (v.isPlayer) features.notice('Secret route // service bridge', 'good');
      }
    },
    info() {
      if (!this.enabled) return 'Track events off';
      if (!runtime.player) return 'Track systems online';
      if (runtime.player.route) return 'SERVICE BRIDGE // alternate route';
      if (runtime.player.storm) return 'ION STORM // grip reduced';
      const candidates = this.list.map((h) => ({
        d: runtime.gapAhead(runtime.player.dist, h.s),
        text: h.name,
      }));
      candidates.push({
        d: runtime.gapAhead(runtime.player.dist, this.storm.s - this.storm.len / 2),
        text: this.storm.on ? 'Ion storm active' : 'Storm zone clear',
      });
      candidates.push({
        d: runtime.gapAhead(runtime.player.dist, this.bridge.start),
        text: this.bridge.open ? 'Service bridge OPEN · keep left' : 'Service bridge CLOSED',
      });
      const next = candidates.filter((x) => x.d > 0).sort((a, b) => a.d - b.d)[0];
      return next
        ? next.text.toUpperCase() + ' · ' + Math.round(next.d / 10) * 10 + ' m'
        : 'Track systems online';
    },
  };
}
