/* Recorded finish playback, precise classification and the podium scene.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeFinish(runtime) {
  const features = runtime.Extras;
  features.Finish = {
    tape: [],
    sampleAt: 0,
    playhead: 0,
    replaying: false,
    repeat: false,
    result: null,
    podium: null,
    hold: 0,
    saved: null,
    raceComposer: null,
    reset() {
      this.tape = [];
      this.sampleAt = 0;
      this.replaying = false;
      this.repeat = false;
      this.result = null;
      this.hold = 0;
      features.unlocks = [];
      if (this.podium) {
        runtime.scene.remove(this.podium);
        runtime.disposeObj(this.podium);
        this.podium = null;
      }
      if (this.raceComposer) {
        runtime.composer = this.raceComposer;
        this.raceComposer = null;
        runtime.resize();
      }
      runtime.worldGroup.visible = true;
      runtime.applyBackground();
      runtime.scene.fog = new runtime.T.Fog(
        runtime.col(runtime.CIRCUITS[runtime.S.circuit].fog),
        260,
        2300,
      );
      if (runtime.FX.points) runtime.FX.points.visible = true;
      runtime.camera.children.forEach((o) => (o.visible = true));
      if (features.Ghost.model) features.Ghost.model.visible = features.P.data.settings.ghost;
      features.post('hoverline:finish-reset');
    },
    capture(dt) {
      if (!['racing', 'finishing'].includes(runtime.G.phase)) return;
      this.sampleAt -= dt;
      if (this.sampleAt > 0) return;
      this.sampleAt = 0.08;
      this.tape.push({
        t: runtime.G.raceTime,
        poses: runtime.vehicles.map((v) => ({
          p: v.g.position.toArray(),
          q: v.g.quaternion.toArray(),
          r: v.m.rotation.toArray().slice(0, 3),
          visible: v.g.visible,
          shield: v.abilityMesh.visible,
          plume: v.ship.plumes[0]?.scale.z || 1,
          plumeColor: v.ship.plumeMat.color.getHex(),
          boost: v.ship.boostRing.visible,
        })),
      });
      while (this.tape.length > 105) this.tape.shift();
    },
    start(repeat = false) {
      if (this.tape.length < 2) {
        this.complete();
        return;
      }
      this.repeat = repeat;
      this.replaying = true;
      this.playhead = this.tape[0].t;
      this.hold = 0;
      runtime.G.phase = 'replay';
      runtime.G.timeScale = 1;
      if (this.raceComposer) {
        runtime.composer = this.raceComposer;
        runtime.resize();
      }
      runtime.worldGroup.visible = true;
      runtime.applyBackground();
      runtime.scene.fog = new runtime.T.Fog(
        runtime.col(runtime.CIRCUITS[runtime.S.circuit].fog),
        260,
        2300,
      );
      if (this.podium) this.podium.visible = false;
      if (features.Ghost.model) features.Ghost.model.visible = false;
      runtime.vehicles.forEach((v) => (v.trail.visible = false));
      if (runtime.FX.points) runtime.FX.points.visible = false;
      runtime.camera.children.forEach((o) => (o.visible = false));
      runtime.show('touch', false);
      runtime.sfx.engine(0, false);
      features.post('hoverline:replay', {
        show: true,
        photo: this.photo(),
        duration: this.tape.at(-1).t - this.tape[0].t,
      });
    },
    photo() {
      const times = runtime.Race.order
        .filter((v) => v !== runtime.player)
        .map((v) => Math.abs(v.finishTime - runtime.player.finishTime));
      return times.length ? Math.min(...times) : null;
    },
    update(dt) {
      if (!this.repeat) {
        // Settle rivals with real AI/physics while the recorded finish is on screen.
        const phase = runtime.G.phase,
          sound = runtime.S.opts.sound;
        runtime.G.phase = 'finishing';
        runtime.S.opts.sound = false;
        const n = Math.ceil(dt * 12 * 90),
          h = (dt * 12) / Math.max(1, n);
        for (let i = 0; i < n; i++) runtime.Race.sim(h);
        runtime.G.phase = phase;
        runtime.S.opts.sound = sound;
      }
      this.playhead += dt * 0.65;
      const list = this.tape,
        last = list.at(-1);
      let i = 0;
      while (i < list.length - 2 && list[i + 1].t < this.playhead) i++;
      const settledTime = runtime.G.raceTime;
      runtime.G.raceTime = this.playhead;
      features.Events.tick();
      runtime.G.raceTime = settledTime;
      const a = list[i],
        b = list[Math.min(i + 1, list.length - 1)],
        f = runtime.clamp((this.playhead - a.t) / Math.max(0.001, b.t - a.t), 0, 1);
      runtime.vehicles.forEach((v, j) => {
        const x = a.poses[j],
          y = b.poses[j];
        v.g.position.fromArray(x.p).lerp(new runtime.T.Vector3().fromArray(y.p), f);
        v.g.quaternion.fromArray(x.q).slerp(new runtime.T.Quaternion().fromArray(y.q), f);
        v.m.rotation.set(...x.r);
        v.g.visible = x.visible;
        v.m.visible = true;
        v.abilityMesh.visible = x.shield;
        v.ship.plumeMat.color.setHex(x.plumeColor);
        for (const p of v.ship.plumes) {
          p.scale.z = x.plume;
          p.position.z = p.userData.engineZ + 1.62 * x.plume;
        }
        for (const p of v.ship.plumeCores) {
          p.scale.z = 0.76 + x.plume * 0.72;
          p.position.z = p.userData.engineZ + 1.28 * x.plume;
        }
        v.ship.boostRing.visible = x.boost;
        if (v.label) v.label.visible = false;
      });
      const p = runtime.player.g.position,
        s = runtime.sampleTrack(0, runtime.mkSample()),
        u = runtime.clamp((this.playhead - list[0].t) / Math.max(0.1, last.t - list[0].t), 0, 1);
      runtime.camera.up.copy(runtime.WORLD_UP);
      runtime.camera.position
        .copy(p)
        .addScaledVector(s.right, 12)
        .addScaledVector(s.tan, 4)
        .addScaledVector(s.up, 3.6);
      runtime.camera.lookAt(p.clone().addScaledVector(s.up, 0.5));
      runtime.Cam.setFov(48, dt);
      if (this.playhead >= last.t) {
        this.hold += dt;
        if (this.hold > 0.8) this.complete();
      }
      features.post('hoverline:replay-progress', {
        progress: u,
      });
    },
    complete() {
      if (!this.result) {
        const phase = runtime.G.phase,
          sound = runtime.S.opts.sound;
        runtime.G.phase = 'finishing';
        runtime.S.opts.sound = false;
        for (let i = 0; i < 7200 && runtime.Race.order.length < runtime.vehicles.length; i++)
          runtime.Race.sim(1 / 60);
        runtime.G.phase = phase;
        runtime.S.opts.sound = sound;
      }
      this.replaying = false;
      runtime.G.phase = 'results';
      runtime.G.timeScale = 1;
      runtime.sfx.engine(0, false);
      runtime.show('hud', false);
      runtime.show('touch', false);
      runtime.show('results', false);
      runtime.HUD.reset();
      if (!this.result) {
        const list = [...runtime.Race.order]
            .sort((a, b) => a.finishTime - b.finishTime || a.id - b.id)
            .concat(runtime.vehicles.filter((v) => !v.finished).sort((a, b) => b.dist - a.dist)),
          rank = list.indexOf(runtime.player) + 1;
        features.record('finish', {
          rank,
          track: runtime.CIRCUITS[runtime.S.circuit].id,
          pilot: runtime.player.pilot.id,
          topSpeed: runtime.player.stats.top * 3.6,
        });
        const prev = runtime.store.get(
            'race:' +
              runtime.CIRCUITS[runtime.S.circuit].id +
              ':' +
              runtime.S.diff +
              ':' +
              runtime.S.laps,
            null,
          ),
          pb = prev === null || runtime.player.finishTime < prev;
        if (pb)
          runtime.store.set(
            'race:' +
              runtime.CIRCUITS[runtime.S.circuit].id +
              ':' +
              runtime.S.diff +
              ':' +
              runtime.S.laps,
            runtime.player.finishTime,
          );
        this.result = {
          rank,
          pilot: runtime.player.pilot.id,
          track: runtime.CIRCUITS[runtime.S.circuit].name,
          difficulty: runtime.DIFFS[runtime.S.diff].name,
          time: runtime.player.finishTime,
          best: runtime.player.laps.length ? Math.min(...runtime.player.laps) : 0,
          pb,
          laps: [...runtime.player.laps],
          stats: {
            ...runtime.player.stats,
          },
          photoGap: this.photo(),
          unlocks: [...new Set(features.unlocks)],
          rows: list.map((v, i) => ({
            id: v.pilot.id,
            name: v.pilot.name,
            rank: i + 1,
            time: v.finished ? v.finishTime : null,
            dnf: !v.finished,
            player: v.isPlayer,
            color: runtime.hexCss(v.pilot.color),
          })),
        };
      }
      this.showPodium();
      features.post('hoverline:replay', {
        show: false,
      });
      features.post('hoverline:finish', {
        data: this.result,
      });
    },
    showPodium() {
      runtime.worldGroup.visible = false;
      runtime.vehicles.forEach((v) => {
        v.g.visible = false;
        v.trail.visible = false;
      });
      if (features.Ghost.model) features.Ghost.model.visible = false;
      if (runtime.FX.points) runtime.FX.points.visible = false;
      runtime.camera.children.forEach((o) => (o.visible = false));
      if (runtime.composer) this.raceComposer = runtime.composer;
      runtime.composer = null;
      runtime.scene.background = new runtime.T.Color(0x050c1c);
      runtime.scene.fog = null;
      if (this.podium) {
        this.podium.visible = true;
        return;
      }
      const group = (this.podium = new runtime.T.Group());
      runtime.scene.add(group);
      group.add(new runtime.T.HemisphereLight(0xd5eaff, 0x101128, 1.4));
      const key = new runtime.T.DirectionalLight(0xffffff, 2);
      key.position.set(-8, 12, 9);
      group.add(key);
      const rim = new runtime.T.DirectionalLight(0x4fdcff, 2);
      rim.position.set(10, 4, -8);
      group.add(rim);
      const positions = [
        {
          x: 0,
          h: 2.4,
        },
        {
          x: -7,
          h: 1.3,
        },
        {
          x: 7,
          h: 0.7,
        },
      ];
      for (let i = 0; i < 3; i++) {
        const row = this.result.rows[i],
          p = positions[i],
          mat = new runtime.T.MeshStandardMaterial({
            color: runtime.col(i === 0 ? 0x253a4a : 0x162535),
            metalness: 0.75,
            roughness: 0.35,
          });
        const base = new runtime.T.Mesh(new runtime.T.CylinderGeometry(3.8, 4, p.h, 48), mat);
        base.position.set(p.x, p.h / 2, 0);
        group.add(base);
        const ring = new runtime.T.Mesh(
          new runtime.T.TorusGeometry(3.75, 0.035, 6, 64).rotateX(Math.PI / 2),
          new runtime.T.MeshBasicMaterial({
            color: i === 0 ? 0xffcf69 : 0x4acdf5,
          }),
        );
        ring.position.set(p.x, p.h + 0.04, 0);
        group.add(ring);
        const ship = window.HoverlineFleet.create(
          row.id,
          row.player
            ? features.P.loadout(row.id)
            : {
                paint: 'pilot',
                trail: 'pilot',
                effect: 'pulse',
                number: features.D.ids.indexOf(row.id) + 1,
              },
        );
        ship.position.set(p.x, p.h + 1, 0);
        ship.rotation.y = 0.3;
        group.add(ship);
        const label = features.Events.sign(
          String(i + 1).padStart(2, '0') + ' // ' + row.name.toUpperCase(),
          i === 0 ? '#ffcf69' : '#97dfff',
        );
        label.scale.set(4.8, 0.9, 1);
        label.position.set(p.x, p.h - 0.1, 3.9);
        group.add(label);
      }
      const floor = new runtime.T.Mesh(
        new runtime.T.CircleGeometry(35, 64).rotateX(-Math.PI / 2),
        new runtime.T.MeshStandardMaterial({
          color: runtime.col(0x0b1827),
          metalness: 0.7,
          roughness: 0.25,
        }),
      );
      floor.position.y = -0.04;
      group.add(floor);
    },
    podiumCamera(dt) {
      this.hold += dt;
      runtime.camera.up.copy(runtime.WORLD_UP);
      runtime.camera.position.set(Math.sin(this.hold * 0.09) * 2, 9.8, 24);
      runtime.camera.lookAt(0, 1.8, 0);
      runtime.Cam.setFov(48, dt);
    },
  };
}
