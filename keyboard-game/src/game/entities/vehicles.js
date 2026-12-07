/* Race grid, vehicle construction and visual updates.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeVehicles(runtime) {
  runtime.makeVehicle = function (id, pilot, isPlayer, slot) {
    const ship = runtime.makeShip(pilot);
    const v = {
      id,
      pilot,
      isPlayer,
      ship,
      g: ship.g,
      m: ship.m,
      state: 'grid',
      // grid | run | wrecked
      dist: slot[0],
      lat: slot[1],
      spd: 0,
      latV: 0,
      steerSm: 0,
      slip: 0,
      spin: 0,
      spinDir: 1,
      cap: runtime.TUNE.top,
      capMul: 1,
      rev: 0,
      integrity: 100,
      turbo: isPlayer ? runtime.DIFFS[runtime.S.diff].startTurbo : 2,
      invuln: 0,
      stun: 0,
      flash: 0,
      wreckT: 0,
      resetCd: 0,
      wallCd: 0,
      hazCd: 0,
      launchPen: 0,
      slick: 0,
      scrape: 0,
      padCd: 0,
      padChain: 0,
      padChainT: 0,
      safeDist: slot[0] - 6,
      safeT: 0,
      sparkT: 0,
      idleT: 0,
      boost: {
        kind: null,
        t: 0,
        dur: 0,
        cap: 0,
      },
      combo: 0,
      comboSet: new Set(),
      drift: {
        on: false,
        dir: 1,
        charge: 0,
        level: 0,
        grace: 0,
      },
      tow: {
        active: false,
        charge: 0,
      },
      finished: false,
      finishTime: 0,
      lapStart: 0,
      laps: [],
      lapIdx: Math.floor(slot[0] / runtime.track.L),
      cleanLap: true,
      rank: id + 1,
      stats: {
        top: 0,
        hits: 0,
        combos: 0,
        drifts: 0,
        clean: 0,
        wrecks: 0,
        corners: 0,
        cleanCorners: 0,
      },
      _s: runtime.mkSample(),
      _k: runtime.mkSample(),
      aiT: 0,
      aiIn: null,
      ai: null,
      label: null,
    };
    if (isPlayer) {
      const pl = new runtime.T.PointLight(runtime.col(pilot.color), 1.4, 60);
      pl.position.set(0, 1.5, 0);
      ship.g.add(pl);
    } else {
      v.ai = runtime.AI.params(runtime.DIFFS[runtime.S.diff]);
      v.rev = v.ai.revTarget * 0.5;
      v.label = runtime.nameSprite(pilot.name, pilot.color);
      ship.g.add(v.label);
    }
    runtime.scene.add(ship.g);
    return v;
  };
  runtime.setupRace = function () {
    for (const v of runtime.vehicles) {
      runtime.scene.remove(v.g);
      runtime.disposeObj(v.g);
    }
    runtime.vehicles = [];
    runtime.Race.order = [];
    runtime.Collide.cd.clear();
    runtime.Line.reset();
    const others = runtime.PILOTS.map((p, i) => i)
      .filter((i) => i !== runtime.S.pilot)
      .sort(() => Math.random() - 0.5);
    let oi = 0;
    for (let i = 0; i < runtime.GRID.length; i++) {
      const pi = i === runtime.PLAYER_SLOT ? runtime.S.pilot : others[oi++],
        v = runtime.makeVehicle(i, runtime.PILOTS[pi], i === runtime.PLAYER_SLOT, runtime.GRID[i]);
      runtime.vehicles.push(v);
      if (v.isPlayer) runtime.player = v;
    }
    runtime.G.raceTime = 0;
    runtime.G.timeScale = 1;
    runtime.G.bestLap = runtime.store.get('lap:' + runtime.CIRCUITS[runtime.S.circuit].id, null);
    runtime.G.sectorBest = new Array(runtime.SECTORS).fill(null);
    runtime.Cam.snap = true;
    runtime.Cam.shake = 0;
    runtime.Vis.placeAll(0, 0);
  };
  /* =====================================================================
     3. VEHICLES, VISUALS, AI
     ===================================================================== */
  runtime.GRID = [
    [-6, -4.5],
    [-6, 4.5],
    [-19, -4.5],
    [-19, 4.5],
    [-32, -4.5],
  ];
  runtime.PLAYER_SLOT = 3;
  runtime.BOOST_COL = {};
  for (const k in runtime.BOOSTS) runtime.BOOST_COL[k] = runtime.col(runtime.BOOSTS[k].color);
  runtime.DRIFT_COL = runtime.DRIFT_COLORS.map(runtime.col);
  /* ---------- Visuals: position, orientation, plume, flash ---------- */
  runtime.Vis = {
    place(v, t, dt) {
      const s = runtime.Extras.Events.sample(v, v._s),
        hover = 1.15 + Math.sin(t * 3.1 + v.id * 1.7) * 0.07;
      v.g.position.copy(s.pos).addScaledVector(s.right, v.lat).addScaledVector(s.up, hover);
      runtime.frameQuat(s, v.g.quaternion);
      if (v.stun > 0) v.spin += 12 * v.spinDir * dt;
      else v.spin = runtime.damp(v.spin, 0, 8, dt);
      v.m.rotation.z = -v.steerSm * 0.42 - v.slip * 0.5;
      v.m.rotation.y = -v.slip - runtime.clamp(v.latV, -20, 20) * 0.01 + v.spin;
      v.ship.blob.position.y = -hover + 0.12;
      const thrust =
          v.state === 'grid' ? v.rev * 1.1 : runtime.clamp(v.spd / runtime.TUNE.top, 0, 1.8),
        boosting = v.boost.t > 0,
        drifting = v.drift.on;
      const len = 0.45 + thrust * 0.58 + (boosting ? 1.45 : 0) + (drifting ? 0.34 : 0);
      for (const p of v.ship.plumes) {
        p.scale.z = len;
        p.position.z = p.userData.engineZ + 1.62 * len;
      }
      for (const p of v.ship.plumeCores) {
        p.scale.z = 0.76 + len * 0.72;
        p.position.z = p.userData.engineZ + 1.28 * len;
      }
      const pc = v.ship.plumeMat.color;
      if (boosting) pc.copy(runtime.BOOST_COL[v.boost.kind]);
      else if (drifting && v.drift.level > 0) pc.copy(runtime.DRIFT_COL[v.drift.level]);
      else pc.copy(v.ship.gc);
      v.ship.plumeMat.opacity = 0.34 + runtime.clamp(thrust, 0.0, 1) * 0.2 + (boosting ? 0.2 : 0);
      v.ship.plumeCoreMat.opacity =
        0.54 + runtime.clamp(thrust, 0, 1) * 0.18 + (boosting ? 0.18 : 0);
      v.ship.hoverMat.opacity = 0.23 + runtime.clamp(thrust, 0, 1) * 0.17 + (boosting ? 0.16 : 0);
      v.ship.underMat.opacity = 0.14 + runtime.clamp(thrust, 0, 1) * 0.13 + (boosting ? 0.13 : 0);
      for (let i = 0; i < v.ship.hoverRings.length; i++)
        v.ship.hoverRings[i].rotation.z = t * (i % 2 ? 0.8 : -0.65) + i * 0.9;
      if (v.ship.boostRing) {
        const over = boosting && v.boost.kind === 'over',
          pulse = 0.86 + 0.18 * Math.sin(t * (over ? 18 : 10) + v.id);
        v.ship.boostRing.visible = boosting;
        v.ship.boostRing.scale.setScalar(boosting ? (over ? 1.18 : 1.0) * pulse : 1);
        v.ship.boostRingMat.opacity = boosting ? (over ? 0.72 : 0.38) : 0;
        v.ship.boostRingMat.color.copy(boosting ? runtime.BOOST_COL[v.boost.kind] : v.ship.gc);
        v.ship.boostRing.rotation.z += dt * (over ? 9 : 5);
      }
      const damaged =
        v.integrity < 35 ? (0.5 + 0.5 * Math.sin(t * 26 + v.id)) * ((35 - v.integrity) / 35) : 0;
      v.ship.body.emissiveIntensity = 0.11 + (boosting ? 0.15 : 0) + damaged * 0.22 + v.flash * 4;
      v.ship.accentMat.emissiveIntensity =
        0.65 + runtime.clamp(thrust, 0, 1) * 0.38 + (boosting ? 0.65 : 0) + damaged * 0.35;
      v.ship.glass.emissiveIntensity = 0.26 + (boosting ? 0.18 : 0) + damaged * 0.12;
      v.g.visible = v.state !== 'wrecked' && !(v.isPlayer && runtime.Cam.mode === 2);
      v.m.visible = v.invuln <= 0 || v.invuln > 900 || Math.floor(t * 10) % 2 === 0;
      if (v.label) {
        const d = v.g.position.distanceTo(runtime.camera.position);
        v.label.visible = d < 140 && d > 12 && v.state !== 'wrecked';
      }
    },
    placeAll(t, dt) {
      for (const v of runtime.vehicles) this.place(v, t, dt);
    },
  };
}
