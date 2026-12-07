/* Racing lines, overtaking, hazard avoidance and AI throttle.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeAI(runtime) {
  /* ---------- Shared steering controller (AI and autopilot) ---------- */
  runtime.Drive = {
    steer(v, tl) {
      const drifting = v.drift.on,
        g = v.pilot.grip * (v.slick > 0 ? 0.42 : 1);
      const sa =
        runtime.TUNE.steerAcc *
        g *
        runtime.clamp(v.spd / 20, 0.3, 1) *
        (drifting ? runtime.TUNE.driftSteer : 1);
      const push =
        v._k.k * v.spd * v.spd * runtime.TUNE.push * (drifting ? runtime.TUNE.driftPush : 1);
      const desV = runtime.clamp((tl - v.lat) * 1.7, -13, 13);
      return runtime.clamp(-push / sa + (desV - v.latV) * 0.1, -1, 1);
    },
    autopilot(v) {
      runtime.sampleTrack(v.dist, v._k);
      return {
        steer: this.steer(v, runtime.Track.lineAt(v.dist + 25) * 0.5),
        throttle: v.spd < 55 ? 0.6 : 0,
        brake: v.spd > 70 ? 0.3 : 0,
        drift: false,
      };
    },
  };
  /* ---------- AI: racing line, corner speed, pads, hazards, traffic, drift, turbo ---------- */
  runtime.AI = {
    params(dif) {
      const skill = runtime.rand(dif.ai[0], dif.ai[1]);
      return {
        skill,
        aggr: runtime.rand(0.25, 1),
        greed: runtime.rand(0.4, 0.95),
        drift: skill > 0.97 ? runtime.rand(0.5, 1) : runtime.rand(0, 0.4),
        bias: runtime.rand(-2.2, 2.2),
        mistake: dif.mistake,
        mistakeT: 0,
        mistakeOff: 0,
        padPlan: null,
        padCheck: 0,
        turboCd: runtime.rand(5, 12),
        driftOn: false,
        driftDir: 1,
        passT: 0,
        passLat: 0,
        react: runtime.rand(0.05, 0.35),
        revTarget: runtime.rand(0.6, 0.96),
        followCap: 1e9,
      };
    },
    cornerSpeed(v) {
      let kmax = 0;
      const look = runtime.clamp(v.spd * 1.3, 30, 140);
      for (let d = 8; d <= look; d += 14)
        kmax = Math.max(kmax, Math.abs(runtime.Track.kAt(v.dist + d)));
      return kmax < 1e-4 ? 999 : Math.sqrt((runtime.TUNE.aiLat * (0.9 + 0.2 * v.ai.skill)) / kmax);
    },
    pads(v, tl, dt) {
      const a = v.ai,
        L = runtime.track.L,
        sp = ((v.dist % L) + L) % L,
        ahead = (pad) => (((pad.s - sp) % L) + L) % L;
      if (a.padPlan) {
        const d = ahead(a.padPlan);
        if (d > L * 0.5 || d < 1) a.padPlan = null;
      }
      if (!a.padPlan) {
        a.padCheck -= dt;
        if (a.padCheck <= 0) {
          a.padCheck = 0.4;
          for (const pad of runtime.track.pads) {
            const d = ahead(pad);
            if (d < 25 || d > 120 || Math.abs(pad.lat - tl) > (pad.risky ? 13 : 7.5)) continue;
            if (pad.risky) {
              // risk gates sit off the racing line: only worth it for aggressive drivers, or ones chasing a better position
              const willing = runtime.clamp(a.aggr * 0.7 + (v.rank - 1) * 0.1, 0, 0.92);
              if (Math.random() >= willing) continue;
            }
            if (Math.random() < a.greed) {
              a.padPlan = pad;
              break;
            }
          }
        }
      }
      return a.padPlan ? a.padPlan.lat : tl;
    },
    hazards(v, tl) {
      const lim = runtime.track.halfW - 2.6;
      let slow = false;
      for (const h of runtime.Hazards.list) {
        if (h.enabled === false) continue;
        const d = runtime.gapAhead(v.dist, h.s);
        if (d < -4 || d > 80 + v.spd * 0.3) continue;
        if (h.kind === 'slick' && v.ai.aggr > 0.75) continue; // reckless drivers ignore slicks
        const half = h.w / 2 + (h.kind === 'barrier' ? 2.4 : 1.2);
        if (Math.abs(tl - h.lat) < half || (d < 25 && Math.abs(v.lat - h.lat) < half)) {
          const left = h.lat - half,
            right = h.lat + half,
            okL = left >= -lim,
            okR = right <= lim;
          if (okL && okR) tl = Math.abs(tl - left) < Math.abs(tl - right) ? left : right;
          else if (okL) tl = left;
          else if (okR) tl = right;
          else if (h.kind === 'barrier') slow = true;
        }
      }
      return {
        tl,
        slow,
      };
    },
    traffic(v, tl, all, dt) {
      const a = v.ai,
        lim = runtime.track.halfW - 2.6;
      a.followCap = 1e9;
      a.passT -= dt;
      for (const o of all) {
        if (o === v || o.state !== 'run') continue;
        const d = runtime.gapAhead(v.dist, o.dist),
          rel = v.spd - o.spd;
        if (d > 1 && d < 36 + Math.max(0, rel) * 1.2 && rel > -8) {
          if (Math.abs(o.lat - tl) < 4) {
            // blocked on the target line: pick a side and commit to it
            if (a.passT <= 0) {
              const roomL = o.lat - 4.4 + lim,
                roomR = lim - (o.lat + 4.4);
              a.passLat = runtime.clamp(roomL > roomR ? o.lat - 4.6 : o.lat + 4.6, -lim, lim);
              a.passT = 1;
            }
            tl = a.passLat;
          }
          if (rel > 2 && d < 8 + rel * 1.1 && Math.abs(o.lat - v.lat) < 3.8)
            a.followCap = Math.min(a.followCap, o.spd - 1); // brake early enough
        } else if (Math.abs(d) <= 6 && Math.abs(o.lat - v.lat) < 4.2) {
          // alongside: keep apart
          tl = v.lat + (v.lat >= o.lat ? 1 : -1) * 3;
        }
      }
      return tl;
    },
    control(v, dt) {
      const a = v.ai,
        s = runtime.sampleTrack(v.dist, v._k),
        lim = runtime.track.halfW - 2.6,
        all = runtime.vehicles;
      if (
        (runtime.G.phase !== 'racing' && runtime.G.phase !== 'finishing') ||
        runtime.G.raceTime < a.react
      )
        return {
          steer: 0,
          throttle: 0,
          brake: 0,
          drift: false,
        };
      let tl = runtime.Track.lineAt(v.dist + runtime.clamp(v.spd * 0.5, 16, 60)) + a.bias * 0.5,
        tv = v.cap;
      // occasional mistakes (more common on easy)
      if (a.mistakeT > 0) {
        a.mistakeT -= dt;
        tl += a.mistakeOff;
        tv *= 0.94;
      } else if (Math.random() < a.mistake * dt) {
        a.mistakeT = runtime.rand(0.8, 1.5);
        a.mistakeOff = runtime.rand(2.5, 5) * (Math.random() < 0.5 ? -1 : 1);
      }
      tv = Math.min(tv, this.cornerSpeed(v));
      tl = this.pads(v, tl, dt);
      tl = this.traffic(v, tl, all, dt);
      const hz = this.hazards(v, tl);
      tl = runtime.clamp(hz.tl, -lim, lim);
      tv = Math.min(tv, a.followCap, hz.slow ? 40 : 1e9);
      let steer = runtime.Drive.steer(v, tl);
      const err = tl - v.lat,
        kA = runtime.Track.kAt(v.dist + 26);
      // drift through long corners (skilled drivers)
      if (!a.driftOn) {
        if (
          a.drift > 0.45 &&
          Math.abs(kA) > 0.0036 &&
          v.spd > 58 &&
          Math.abs(err) < 4.5 &&
          v.slick <= 0 &&
          v.stun <= 0 &&
          a.followCap > 1e8 &&
          !hz.slow &&
          Math.random() < a.drift * dt * 2
        ) {
          a.driftOn = true;
          a.driftDir = -Math.sign(kA);
        }
      } else if (Math.abs(kA) < 0.0022 || v.spd < 45 || Math.abs(err) > 6.5 || v.stun > 0)
        a.driftOn = false;
      if (a.driftOn && !v.drift.on) steer = a.driftDir * Math.max(0.45, Math.abs(steer));
      // turbo on straights
      a.turboCd -= dt;
      if (
        v.turbo > 0 &&
        a.turboCd <= 0 &&
        v.boost.t <= 0 &&
        v.spd > 50 &&
        !a.driftOn &&
        Math.abs(kA) < 0.0014 &&
        Math.abs(runtime.Track.kAt(v.dist + 90)) < 0.0016 &&
        Math.random() < (0.3 + 0.5 * a.aggr) * dt * 3
      ) {
        runtime.Boost.turbo(v);
        a.turboCd = runtime.rand(6, 12);
      }
      const over = v.spd - tv;
      return {
        steer,
        throttle: over < 0 ? 1 : over < 2 ? 0.3 : 0,
        brake: over > 6 ? runtime.clamp(over / 20, 0.3, 1) : 0,
        drift: a.driftOn,
      };
    },
  };
}
