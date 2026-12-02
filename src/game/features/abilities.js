/* Pilot abilities and their simulation effects.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeAbilities(runtime) {
  const features = runtime.Extras;
  features.Ability = {
    use(v) {
      if (!v || v.state !== 'run' || v.finished || runtime.G.phase !== 'racing') return false;
      const a = v.ability,
        d = features.D.abilities[v.pilot.id];
      if (a.cooldown > 0) {
        if (v.isPlayer) features.notice(d.name + ' recharging · ' + Math.ceil(a.cooldown) + 's');
        return false;
      }
      a.active = d.duration;
      a.cooldown = d.cooldown;
      v.stats.abilities = (v.stats.abilities || 0) + 1;
      if (v.pilot.id === 'tris') v.turbo = Math.min(4, v.turbo + 1);
      if (v.pilot.id === 'dom' || v.pilot.id === 'gail') v.stun = 0;
      if (v.isPlayer) {
        features.record('ability', {
          pilot: v.pilot.id,
        });
        features.notice(d.name + ' activated', 'good');
        runtime.sfx.beep(620, 0.15, 'triangle', 0.16);
        runtime.sfx.whoosh(0.5, 300, 1900, 0.16);
      }
      return true;
    },
    tick(v, dt) {
      const a = v.ability;
      if (!a) return;
      a.active = Math.max(0, a.active - dt);
      a.cooldown = Math.max(0, a.cooldown - dt);
      const b = v.basePilot;
      Object.assign(v.pilot, {
        top: b.top,
        accel: b.accel,
        grip: b.grip,
      });
      if (features.active(v, 'lia')) v.pilot.accel *= 1.65;
      if (features.active(v, 'xav')) v.integrity = Math.min(100, v.integrity + 5 * dt);
      if (features.active(v, 'geli')) {
        v.pilot.grip *= 1.65;
        v.slick = 0;
      }
      if (v.storm && !features.active(v, 'gail') && !features.active(v, 'dom')) {
        v.pilot.top *= 0.91;
        v.pilot.grip *= 0.78;
      }
    },
    cap(v) {
      return features.active(v)
        ? {
            lia: 108,
            eli: 128,
            tris: 100,
            ethan: 117,
          }[v.pilot.id] || 0
        : 0;
    },
    auto(v) {
      if (
        v.isPlayer ||
        v.finished ||
        v.ability.cooldown > 0 ||
        runtime.G.phase !== 'racing' ||
        runtime.G.raceTime < 6
      )
        return;
      const id = v.pilot.id,
        straight = Math.abs(runtime.Track.kAt(v.dist + 40)) < 0.002;
      const hazard = runtime.Hazards.advice(v);
      const useful =
        id === 'xav'
          ? v.integrity < 80
          : id === 'dom' || id === 'gail'
            ? hazard?.inWay || v.storm
            : id === 'geli'
              ? Math.abs(runtime.Track.kAt(v.dist + 25)) > 0.003
              : id === 'tris'
                ? v.turbo < 2
                : straight && v.spd > 45;
      if (useful) this.use(v);
    },
  };
}
