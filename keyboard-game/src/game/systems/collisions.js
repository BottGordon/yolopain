/* Ship contact, shunts and separation.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeCollisions(runtime) {
  /* ---------- Ship-to-ship collisions ---------- */
  runtime.Collide = {
    cd: new Map(),
    mid: new runtime.T.Vector3(),
    step(all, dt) {
      for (const [k, t] of this.cd) {
        if (t - dt <= 0) this.cd.delete(k);
        else this.cd.set(k, t - dt);
      }
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) this.pair(all[i], all[j], dt);
    },
    pair(a, b, dt) {
      if (a.state !== 'run' || b.state !== 'run' || a.finished || b.finished) return; // finished racers coast through without blocking active ones
      const ds = runtime.gapAhead(a.dist, b.dist),
        dl = b.lat - a.lat;
      if (Math.abs(ds) > 5 || Math.abs(dl) > 3.4) return;
      const q = (ds / 5) * (ds / 5) + (dl / 3.4) * (dl / 3.4);
      if (q >= 1) return;
      const overlap = 1 - Math.sqrt(q),
        sideHit = Math.abs(dl) / 3.4 > Math.abs(ds) / 5;
      const front = ds >= 0 ? b : a,
        rear = ds >= 0 ? a : b;
      const dirL = dl === 0 ? (a.id < b.id ? 1 : -1) : Math.sign(dl);
      // continuous separation so ships slide apart instead of sticking
      const sep = overlap * 2 * Math.min(1, dt * 14);
      a.lat -= dirL * sep;
      b.lat += dirL * sep;
      a.latV -= dirL * overlap * 30 * dt;
      b.latV += dirL * overlap * 30 * dt;
      // one impact event per pair every 0.35s
      const key = a.id * 8 + b.id;
      if (this.cd.has(key)) return;
      this.cd.set(key, 0.35);
      this.mid.addVectors(a.g.position, b.g.position).multiplyScalar(0.5);
      const dv = rear.spd - front.spd;
      if (!sideHit && dv > 2.5) {
        if ((rear.boost.t > 0 || runtime.Extras.active(rear, 'ethan')) && dv > 3) {
          // shunt: the boosting ship is unharmed, the victim spins
          front.spd += dv * 0.45;
          rear.spd -= dv * 0.2;
          front.stun = Math.max(front.stun, 0.6);
          front.spinDir = dirL;
          runtime.Combat.damage(front, 3 + dv * 0.16, dv, 'shunt');
          runtime.Combo.hit(rear, front);
          runtime.FX.sparks(this.mid, 30, 0xffc94a, 28);
          if (rear.isPlayer) {
            runtime.Cam.add(0.35);
            runtime.sfx.bump();
          }
        } else {
          rear.spd -= dv * 0.5;
          front.spd += dv * 0.25;
          runtime.Combat.damage(rear, 1.5 + dv * 0.1, dv, 'crash');
          runtime.Combat.damage(front, 0.8 + dv * 0.05, dv * 0.5, 'crash');
          runtime.FX.sparks(this.mid, 18, 0xffd070, 20);
          if (rear.isPlayer || front.isPlayer) runtime.sfx.bump();
        }
      } else {
        const rl = Math.abs(a.latV - b.latV);
        if (rl > 2 || overlap > 0.55) {
          runtime.Combat.damage(a, 0.3 + rl * 0.08, rl, 'scrape');
          runtime.Combat.damage(b, 0.3 + rl * 0.08, rl, 'scrape');
          a.spd *= 0.985;
          b.spd *= 0.985;
          runtime.FX.sparks(this.mid, 10, 0xffd070, 14);
          if (a.isPlayer || b.isPlayer) {
            runtime.Cam.add(0.15);
            runtime.sfx.bump();
          }
        }
      }
    },
  };
}
