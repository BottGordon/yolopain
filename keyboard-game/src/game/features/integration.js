/* Connect career features to vehicles, physics, AI, input and audio.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeFeatureIntegration(runtime) {
  const features = runtime.Extras;
  // Initialize per-ship abilities, cosmetic trails and individual AI behaviours.
  features.makeBase = runtime.makeVehicle;
  runtime.makeVehicle = function (id, pilot, isPlayer, slot) {
    const v = features.makeBase(id, pilot, isPlayer, slot);
    v.basePilot = {
      ...pilot,
    };
    v.pilot = {
      ...pilot,
    };
    v.ability = {
      active: 0,
      cooldown: isPlayer ? 0 : 6 + id * 2,
    };
    v.route = null;
    v.lastBridgeLap = -1;
    if (v.ai)
      Object.assign(v.ai, features.D.rivals[pilot.id], {
        revTarget: pilot.id === 'lia' ? 0.84 : v.ai.revTarget,
        react: pilot.id === 'lia' ? 0.05 : v.ai.react,
      });
    const c = features.P.loadout(pilot.id),
      trail = features.D.trails.find((t) => t.id === c.trail);
    v.loadout = isPlayer
      ? c
      : {
          paint: 'pilot',
          trail: 'pilot',
          effect: 'pulse',
          number: features.D.ids.indexOf(pilot.id) + 1,
        };
    if (isPlayer && trail?.color) {
      v.ship.gc.set(trail.color);
      v.ship.hoverMat.color.copy(v.ship.gc);
      v.ship.underMat.color.copy(v.ship.gc);
    }
    const shield = new runtime.T.Mesh(
      new runtime.T.SphereGeometry(3.6, 20, 12),
      new runtime.T.MeshBasicMaterial({
        color: features.D.abilities[pilot.id].color,
        transparent: true,
        opacity: 0.1,
        wireframe: true,
        depthWrite: false,
        blending: runtime.T.AdditiveBlending,
      }),
    );
    shield.scale.set(1, 0.48, 1.1);
    shield.visible = false;
    v.g.add(shield);
    v.abilityMesh = shield;
    const N = runtime.SMALL ? 15 : 25,
      geo = new runtime.T.BufferGeometry(),
      buf = new Float32Array(N * 6);
    geo.setAttribute('position', new runtime.T.BufferAttribute(buf, 3));
    const mat = new runtime.T.LineBasicMaterial({
      color: v.ship.gc,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: runtime.T.AdditiveBlending,
    });
    v.trail = new runtime.T.LineSegments(geo, mat);
    v.trail.frustumCulled = false;
    runtime.scene.add(v.trail);
    v.trailData = {
      buf,
      points: [],
      N,
    };
    return v;
  };
  features.setupBase = runtime.setupRace;
  runtime.setupRace = function () {
    for (const v of runtime.vehicles)
      if (v.trail) {
        runtime.scene.remove(v.trail);
        runtime.disposeObj(v.trail);
      }
    features.setupBase();
    features.Events.build();
    features.Events.tick();
    features.Ghost.reset();
    features.Finish.reset();
  };
  features.damageBase = runtime.Combat.damage;
  runtime.Combat.damage = function (v, amount, force, kind) {
    if (features.active(v, 'dom') || features.active(v, 'gail')) return;
    if (features.active(v, 'xav')) amount *= 0.5;
    if (
      features.impactAttacker &&
      features.active(features.impactAttacker, 'ethan') &&
      kind === 'shunt'
    ) {
      amount *= 2;
      v.stun = Math.max(v.stun, 0.85);
    }
    return features.damageBase.call(this, v, amount, force, kind);
  };
  for (const name of ['reset', 'unstick', 'respawn']) {
    const base = runtime.Combat[name];
    runtime.Combat[name] = function (v, ...args) {
      v.cleanLap = false;
      if (v.isPlayer) features.Ghost.valid = false;
      if (v.route) {
        v.route = null;
        v.lat -= 9;
      }
      return base.call(this, v, ...args);
    };
  }
  features.hitBase = runtime.Hazards.hit;
  runtime.Hazards.hit = function (v, h, ds) {
    if (features.active(v, 'dom') || features.active(v, 'gail')) {
      v.hazCd = 0.35;
      return;
    }
    return features.hitBase.call(this, v, h, ds);
  };
  features.pairBase = runtime.Collide.pair;
  runtime.Collide.pair = function (a, b, dt) {
    if (features.active(a, 'gail') || features.active(b, 'gail') || !!a.route !== !!b.route) return;
    features.impactAttacker = runtime.gapAhead(a.dist, b.dist) >= 0 ? a : b;
    features.pairBase.call(this, a, b, dt);
    features.impactAttacker = null;
  };
  features.physicsBase = runtime.Physics.step;
  runtime.Physics.step = function (v, inp, dt) {
    features.Ability.tick(v, dt);
    features.Ability.auto(v);
    const old = v.dist;
    if (features.active(v) && ['lia', 'eli', 'tris', 'ethan'].includes(v.pilot.id))
      inp = {
        ...inp,
        throttle: Math.max(0.8, inp.throttle),
      };
    features.physicsBase.call(this, v, inp, dt);
    features.Events.vehicle(v, old, dt);
  };
  features.aiBase = runtime.AI.control;
  runtime.AI.control = function (v, dt) {
    if (v.route) {
      runtime.sampleTrack(v.dist, v._k);
      return {
        steer: runtime.Drive.steer(v, 0),
        throttle: 1,
        brake: 0,
        drift: false,
      };
    }
    const input = features.aiBase.call(this, v, dt),
      a = v.ai;
    if (a.defend > 0.5 && runtime.player && runtime.player !== v) {
      const gap = runtime.gapAhead(runtime.player.dist, v.dist);
      if (gap > 5 && gap < 25 && Math.abs(v.lat) < 10)
        input.steer = runtime.clamp(
          input.steer + (runtime.player.lat - v.lat) * 0.07 * a.defend,
          -1,
          1,
        );
    }
    if (v.pilot.id === 'xav' && runtime.Hazards.advice(v)?.inWay) input.throttle *= 0.85;
    return input;
  };
  features.turboBase = runtime.Boost.turbo;
  runtime.Boost.turbo = function (v) {
    const used = features.turboBase.call(this, v);
    if (used && v.isPlayer) features.record('turbo');
    return used;
  };
  features.driftBase = runtime.Drift.end;
  runtime.Drift.end = function (v, release) {
    const n = v.stats.drifts;
    features.driftBase.call(this, v, release);
    if (v.isPlayer && v.stats.drifts > n) features.record('drift');
  };
  features.lapBase = runtime.Race.lap;
  runtime.Race.lap = function (v) {
    if (v.finished) return;
    const li = v.lapIdx;
    features.lapBase.call(this, v);
    if (v.isPlayer && li < 0 && v.lapIdx === 0) features.Ghost.begin();
  };
  features.playerLapBase = runtime.Race.playerLap;
  runtime.Race.playerLap = function (li, t, clean) {
    features.Ghost.complete(t);
    if (clean) {
      features.record('clean');
      if (li >= runtime.S.laps) runtime.player.stats.clean++;
    }
    features.playerLapBase.call(this, li, t, clean);
  };
  features.simBase = runtime.Race.sim;
  runtime.Race.sim = function (h) {
    features.Events.tick();
    features.simBase.call(this, h);
    if (runtime.G.phase === 'racing') features.Ghost.capture(h);
  };
  features.countdownBase = runtime.Race.countdown;
  runtime.Race.countdown = function (dt) {
    const n = runtime.G.lamps;
    features.countdownBase.call(this, dt);
    if (runtime.G.lamps !== n && runtime.G.phase === 'countdown')
      features.notice(String(4 - runtime.G.lamps), 'count');
  };
  runtime.Race.results = function () {
    features.Finish.start();
  };
  features.keyBase = runtime.Input.onKey;
  runtime.Input.onKey = function (code) {
    if (code === 'KeyQ') {
      features.Ability.use(runtime.player);
      return;
    }
    if (code === 'Enter' && runtime.G.phase === 'replay') {
      features.Finish.complete();
      return;
    }
    features.keyBase.call(this, code);
  };
  features.padBase = runtime.Input.pad;
  runtime.Input.pad = function () {
    const result = features.padBase.call(this),
      gp = [...(navigator.getGamepads?.() || [])].find(Boolean),
      on = !!gp?.buttons?.[1]?.pressed;
    if (on && !this._abilityPad) features.Ability.use(runtime.player);
    this._abilityPad = on;
    return result;
  };
  for (const name of ['banner', 'popup']) {
    const base = runtime.HUD[name];
    runtime.HUD[name] = function (text, kind, ...args) {
      base.call(this, text, kind, ...args);
      features.notice(text, kind || 'info');
    };
  }
  features.visualBase = runtime.Vis.placeAll;
  runtime.Vis.placeAll = function (t, dt) {
    features.visualBase.call(this, t, dt);
    for (const v of runtime.vehicles) {
      const a = v.abilityMesh;
      a.visible = features.active(v) && v.state === 'run';
      if (a.visible) {
        a.rotation.y = t * 0.8;
        a.material.opacity = 0.08 + 0.08 * (0.5 + 0.5 * Math.sin(t * 7));
      }
      const trail = v.trail,
        td = v.trailData,
        effect = v.loadout.effect;
      trail.visible =
        ['racing', 'finishing'].includes(runtime.G.phase) && v.state === 'run' && v.spd > 15;
      if (trail.visible) {
        const point = v.g.position.clone().addScaledVector(v._s.tan, -3);
        td.points.unshift(point);
        if (td.points.length > td.N + 1) td.points.pop();
        for (let i = 0; i < td.N; i++) {
          const a = td.points[Math.min(i, td.points.length - 1)],
            b = td.points[Math.min(i + 1, td.points.length - 1)],
            o = i * 6,
            width = effect === 'ribbon' ? 0.7 : 0;
          td.buf.set([a.x + width, a.y, a.z, b.x + width, b.y, b.z], o);
        }
        trail.geometry.attributes.position.needsUpdate = true;
        trail.material.opacity = effect === 'pulse' ? 0.32 + 0.18 * Math.sin(t * 5) : 0.65;
        if (effect === 'prism') {
          trail.material.color.setHSL((t * 0.15 + v.id * 0.1) % 1, 1, 0.65);
          v.ship.plumeMat.color.copy(trail.material.color);
          if (v.isPlayer && Math.random() < dt * 18)
            runtime.FX.sparks(point, 1, trail.material.color.getHex(), 3);
        }
      } else td.points = [];
    }
    features.Ghost.render();
    features.Finish.capture(dt);
  };

  // Eight engine voices, with two quiet spatial voices for nearby rivals.
  features.audioBase = runtime.audioInit;
  runtime.audioInit = function () {
    features.audioBase();
    if (!runtime.A.ctx || runtime.A.rivals) return;
    runtime.A.rivals = [];
    for (let i = 0; i < 2; i++) {
      const o = runtime.A.ctx.createOscillator(),
        g = runtime.A.ctx.createGain(),
        f = runtime.A.ctx.createBiquadFilter(),
        pan = runtime.A.ctx.createStereoPanner?.();
      g.gain.value = 0;
      f.type = 'lowpass';
      o.connect(f);
      f.connect(g);
      if (pan) {
        g.connect(pan);
        pan.connect(runtime.A.master);
      } else g.connect(runtime.A.master);
      o.start();
      runtime.A.rivals.push({
        o,
        g,
        f,
        pan,
        id: null,
      });
    }
  };
  runtime.sfx.engine = function (norm, on) {
    if (!runtime.A.ctx) return;
    const x = runtime.A.ctx,
      t = x.currentTime,
      id = runtime.player?.pilot?.id || runtime.PILOTS[runtime.S.pilot].id,
      e = features.D.engines[id],
      f = e.base + norm * e.range;
    runtime.A.master.gain.setTargetAtTime(
      0.5 * runtime.clamp(runtime.S.opts.volume ?? 1, 0, 1),
      t,
      0.08,
    );
    runtime.A.o1.type = e.a;
    runtime.A.o2.type = e.b;
    runtime.A.o1.frequency.setTargetAtTime(f, t, 0.05);
    runtime.A.o2.frequency.setTargetAtTime(f * e.ratio, t, 0.05);
    runtime.A.filt.Q.setTargetAtTime(e.q, t, 0.1);
    runtime.A.filt.frequency.setTargetAtTime(240 + norm * e.filter, t, 0.08);
    const amp = 0.045 + norm * 0.06 + Math.sin(runtime.G.time * e.pulse) * 0.008;
    runtime.A.engG.gain.setTargetAtTime(on && runtime.S.opts.sound ? amp : 0, t, 0.08);
    const near = runtime.player
      ? runtime.vehicles
          .filter((v) => !v.isPlayer && v.state === 'run')
          .sort(
            (a, b) =>
              a.g.position.distanceToSquared(runtime.player.g.position) -
              b.g.position.distanceToSquared(runtime.player.g.position),
          )
          .slice(0, 2)
      : [];
    (runtime.A.rivals || []).forEach((voice, i) => {
      const v = near[i],
        dist = v ? v.g.position.distanceTo(runtime.player.g.position) : 1e3,
        e = v ? features.D.engines[v.pilot.id] : features.D.engines.lia;
      voice.o.type = e.a;
      voice.o.frequency.setTargetAtTime(
        e.base + runtime.clamp((v?.spd || 0) / 130, 0, 1) * e.range,
        t,
        0.08,
      );
      voice.f.frequency.setTargetAtTime(e.filter, t, 0.1);
      voice.g.gain.setTargetAtTime(
        on && runtime.S.opts.sound ? runtime.clamp(1 - dist / 70, 0, 1) * 0.025 : 0,
        t,
        0.12,
      );
      if (v && voice.pan)
        voice.pan.pan.setTargetAtTime(
          runtime.clamp((v.lat - runtime.player.lat) / 15, -1, 1),
          t,
          0.1,
        );
    });
  };
  addEventListener('message', (e) => {
    if (e.source !== parent || e.data?.type !== 'hoverline:control') return;
    if (e.data.action === 'ability') features.Ability.use(runtime.player);
    if (e.data.action === 'skipReplay' && runtime.G.phase === 'replay') features.Finish.complete();
    if (e.data.action === 'watchReplay' && runtime.G.phase === 'results')
      features.Finish.start(true);
  });
  setInterval(() => {
    if (!runtime.player || !runtime.player.ability) return;
    const a = runtime.player.ability,
      d = features.D.abilities[runtime.player.pilot.id];
    features.post('hoverline:extras', {
      data: {
        phase: runtime.G.phase,
        ability: {
          ...d,
          active: a.active,
          cooldown: a.cooldown,
        },
        ghost: {
          enabled: features.P.data.settings.ghost,
          exists: !!features.Ghost.best,
          time: features.Ghost.best?.time,
          delta: features.Ghost.delta,
          pilot: features.Ghost.best?.pilot,
        },
        event: features.Events.built ? features.Events.info() : '',
        rivals: runtime.vehicles
          .filter((v) => !v.isPlayer)
          .map((v) => ({
            id: v.pilot.id,
            rank: v.rank,
            style: features.D.rivals[v.pilot.id].name,
          })),
      },
    });
  }, 150);
  // Read-only diagnostics make race systems inspectable without adding gameplay shortcuts.
  window.HoverlineFeatureState = () => ({
    ability: {
      ...runtime.player?.ability,
      name: features.D.abilities[runtime.player?.pilot.id]?.name,
    },
    events: {
      enabled: features.Events.enabled,
      moving: features.Events.list.map((h) => ({
        event: h.event,
        lat: h.lat,
        s: h.s,
      })),
      storm: features.Events.storm.on,
      bridgeOpen: features.Events.bridge?.open,
      bridgeLength: features.Events.bridge?.length,
      bridgeSpan: features.Events.bridge?.span,
      onBridge: !!runtime.player?.route,
    },
    ghost: {
      exists: !!features.Ghost.best,
      visible: !!features.Ghost.model?.visible,
      recording: features.Ghost.recording,
      valid: features.Ghost.valid,
      samples: features.Ghost.samples.length,
      delta: features.Ghost.delta,
    },
    replay: {
      frames: features.Finish.tape.length,
      playing: features.Finish.replaying,
      hasResult: !!features.Finish.result,
    },
    customization: runtime.player?.ship.model.userData.loadout,
    engine: features.D.engines[runtime.player?.pilot.id]?.name,
    career: features.P.data.stats,
    rivals: runtime.vehicles
      .filter((v) => !v.isPlayer)
      .map((v) => ({
        id: v.pilot.id,
        aggr: v.ai.aggr,
        drift: v.ai.drift,
        personality: features.D.rivals[v.pilot.id].name,
      })),
  });
}
