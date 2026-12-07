/* Static road obstacles and their visual warnings.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeWorldHazards(runtime) {
  /* Hazards are built to be seen from far away: warning icons, light beams, chasing warning strips. */
  runtime.hazardIcon = function (kind, ice) {
    return runtime.canvasTex(128, 128, (g, w, h) => {
      g.shadowBlur = 14;
      if (kind === 'barrier') {
        g.shadowColor = '#ff5a3c';
        g.fillStyle = '#ff5a3c';
        g.strokeStyle = '#fff';
        g.lineWidth = 6;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(64, 12);
        g.lineTo(118, 108);
        g.lineTo(10, 108);
        g.closePath();
        g.fill();
        g.stroke();
        g.shadowBlur = 0;
        g.fillStyle = '#fff';
        g.fillRect(58, 42, 12, 36);
        g.beginPath();
        g.arc(64, 92, 7, 0, runtime.TAU);
        g.fill();
      } else {
        const c = ice ? '#4fd8ff' : '#9a6bff';
        g.shadowColor = c;
        g.fillStyle = c;
        g.strokeStyle = '#fff';
        g.lineWidth = 6;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(64, 8);
        g.lineTo(120, 64);
        g.lineTo(64, 120);
        g.lineTo(8, 64);
        g.closePath();
        g.fill();
        g.stroke();
        g.shadowBlur = 0;
        g.strokeStyle = '#fff';
        g.lineWidth = 7;
        g.lineCap = 'round';
        for (const y of [50, 66, 82]) {
          g.beginPath();
          g.moveTo(36, y);
          g.bezierCurveTo(48, y - 10, 58, y + 10, 68, y);
          g.bezierCurveTo(78, y - 10, 86, y + 8, 92, y);
          g.stroke();
        }
      }
    });
  };
  runtime.buildHazards = function (c) {
    runtime.Hazards.list = [];
    const ice = c.kind === 'ice';
    const stripe = runtime.canvasTex(
      64,
      64,
      (g, w, h) => {
        g.fillStyle = '#1a0d10';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#ff6a3c';
        for (let i = -h; i < w + h; i += 32) {
          g.beginPath();
          g.moveTo(i, h);
          g.lineTo(i + 16, h);
          g.lineTo(i + 16 + h, 0);
          g.lineTo(i + h, 0);
          g.closePath();
          g.fill();
        }
      },
      true,
    );
    runtime.slickTex = runtime.canvasTex(
      128,
      128,
      (g, w, h) => {
        for (let i = 0; i < 46; i++) {
          g.fillStyle =
            'hsla(' +
            (ice ? runtime.rand(170, 220) : runtime.rand(250, 320)) +
            ',90%,' +
            (ice ? 78 : 65) +
            '%,' +
            runtime.rand(0.2, 0.45) +
            ')';
          g.beginPath();
          g.ellipse(
            runtime.rand(0, w),
            runtime.rand(0, h),
            runtime.rand(8, 30),
            runtime.rand(4, 14),
            runtime.rand(0, 3),
            0,
            runtime.TAU,
          );
          g.fill();
        }
      },
      true,
    );
    const borderTex = runtime.canvasTex(64, 128, (g, w, h) => {
      g.strokeStyle = '#fff';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = 'rgba(255,255,255,.14)';
      g.fillRect(0, 0, w, h);
    });
    const iconB = runtime.hazardIcon('barrier', false),
      iconS = runtime.hazardIcon('slick', ice);
    const beamGeo = new runtime.T.CylinderGeometry(0.4, 0.4, 28, 6, 1, true);
    const mk = (map, color, op) =>
      new runtime.T.MeshBasicMaterial({
        map,
        color: runtime.col(color),
        transparent: true,
        opacity: op,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
        side: runtime.T.DoubleSide,
      });
    const placeAt = (obj, s, lat, y) => {
      runtime.sampleTrack(s, runtime.tmpB);
      obj.position
        .copy(runtime.tmpB.pos)
        .addScaledVector(runtime.tmpB.right, lat)
        .addScaledVector(runtime.tmpB.up, y);
      return runtime.tmpB;
    };
    for (const d of c.hazards) {
      const s = d.f * runtime.track.L,
        isB = d.k === 'barrier',
        tint = isB ? 0xff5a2a : ice ? 0x5fe4ff : 0xb58cff;
      const item = {
        kind: d.k,
        s,
        lat: d.lat,
        w: d.w,
        len: isB ? 1.4 : d.len,
        flash: 0,
        warns: [],
        beams: [],
        base: isB ? 12 : 11,
      };
      // warning strips on the road, chasing towards the hazard
      for (let i = 0; i < 3; i++) {
        const m = mk(runtime.padTex, isB ? 0xff3a2a : 0xffc94a, 0.4),
          wm = new runtime.T.Mesh(new runtime.T.PlaneGeometry(d.w + 3, 9).rotateX(-Math.PI / 2), m);
        const f = placeAt(wm, s - (isB ? 24 : d.len / 2 + 14) - i * 22, d.lat, 0.16);
        runtime.frameQuat(f, wm.quaternion);
        runtime.worldGroup.add(wm);
        item.warns.unshift(m);
      }
      // light beams at the leading corners, visible from far down the track
      for (const sx of [-1, 1]) {
        const m = mk(null, tint, 0.55),
          b = new runtime.T.Mesh(beamGeo, m);
        placeAt(b, s - (isB ? 0 : d.len / 2), d.lat + (sx * d.w) / 2, 13);
        runtime.worldGroup.add(b);
        item.beams.push(m);
      }
      // floating warning icon
      const sm = new runtime.T.SpriteMaterial({
        map: isB ? iconB : iconS,
        transparent: true,
        depthWrite: false,
        fog: false,
      });
      const sp = new runtime.T.Sprite(sm);
      placeAt(sp, s, d.lat, 11);
      sp.scale.set(item.base, item.base, 1);
      runtime.worldGroup.add(sp);
      item.sprite = sp;
      if (isB) {
        const tex = stripe.clone();
        tex.needsUpdate = true;
        tex.repeat.set(d.w / 3, 1);
        item.mat = new runtime.T.MeshBasicMaterial({
          map: tex,
        });
        const g = new runtime.T.Group();
        const f = placeAt(g, s, d.lat, 1.2);
        runtime.frameQuat(f, g.quaternion);
        g.add(new runtime.T.Mesh(new runtime.T.BoxGeometry(d.w, 2.4, 1.4), item.mat));
        const top = new runtime.T.Mesh(
          new runtime.T.BoxGeometry(d.w, 0.18, 1.5),
          new runtime.T.MeshBasicMaterial({
            color: runtime.col(0xff5a2a),
          }),
        );
        top.position.y = 1.3;
        g.add(top);
        for (const sx of [-1, 1]) {
          const post = new runtime.T.Mesh(
            new runtime.T.BoxGeometry(0.8, 3.6, 1.7),
            new runtime.T.MeshBasicMaterial({
              color: runtime.col(0xffb02a),
            }),
          );
          post.position.set((sx * d.w) / 2, 0.6, 0);
          g.add(post);
        }
        runtime.worldGroup.add(g);
      } else {
        const tex = runtime.slickTex.clone();
        tex.needsUpdate = true;
        tex.repeat.set(d.w / 14, d.len / 14);
        item.tex = tex;
        const under = new runtime.T.Mesh(
          new runtime.T.PlaneGeometry(d.w, d.len).rotateX(-Math.PI / 2),
          new runtime.T.MeshBasicMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
          }),
        );
        let f = placeAt(under, s, d.lat, 0.1);
        runtime.frameQuat(f, under.quaternion);
        runtime.worldGroup.add(under);
        const sheen = new runtime.T.Mesh(
          new runtime.T.PlaneGeometry(d.w, d.len).rotateX(-Math.PI / 2),
          mk(tex, ice ? 0xbff4ff : 0xd4b8ff, 1),
        );
        f = placeAt(sheen, s, d.lat, 0.13);
        runtime.frameQuat(f, sheen.quaternion);
        runtime.worldGroup.add(sheen);
        const bm = mk(borderTex, tint, 0.8),
          border = new runtime.T.Mesh(
            new runtime.T.PlaneGeometry(d.w, d.len).rotateX(-Math.PI / 2),
            bm,
          );
        f = placeAt(border, s, d.lat, 0.15);
        runtime.frameQuat(f, border.quaternion);
        runtime.worldGroup.add(border);
        item.border = bm;
      }
      runtime.Hazards.list.push(item);
    }
  };
  /* Per-frame world animation: pad scroll and flash, hazard pulses, clouds, aurora. */
  runtime.animateWorld = function (t, dt) {
    if (runtime.padTex) runtime.padTex.offset.y = -((t * 1.4) % 1);
    for (const p of runtime.track.pads) {
      if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 2);
      p.mat.opacity = 0.72 + p.flash * 0.28;
    }
    for (const h of runtime.Hazards.list) {
      if (h.dynamic) continue;
      if (h.enabled === false) continue;
      const ph = t * 5 + h.s;
      const k0 = h.base * (1 + 0.1 * Math.sin(ph));
      h.sprite.scale.set(k0, k0, 1);
      for (const b of h.beams) b.opacity = 0.4 + 0.3 * Math.sin(ph * 1.2);
      for (let i = 0; i < h.warns.length; i++)
        h.warns[i].opacity = 0.18 + 0.65 * Math.max(0, Math.sin(t * 9 - i * 1.4));
      if (h.kind === 'barrier') {
        if (h.flash > 0) h.flash = Math.max(0, h.flash - dt * 2.5);
        const k = 1 + h.flash * 1.6 + 0.25 * (0.5 + 0.5 * Math.sin(ph * 1.5));
        h.mat.color.setRGB(k, k, k);
      } else {
        h.tex.offset.y = -((t * 0.25) % 1);
        h.tex.offset.x = (t * 0.05) % 1;
        h.border.opacity = 0.5 + 0.4 * Math.sin(ph);
      }
    }
    for (let i = 0; i < runtime.cloudTexes.length; i++) {
      const tx = runtime.cloudTexes[i],
        d =
          tx.userData && tx.userData.drift !== undefined ? tx.userData.drift : 0.0008 + i * 0.00018;
      tx.offset.x += dt * d;
      tx.offset.y += dt * d * 0.18 * (i % 2 ? -1 : 1);
    }
    for (const m of runtime.auroraMats) m.uniforms.uTime.value += dt;
    for (const p of runtime.worldFX.pulseMats)
      p.mat.opacity = p.base + p.amp * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
    for (const h of runtime.worldFX.holo) {
      h.mat.opacity = h.base * (0.78 + 0.22 * Math.sin(t * 1.5 + h.phase));
    }
    for (const r of runtime.worldFX.rotors) r.obj.rotation[r.axis] += r.speed * dt * 60;
    for (const m of runtime.worldFX.movers) {
      m.a += m.speed * dt;
      const wob = Math.sin(t * 0.4 + m.phase) * 35;
      m.obj.position.set(Math.cos(m.a) * m.r, m.y + wob, Math.sin(m.a) * m.r);
      m.obj.rotation.y = -m.a + Math.PI / 2;
      m.obj.rotation.z = Math.sin(t * 0.7 + m.phase) * 0.08;
    }
    for (const l of runtime.worldFX.startLights) {
      let on = false,
        go = false;
      if (runtime.G && runtime.G.phase === 'countdown') {
        on = l.index < runtime.G.lamps;
        go = false;
      } else if (runtime.G && (runtime.G.phase === 'racing' || runtime.G.phase === 'finishing')) {
        on = true;
        go = true;
      }
      l.mat.color.setHex(go ? 0x34ff8a : on ? 0xff3347 : 0x321015);
      l.mat.opacity = go ? 0.92 : on ? 0.92 : 0.62;
    }
  };
}
