/* Record, save and render a personal-best lap.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeGhost(runtime) {
  const features = runtime.Extras;
  features.Ghost = {
    model: null,
    best: null,
    samples: [],
    valid: true,
    clock: 0,
    delta: null,
    recording: false,
    reset() {
      if (this.model) {
        runtime.scene.remove(this.model);
        runtime.disposeObj(this.model);
        this.model = null;
      }
      this.best =
        features.P.data.ghosts[
          features.P.ghostKey(runtime.CIRCUITS[runtime.S.circuit].id, runtime.S.diff)
        ] || null;
      this.samples = [];
      this.clock = 0;
      this.valid = true;
      this.recording = false;
      this.delta = null;
      if (!features.P.data.settings.ghost || !this.best) return;
      this.createModel();
    },
    createModel() {
      if (this.model) {
        runtime.scene.remove(this.model);
        runtime.disposeObj(this.model);
        this.model = null;
      }
      if (!features.P.data.settings.ghost || !this.best) return;
      const model = window.HoverlineFleet.create(this.best.pilot, this.best.loadout);
      model.traverse((o) => {
        if (o.material) {
          o.material = o.material.clone();
          o.material.transparent = true;
          o.material.opacity = 0.24;
          o.material.depthWrite = false;
          o.material.color?.set(0x71edff);
          if (o.material.emissive) o.material.emissive.set(0x1d8caa);
        }
      });
      const label = runtime.nameSprite('PB ' + this.best.pilot.toUpperCase(), 0x79eaff);
      label.position.y = 2.7;
      model.add(label);
      runtime.scene.add(model);
      model.visible = false;
      this.model = model;
    },
    begin() {
      this.samples = [[0, 0, runtime.player.lat, runtime.player.steerSm, runtime.player.slip, 0]];
      this.clock = 0;
      this.valid = true;
      this.recording = true;
    },
    capture(dt) {
      if (
        !this.recording ||
        !runtime.player ||
        runtime.player.finished ||
        runtime.G.phase !== 'racing'
      )
        return;
      this.clock -= dt;
      if (this.clock > 0) return;
      this.clock = 0.125;
      const t = runtime.G.raceTime - runtime.player.lapStart,
        s = runtime.player.dist - runtime.player.lapIdx * runtime.track.L;
      this.samples.push([
        +t.toFixed(3),
        +s.toFixed(3),
        +runtime.player.lat.toFixed(3),
        +runtime.player.steerSm.toFixed(3),
        +runtime.player.slip.toFixed(3),
        runtime.player.route ? 1 : 0,
      ]);
    },
    complete(time) {
      if (this.valid && this.recording && time > 10 && this.samples.length > 8) {
        const samples = [
          ...this.samples,
          [
            +time.toFixed(3),
            +runtime.track.L.toFixed(3),
            runtime.player.lat,
            runtime.player.steerSm,
            runtime.player.slip,
            0,
          ],
        ];
        const ghost = {
          pilot: runtime.player.pilot.id,
          time,
          samples,
          loadout: features.P.loadout(runtime.player.pilot.id),
          events: features.Events.enabled,
        };
        if (features.P.saveGhost(runtime.CIRCUITS[runtime.S.circuit].id, runtime.S.diff, ghost)) {
          this.best = ghost;
          this.createModel();
          features.notice('Personal best ghost saved', 'good');
        }
      }
      this.begin();
    },
    render() {
      if (
        !this.model ||
        !this.best ||
        !features.P.data.settings.ghost ||
        !runtime.player ||
        runtime.player.lapIdx < 0 ||
        !['racing', 'paused', 'finishing'].includes(runtime.G.phase)
      ) {
        if (this.model) this.model.visible = false;
        return;
      }
      const t = runtime.G.raceTime - runtime.player.lapStart,
        list = this.best.samples;
      if (t > this.best.time) {
        this.model.visible = false;
        return;
      }
      let lo = 0,
        hi = list.length - 1;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (list[mid][0] <= t) lo = mid;
        else hi = mid;
      }
      const a = list[lo],
        b = list[Math.min(lo + 1, list.length - 1)],
        f = runtime.clamp((t - a[0]) / Math.max(0.001, b[0] - a[0]), 0, 1),
        s = runtime.lerp(a[1], b[1], f),
        lat = runtime.lerp(a[2], b[2], f),
        fake = {
          dist: s,
          route:
            a[5] && features.Events.bridge
              ? {
                  start: features.Events.bridge.start,
                }
              : null,
        };
      const frame = features.Events.sample(fake, runtime.mkSample());
      this.model.position
        .copy(frame.pos)
        .addScaledVector(frame.right, lat)
        .addScaledVector(frame.up, 1.15);
      runtime.frameQuat(frame, this.model.quaternion);
      this.model.visible = true;
      const at = runtime.player.dist - runtime.player.lapIdx * runtime.track.L;
      let idx = list.findIndex((a) => a[1] >= at);
      if (idx > 0) {
        const p = list[idx - 1],
          n = list[idx],
          frac = runtime.clamp((at - p[1]) / Math.max(0.001, n[1] - p[1]), 0, 1);
        this.delta = t - runtime.lerp(p[0], n[0], frac);
      } else this.delta = 0;
    },
  };
}
