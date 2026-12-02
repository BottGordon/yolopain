/* Cloudline and Boreal scenery, landmarks and track engineering.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeEnvironment(runtime) {
  runtime.resetWorldFX = function () {
    runtime.worldFX.movers.length =
      runtime.worldFX.rotors.length =
      runtime.worldFX.pulseMats.length =
      runtime.worldFX.holo.length =
      runtime.worldFX.startLights.length =
      runtime.worldFX.wind.length =
        0;
  };
  /* Layered atmosphere, track-side infrastructure and lightweight ambient motion.
     These are visual-only helpers: they never touch track samples, collision or AI. */
  runtime.buildSkyAtmosphere = function (c) {
    const tex = runtime.canvasTex(32, 512, (g, w, h) => {
      const top = new runtime.T.Color(c.sky),
        mid = new runtime.T.Color(c.fog),
        glow = new runtime.T.Color(c.accent);
      const cv = document.createElement('canvas');
      cv.width = 1;
      cv.height = h;
      const cg = cv.getContext('2d');
      const gr = cg.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#' + top.clone().multiplyScalar(0.5).getHexString());
      gr.addColorStop(0.42, '#' + top.getHexString());
      gr.addColorStop(0.72, '#' + mid.getHexString());
      gr.addColorStop(0.9, '#' + mid.clone().lerp(glow, 0.16).getHexString());
      gr.addColorStop(1, '#' + top.clone().multiplyScalar(0.45).getHexString());
      cg.fillStyle = gr;
      cg.fillRect(0, 0, 1, h);
      g.drawImage(cv, 0, 0, w, h);
      // subdued horizontal energy haze bands
      g.globalCompositeOperation = 'screen';
      for (let i = 0; i < 10; i++) {
        const y = h * (0.55 + i * 0.032),
          a = 0.012 + (i % 3) * 0.006;
        g.fillStyle = 'rgba(150,210,255,' + a + ')';
        g.fillRect(0, y, w, 1 + (i % 2));
      }
    });
    const dome = new runtime.T.Mesh(
      new runtime.T.SphereGeometry(4300, runtime.SMALL ? 20 : 28, 16),
      new runtime.T.MeshBasicMaterial({
        map: tex,
        side: runtime.T.BackSide,
        fog: false,
        depthWrite: false,
      }),
    );
    dome.frustumCulled = false;
    runtime.worldGroup.add(dome);
    const hazeTex = runtime.canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,.32)');
      gr.addColorStop(0.35, 'rgba(150,210,255,.12)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    for (let i = 0; i < (runtime.SMALL ? 4 : 7); i++) {
      const sm = new runtime.T.SpriteMaterial({
        map: hazeTex,
        color: runtime.col(i % 2 ? c.accent : c.accent2),
        transparent: true,
        opacity: 0.08 + i * 0.008,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const s = new runtime.T.Sprite(sm);
      const a = (i / (runtime.SMALL ? 4 : 7)) * runtime.TAU + 0.35;
      const r = 2100 + (i % 3) * 300;
      s.position.set(Math.cos(a) * r, 220 + (i % 3) * 180, Math.sin(a) * r);
      s.scale.set(620, 360, 1);
      runtime.worldGroup.add(s);
      runtime.worldFX.holo.push({
        obj: s,
        mat: sm,
        phase: i * 0.8,
        base: sm.opacity,
        bob: 0,
      });
    }
  };
  runtime.signTexture = function (c, kind) {
    return runtime.canvasTex(256, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(4,9,18,.1)');
      gr.addColorStop(0.18, 'rgba(4,9,18,.82)');
      gr.addColorStop(0.82, 'rgba(4,9,18,.82)');
      gr.addColorStop(1, 'rgba(4,9,18,.1)');
      g.fillStyle = gr;
      g.fillRect(0, 8, w, h - 16);
      g.strokeStyle = c.accent;
      g.lineWidth = 3;
      g.strokeRect(18, 10, w - 36, h - 20);
      g.shadowBlur = 18;
      g.shadowColor = c.accent;
      g.strokeStyle = '#fff';
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (let x = 58; x < 210; x += 48) {
        g.beginPath();
        g.moveTo(x - 16, 28);
        g.lineTo(x + 4, 48);
        g.lineTo(x - 16, 68);
        g.stroke();
      }
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(225,245,255,.75)';
      g.font = '600 12px system-ui,sans-serif';
      g.letterSpacing = '2px';
      g.fillText(kind === 'ice' ? 'BOREAL GRID' : 'SKYLINE GRID', 26, 87);
    });
  };
  runtime.buildTrackside = function (c, R) {
    const W = runtime.track.halfW,
      spacing = runtime.SMALL ? 105 : 78,
      n = Math.max(14, Math.floor(runtime.track.L / spacing));
    const postGeo = new runtime.T.BoxGeometry(0.34, 4.8, 0.34),
      lampGeo = new runtime.T.SphereGeometry(0.24, 7, 5);
    const postMat = new runtime.T.MeshStandardMaterial({
      color: runtime.col(c.kind === 'city' ? 0x151f36 : 0x7390a8),
      roughness: 0.5,
      metalness: 0.7,
      emissive: runtime.col(c.accent),
      emissiveIntensity: 0.035,
    });
    const lampMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent2),
      transparent: true,
      opacity: 0.8,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
    });
    const posts = new runtime.T.InstancedMesh(postGeo, postMat, n * 2),
      lamps = new runtime.T.InstancedMesh(lampGeo, lampMat, n * 2);
    const mm = new runtime.T.Matrix4(),
      qq = new runtime.T.Quaternion(),
      ss = new runtime.T.Vector3(1, 1, 1),
      pp = new runtime.T.Vector3();
    let idx = 0;
    for (let i = 0; i < n; i++) {
      const d = (i * runtime.track.L) / n,
        smp = runtime.sampleTrack(d, runtime.tmpA);
      runtime.frameQuat(smp, qq);
      for (const side of [-1, 1]) {
        pp.copy(smp.pos)
          .addScaledVector(smp.right, side * (W + 3.0))
          .addScaledVector(smp.up, 2.2);
        mm.compose(pp, qq, ss);
        posts.setMatrixAt(idx, mm);
        pp.copy(smp.pos)
          .addScaledVector(smp.right, side * (W + 3.0))
          .addScaledVector(smp.up, 4.72);
        mm.compose(pp, qq, ss);
        lamps.setMatrixAt(idx, mm);
        idx++;
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = true;
    posts.frustumCulled = false;
    lamps.frustumCulled = false;
    runtime.worldGroup.add(posts, lamps);
    runtime.worldFX.pulseMats.push({
      mat: lampMat,
      base: 0.72,
      amp: 0.2,
      speed: 2.8,
      phase: 0.2,
    });

    // Thin overhead energy gantries. High enough to never affect driving visibility or collision.
    const archMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent),
      transparent: true,
      opacity: 0.28,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
    });
    const archDark = new runtime.T.MeshStandardMaterial({
      color: runtime.col(0x111a2a),
      roughness: 0.5,
      metalness: 0.75,
    });
    for (let i = 0; i < 4; i++) {
      const d = (0.08 + i * 0.245) * runtime.track.L,
        smp = runtime.sampleTrack(d, runtime.tmpB),
        gr = new runtime.T.Group();
      gr.position.copy(smp.pos);
      runtime.frameQuat(smp, gr.quaternion);
      const lp = new runtime.T.Mesh(new runtime.T.BoxGeometry(0.5, 8, 0.6), archDark);
      lp.position.set(-W - 2.1, 3.8, 0);
      const rp = lp.clone();
      rp.position.x = W + 2.1;
      const beam = new runtime.T.Mesh(new runtime.T.BoxGeometry(W * 2 + 4.7, 0.18, 0.34), archMat);
      beam.position.y = 7.7;
      gr.add(lp, rp, beam);
      runtime.worldGroup.add(gr);
    }
    runtime.worldFX.pulseMats.push({
      mat: archMat,
      base: 0.2,
      amp: 0.14,
      speed: 1.5,
      phase: 1.2,
    });

    // Holographic corner/flow markers placed outside the racing surface.
    const st = runtime.signTexture(c, c.kind),
      signCount = runtime.SMALL ? 5 : 8;
    for (let i = 0; i < signCount; i++) {
      const d = ((i + 0.55) * runtime.track.L) / signCount,
        smp = runtime.sampleTrack(d, runtime.tmpA),
        side = smp.k >= 0 ? 1 : -1;
      const mat = new runtime.T.SpriteMaterial({
        map: st,
        color: 0xffffff,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: runtime.T.AdditiveBlending,
        fog: true,
      });
      const sp = new runtime.T.Sprite(mat);
      sp.position
        .copy(smp.pos)
        .addScaledVector(smp.right, side * (W + 6.5))
        .addScaledVector(smp.up, 5.3);
      sp.scale.set(14, 5.2, 1);
      runtime.worldGroup.add(sp);
      runtime.worldFX.holo.push({
        obj: sp,
        mat,
        phase: i * 0.93,
        base: 0.52,
        bob: 0.22,
      });
    }
  };
  runtime.addAmbientTraffic = function (c, R) {
    const count = runtime.SMALL ? 7 : 14,
      mat = new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.accent2),
        transparent: true,
        opacity: 0.58,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
    for (let i = 0; i < count; i++) {
      const mesh = new runtime.T.Mesh(
        new runtime.T.BoxGeometry(5 + R() * 6, 0.16, 0.45),
        mat.clone(),
      );
      mesh.frustumCulled = false;
      runtime.worldGroup.add(mesh);
      runtime.worldFX.movers.push({
        obj: mesh,
        a: R() * runtime.TAU,
        r: 850 + R() * 1250,
        y: 80 + R() * 420,
        speed: (0.025 + R() * 0.045) * (R() < 0.5 ? -1 : 1),
        phase: R() * runtime.TAU,
      });
    }
  };
  /* ---------- Visual art-direction upgrade: engineered track + authored landmarks ----------
     Everything in these helpers is presentation-only. No collision, physics, AI, track samples,
     hazards or race-state values are altered. */
  runtime.techPanelTexture = function (c, label) {
    return runtime.canvasTex(256, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(3,7,14,.12)');
      grad.addColorStop(0.14, 'rgba(3,7,14,.92)');
      grad.addColorStop(0.86, 'rgba(3,7,14,.92)');
      grad.addColorStop(1, 'rgba(3,7,14,.12)');
      g.fillStyle = grad;
      g.fillRect(0, 5, w, h - 10);
      g.strokeStyle = c.accent;
      g.lineWidth = 2;
      g.strokeRect(14, 9, w - 28, h - 18);
      g.fillStyle = 'rgba(225,245,255,.9)';
      g.font = '700 18px system-ui,sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowBlur = 14;
      g.shadowColor = c.accent;
      g.fillText(label, w / 2, h / 2 - 5);
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(185,220,255,.55)';
      g.font = '600 9px system-ui,sans-serif';
      g.fillText('HOVERLINE RACE CONTROL', w / 2, h / 2 + 17);
    });
  };
  runtime.buildTrackEngineering = function (c, R) {
    const W = runtime.track.halfW,
      dark = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x0b101c),
        roughness: 0.55,
        metalness: 0.76,
      }),
      steel = new runtime.T.MeshStandardMaterial({
        color: runtime.col(c.kind === 'city' ? 0x172238 : 0x526d7d),
        roughness: 0.46,
        metalness: 0.7,
      }),
      seamMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x202a3b),
        roughness: 0.66,
        metalness: 0.45,
      }),
      glowMat = new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.accent),
        transparent: true,
        opacity: 0.62,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
    const q = new runtime.T.Quaternion(),
      p = new runtime.T.Vector3(),
      sc = new runtime.T.Vector3(1, 1, 1),
      mx = new runtime.T.Matrix4();

    // Modular expansion joints make the road read as assembled engineering rather than one ribbon.
    const seamStep = runtime.SMALL ? 42 : 30,
      seamN = Math.floor(runtime.track.L / seamStep);
    const seams = new runtime.T.InstancedMesh(
      new runtime.T.BoxGeometry(W * 2 - 1.4, 0.045, 0.26),
      seamMat,
      seamN,
    );
    for (let i = 0; i < seamN; i++) {
      const s = runtime.sampleTrack((i * runtime.track.L) / seamN, runtime.tmpA);
      runtime.frameQuat(s, q);
      p.copy(s.pos).addScaledVector(s.up, 0.095);
      mx.compose(p, q, sc);
      seams.setMatrixAt(i, mx);
    }
    seams.instanceMatrix.needsUpdate = true;
    seams.frustumCulled = false;
    runtime.worldGroup.add(seams);

    // Longitudinal recessed grooves: low contrast so the driving surface stays dark/readable.
    const grooveMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(0x050811),
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
    });
    for (const lat of [-8.8, -4.4, 4.4, 8.8])
      runtime.worldGroup.add(runtime.ribbon(lat - 0.1, lat + 0.1, 0.105, 0.105, grooveMat, 14));

    // Edge housings + controlled light cores.
    const edgeStep = runtime.SMALL ? 34 : 24,
      edgeN = Math.floor(runtime.track.L / edgeStep) * 2;
    const housings = new runtime.T.InstancedMesh(
      new runtime.T.BoxGeometry(1.22, 0.62, 5.8),
      dark,
      edgeN,
    );
    const cores = new runtime.T.InstancedMesh(
      new runtime.T.BoxGeometry(0.16, 0.13, 4.4),
      glowMat,
      edgeN,
    );
    let ei = 0;
    for (let i = 0; i < edgeN / 2; i++) {
      const s = runtime.sampleTrack((i * runtime.track.L) / (edgeN / 2), runtime.tmpA);
      runtime.frameQuat(s, q);
      for (const side of [-1, 1]) {
        p.copy(s.pos)
          .addScaledVector(s.right, side * (W + 0.62))
          .addScaledVector(s.up, 0.42);
        mx.compose(p, q, sc);
        housings.setMatrixAt(ei, mx);
        p.copy(s.pos)
          .addScaledVector(s.right, side * (W + 0.91))
          .addScaledVector(s.up, 0.55);
        mx.compose(p, q, sc);
        cores.setMatrixAt(ei, mx);
        ei++;
      }
    }
    housings.instanceMatrix.needsUpdate = true;
    cores.instanceMatrix.needsUpdate = true;
    housings.frustumCulled = false;
    cores.frustumCulled = false;
    runtime.worldGroup.add(housings, cores);
    runtime.worldFX.pulseMats.push({
      mat: glowMat,
      base: 0.48,
      amp: 0.18,
      speed: 2.2,
      phase: 0.4,
    });

    // Underside cross-ribs and side mechanical knuckles expose the track's structural depth.
    const ribStep = runtime.SMALL ? 72 : 48,
      ribN = Math.floor(runtime.track.L / ribStep);
    const ribs = new runtime.T.InstancedMesh(
      new runtime.T.BoxGeometry(W * 2 + 4.4, 0.48, 0.72),
      steel,
      ribN,
    );
    const jointGeo = new runtime.T.BoxGeometry(1.5, 1.05, 1.35),
      joints = new runtime.T.InstancedMesh(jointGeo, dark, ribN * 2);
    let ji = 0;
    for (let i = 0; i < ribN; i++) {
      const s = runtime.sampleTrack((i * runtime.track.L) / ribN, runtime.tmpA);
      runtime.frameQuat(s, q);
      p.copy(s.pos).addScaledVector(s.up, -3.45);
      mx.compose(p, q, sc);
      ribs.setMatrixAt(i, mx);
      for (const side of [-1, 1]) {
        p.copy(s.pos)
          .addScaledVector(s.right, side * (W + 1.2))
          .addScaledVector(s.up, -2.55);
        mx.compose(p, q, sc);
        joints.setMatrixAt(ji++, mx);
      }
    }
    ribs.instanceMatrix.needsUpdate = true;
    joints.instanceMatrix.needsUpdate = true;
    ribs.frustumCulled = false;
    joints.frustumCulled = false;
    runtime.worldGroup.add(ribs, joints);

    // Speed pads get a physical recessed tray and narrow animated energy rails.
    const padBase = new runtime.T.MeshStandardMaterial({
      color: runtime.col(0x0b0f18),
      roughness: 0.32,
      metalness: 0.82,
      emissive: runtime.col(c.accent2),
      emissiveIntensity: 0.045,
    });
    for (const pd of runtime.track.pads) {
      const s = runtime.sampleTrack(pd.s, runtime.tmpA),
        gr = new runtime.T.Group();
      gr.position.copy(s.pos).addScaledVector(s.right, pd.lat).addScaledVector(s.up, 0.035);
      runtime.frameQuat(s, gr.quaternion);
      const tray = new runtime.T.Mesh(
        new runtime.T.BoxGeometry(pd.risky ? 5.1 : 9.9, 0.18, 14.8),
        padBase,
      );
      tray.position.y = -0.11;
      gr.add(tray);
      const em = new runtime.T.MeshBasicMaterial({
        color: runtime.col(pd.risky ? 0xffe25a : c.accent2),
        transparent: true,
        opacity: 0.46,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
      for (const sx of [-1, 1]) {
        const r = new runtime.T.Mesh(new runtime.T.BoxGeometry(0.14, 0.06, 13.6), em);
        r.position.set(sx * ((pd.risky ? 5.1 : 9.9) / 2 - 0.42), 0.03, 0);
        gr.add(r);
      }
      runtime.worldGroup.add(gr);
      runtime.worldFX.pulseMats.push({
        mat: em,
        base: 0.32,
        amp: 0.22,
        speed: 4.2,
        phase: pd.s * 0.01,
      });
    }

    // Maintenance/service decks provide small- and medium-scale references beside the track.
    const deckMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x111927),
        roughness: 0.5,
        metalness: 0.74,
      }),
      warnMat = new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.accent2),
        transparent: true,
        opacity: 0.58,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
    for (let i = 0; i < (runtime.SMALL ? 4 : 7); i++) {
      const d = (0.14 + i * 0.127) * runtime.track.L,
        s = runtime.sampleTrack(d, runtime.tmpA),
        side = i % 2 ? 1 : -1,
        gr = new runtime.T.Group();
      gr.position
        .copy(s.pos)
        .addScaledVector(s.right, side * (W + 8.6))
        .addScaledVector(s.up, -0.55);
      runtime.frameQuat(s, gr.quaternion);
      const deck = new runtime.T.Mesh(new runtime.T.BoxGeometry(9, 0.65, 16), deckMat);
      gr.add(deck);
      const lip = new runtime.T.Mesh(new runtime.T.BoxGeometry(9, 0.15, 0.28), warnMat);
      lip.position.set(0, 0.48, -7.6);
      gr.add(lip);
      const mast = new runtime.T.Mesh(new runtime.T.BoxGeometry(0.35, 4, 0.35), dark);
      mast.position.set(side > 0 ? -3.7 : 3.7, 2, 2.5);
      gr.add(mast);
      runtime.worldGroup.add(gr);
    }
    runtime.worldFX.pulseMats.push({
      mat: warnMat,
      base: 0.35,
      amp: 0.25,
      speed: 1.7,
      phase: 0.6,
    });

    // Track-section numbering sprites at deliberately spaced locations.
    for (let i = 0; i < 4; i++) {
      const smp = runtime.sampleTrack((0.1 + i * 0.235) * runtime.track.L, runtime.tmpA),
        side = i % 2 ? 1 : -1;
      const tx = runtime.techPanelTexture(c, 'SECTOR 0' + (i + 1));
      const mat = new runtime.T.SpriteMaterial({
        map: tx,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: runtime.T.AdditiveBlending,
      });
      const sp = new runtime.T.Sprite(mat);
      sp.position
        .copy(smp.pos)
        .addScaledVector(smp.right, side * (W + 9.5))
        .addScaledVector(smp.up, 6.8);
      sp.scale.set(18, 6.8, 1);
      runtime.worldGroup.add(sp);
      runtime.worldFX.holo.push({
        obj: sp,
        mat,
        phase: i * 1.3,
        base: 0.52,
        bob: 0.12,
      });
    }
  };
  runtime.buildStartComplex = function (c) {
    const W = runtime.track.halfW,
      s = runtime.sampleTrack(0, runtime.tmpA),
      gr = new runtime.T.Group();
    gr.position.copy(s.pos);
    runtime.frameQuat(s, gr.quaternion);
    const dark = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x0a101c),
        roughness: 0.4,
        metalness: 0.82,
      }),
      steel = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x29374c),
        roughness: 0.44,
        metalness: 0.74,
      }),
      em = new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.accent),
        transparent: true,
        opacity: 0.58,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
    // Larger professional start gantry layered around the existing finish beam.
    for (const sx of [-1, 1]) {
      const p = new runtime.T.Mesh(new runtime.T.BoxGeometry(1.05, 13, 0.9), dark);
      p.position.set(sx * (W + 4.1), 6.2, -2.8);
      gr.add(p);
      const foot = new runtime.T.Mesh(new runtime.T.BoxGeometry(3.2, 0.8, 4.6), steel);
      foot.position.set(sx * (W + 4.1), 0.1, -2.8);
      gr.add(foot);
    }
    const top = new runtime.T.Mesh(new runtime.T.BoxGeometry(W * 2 + 9.4, 0.75, 1.15), dark);
    top.position.set(0, 12.2, -2.8);
    gr.add(top);
    const strip = new runtime.T.Mesh(new runtime.T.BoxGeometry(W * 2 + 7.6, 0.12, 0.2), em);
    strip.position.set(0, 11.65, -2.12);
    gr.add(strip);

    // Physical start lamps react to the existing countdown state (visual-only).
    for (let i = 0; i < 5; i++) {
      const lm = new runtime.T.MeshBasicMaterial({
        color: 0x321015,
        transparent: true,
        opacity: 0.7,
      });
      const bulb = new runtime.T.Mesh(new runtime.T.SphereGeometry(0.42, 10, 8), lm);
      bulb.position.set((i - 2) * 1.35, 10.75, -2.25);
      gr.add(bulb);
      runtime.worldFX.startLights.push({
        mat: lm,
        index: i,
      });
    }

    // Grid box markings and pit/service bays.
    const gridMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent),
      transparent: true,
      opacity: 0.27,
      depthWrite: false,
    });
    for (let lane = 0; lane < 2; lane++)
      for (let row = 0; row < 3; row++) {
        const m = new runtime.T.Mesh(
          new runtime.T.PlaneGeometry(4.4, 7.2).rotateX(-Math.PI / 2),
          gridMat,
        );
        m.position.set((lane ? 1 : -1) * 4.5, 0.14, 8 + row * 10);
        gr.add(m);
      }
    for (const side of [-1, 1]) {
      const deck = new runtime.T.Mesh(new runtime.T.BoxGeometry(10, 0.6, 36), dark);
      deck.position.set(side * (W + 8.8), -0.6, 14);
      gr.add(deck);
      for (let j = 0; j < 4; j++) {
        const l = new runtime.T.Mesh(new runtime.T.BoxGeometry(7, 0.08, 0.35), em);
        l.position.set(side * (W + 8.8), 0.0, -1 + j * 9);
        gr.add(l);
      }
    }
    runtime.worldGroup.add(gr);
    runtime.worldFX.pulseMats.push({
      mat: em,
      base: 0.4,
      amp: 0.22,
      speed: 2.1,
      phase: 0,
    });
  };
  runtime.buildCityArchitecture = function (c, R) {
    // Three reusable building families supplement the base skyline: tapered towers, stacked cores, and spires.
    const up = new runtime.T.Vector3(0, 1, 0),
      q = new runtime.T.Quaternion(),
      p = new runtime.T.Vector3(),
      sc = new runtime.T.Vector3(),
      m4 = new runtime.T.Matrix4();
    const taperN = runtime.SMALL ? 45 : 90,
      taperMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x111a30),
        roughness: 0.48,
        metalness: 0.62,
        emissive: runtime.col(c.accent),
        emissiveIntensity: 0.07,
      });
    const taper = new runtime.T.InstancedMesh(
      new runtime.T.CylinderGeometry(1, 0.64, 1, 6),
      taperMat,
      taperN,
    );
    for (let i = 0; i < taperN; i++) {
      const a = R() * runtime.TAU,
        rr = 680 + R() * 1450,
        h = 80 + R() * 360,
        w = 10 + R() * 26;
      p.set(Math.cos(a) * rr, -300 + h / 2, Math.sin(a) * rr);
      q.setFromAxisAngle(up, R() * runtime.TAU);
      sc.set(w, h, w * (0.72 + R() * 0.5));
      m4.compose(p, q, sc);
      taper.setMatrixAt(i, m4);
    }
    taper.instanceMatrix.needsUpdate = true;
    taper.frustumCulled = false;
    runtime.worldGroup.add(taper);
    const stackN = runtime.SMALL ? 28 : 56,
      stackMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x0c1528),
        roughness: 0.4,
        metalness: 0.76,
        emissive: runtime.col(c.accent2),
        emissiveIntensity: 0.055,
      });
    const stack = new runtime.T.InstancedMesh(
      new runtime.T.BoxGeometry(1, 1, 1),
      stackMat,
      stackN * 3,
    );
    let k = 0,
      built = 0,
      tries = 0;
    while (built < stackN && tries < stackN * 18) {
      tries++;
      const a = R() * runtime.TAU,
        rr = 520 + R() * 1300,
        bx = Math.cos(a) * rr,
        bz = Math.sin(a) * rr,
        w = 12 + R() * 23,
        total = 120 + R() * 330;
      if (runtime.clearance(bx, bz) < 110) continue;
      for (let tier = 0; tier < 3; tier++) {
        const h = total * (0.44 - tier * 0.08),
          y = -300 + total * (0.18 + tier * 0.25),
          scale = 1 - tier * 0.18;
        p.set(bx + (tier - 1) * R() * 6, y, bz + (tier - 1) * R() * 6);
        q.setFromAxisAngle(up, a * 0.2 + R() * 0.25);
        sc.set(w * scale, h, w * (0.7 + R() * 0.45) * scale);
        m4.compose(p, q, sc);
        stack.setMatrixAt(k++, m4);
      }
      built++;
    }
    stack.count = k;
    stack.instanceMatrix.needsUpdate = true;
    stack.frustumCulled = false;
    runtime.worldGroup.add(stack);

    // Twin-tower bridge landmark.
    const smp = runtime.sampleTrack(runtime.track.L * 0.22, runtime.tmpA),
      side = smp.k >= 0 ? -1 : 1,
      center = smp.pos.clone().addScaledVector(smp.right, side * 175);
    const landmark = new runtime.T.Group(),
      lm = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x10182b),
        roughness: 0.34,
        metalness: 0.82,
        emissive: runtime.col(c.accent2),
        emissiveIntensity: 0.1,
      });
    landmark.position.set(center.x, -300, center.z);
    for (const sx of [-1, 1]) {
      const tower = new runtime.T.Mesh(new runtime.T.CylinderGeometry(17, 23, 330, 8), lm);
      tower.position.set(sx * 42, 165, 0);
      landmark.add(tower);
      const crown = new runtime.T.Mesh(
        new runtime.T.TorusGeometry(20, 1.3, 6, 24),
        new runtime.T.MeshBasicMaterial({
          color: runtime.col(c.accent),
          transparent: true,
          opacity: 0.48,
          blending: runtime.T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      crown.position.set(sx * 42, 330, 0);
      crown.rotation.x = Math.PI / 2;
      landmark.add(crown);
    }
    const bridge = new runtime.T.Mesh(new runtime.T.BoxGeometry(66, 7, 12), lm);
    bridge.position.set(0, 245, 0);
    landmark.add(bridge);
    runtime.worldGroup.add(landmark);

    // Monumental ring and giant animated billboard, deliberately tied to track sectors.
    const rs = runtime.sampleTrack(runtime.track.L * 0.55, runtime.tmpA),
      ring = new runtime.T.Mesh(
        new runtime.T.TorusGeometry(82, 5.5, 8, 64),
        new runtime.T.MeshStandardMaterial({
          color: runtime.col(0x17203a),
          roughness: 0.32,
          metalness: 0.85,
          emissive: runtime.col(c.accent),
          emissiveIntensity: 0.28,
        }),
      );
    ring.position
      .copy(rs.pos)
      .addScaledVector(rs.right, -185)
      .addScaledVector(runtime.WORLD_UP, 85);
    ring.lookAt(rs.pos);
    runtime.worldGroup.add(ring);
    runtime.worldFX.rotors.push({
      obj: ring,
      axis: 'z',
      speed: 0.008,
    });
    const bs = runtime.sampleTrack(runtime.track.L * 0.73, runtime.tmpA),
      btx = runtime.techPanelTexture(c, 'CLOUDLINE // 07'),
      bm = new runtime.T.MeshBasicMaterial({
        map: btx,
        transparent: true,
        opacity: 0.72,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
        side: runtime.T.DoubleSide,
      });
    const board = new runtime.T.Mesh(new runtime.T.PlaneGeometry(74, 28), bm);
    board.position
      .copy(bs.pos)
      .addScaledVector(bs.right, 155)
      .addScaledVector(runtime.WORLD_UP, 55);
    board.lookAt(bs.pos);
    runtime.worldGroup.add(board);
    runtime.worldFX.pulseMats.push({
      mat: bm,
      base: 0.56,
      amp: 0.18,
      speed: 1.25,
      phase: 0.4,
    });

    // A few local lights near landmarks; restrained count avoids a point-light-heavy scene.
    for (const f of [0.22, 0.55, 0.73]) {
      const ss = runtime.sampleTrack(runtime.track.L * f, runtime.tmpA),
        pl = new runtime.T.PointLight(runtime.col(f === 0.55 ? c.accent : c.accent2), 0.65, 180);
      pl.position.copy(ss.pos).addScaledVector(runtime.WORLD_UP, 22);
      runtime.worldGroup.add(pl);
    }
  };
  runtime.buildBorealArchitecture = function (c, R) {
    // Distant mountain ring closes the horizon with varied silhouettes.
    const n = runtime.SMALL ? 58 : 105,
      mat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x344f66),
        roughness: 1,
        metalness: 0,
        flatShading: true,
        emissive: runtime.col(c.accent),
        emissiveIntensity: 0.025,
      });
    const inst = new runtime.T.InstancedMesh(new runtime.T.ConeGeometry(1, 1, 6, 1), mat, n),
      m4 = new runtime.T.Matrix4(),
      q = new runtime.T.Quaternion(),
      sc = new runtime.T.Vector3(),
      p = new runtime.T.Vector3();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * runtime.TAU + (R() - 0.5) * 0.08,
        rr = 1850 + R() * 1150,
        h = 330 + R() * 720,
        w = 150 + R() * 320;
      p.set(Math.cos(a) * rr, -100 + h / 2, Math.sin(a) * rr);
      q.setFromAxisAngle(runtime.WORLD_UP, R() * runtime.TAU);
      sc.set(w, h, w * (0.7 + R() * 0.55));
      m4.compose(p, q, sc);
      inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    runtime.worldGroup.add(inst);

    // Crystalline arch landmark.
    const as = runtime.sampleTrack(runtime.track.L * 0.29, runtime.tmpA),
      ag = new runtime.T.Group();
    ag.position
      .copy(as.pos)
      .addScaledVector(as.right, (as.k >= 0 ? -1 : 1) * 150)
      .addScaledVector(runtime.WORLD_UP, -15);
    const crystal = new runtime.T.MeshStandardMaterial({
      color: runtime.col(0xa8eaff),
      roughness: 0.22,
      metalness: 0.08,
      emissive: runtime.col(c.accent),
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.92,
    });
    const left = new runtime.T.Mesh(new runtime.T.ConeGeometry(13, 78, 6), crystal),
      right = left.clone();
    left.position.set(-34, 39, 0);
    right.position.set(34, 39, 0);
    left.rotation.z = -0.35;
    right.rotation.z = 0.35;
    ag.add(left, right);
    const cap = new runtime.T.Mesh(new runtime.T.CylinderGeometry(8, 12, 72, 6), crystal);
    cap.position.set(0, 82, 0);
    cap.rotation.z = Math.PI / 2;
    ag.add(cap);
    runtime.worldGroup.add(ag);

    // Research facility: modular low buildings, antenna and searchlight near a later sector.
    const rs = runtime.sampleTrack(runtime.track.L * 0.76, runtime.tmpA),
      side = rs.k >= 0 ? -1 : 1,
      rg = new runtime.T.Group();
    rg.position
      .copy(rs.pos)
      .addScaledVector(rs.right, side * 125)
      .addScaledVector(runtime.WORLD_UP, -7);
    const dark = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x233b4b),
        roughness: 0.46,
        metalness: 0.72,
        emissive: runtime.col(c.accent2),
        emissiveIntensity: 0.06,
      }),
      light = new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.accent),
        transparent: true,
        opacity: 0.5,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
    for (let i = 0; i < 4; i++) {
      const mod = new runtime.T.Mesh(new runtime.T.BoxGeometry(22, 8, 15), dark);
      mod.position.set((i - 1.5) * 19, 4, (i % 2) * 14);
      rg.add(mod);
      const strip = new runtime.T.Mesh(new runtime.T.BoxGeometry(15, 0.15, 0.18), light);
      strip.position.set((i - 1.5) * 19, 7.5, (i % 2) * 14 + 7.55);
      rg.add(strip);
    }
    const mast = new runtime.T.Mesh(new runtime.T.CylinderGeometry(0.55, 0.8, 38, 8), dark);
    mast.position.set(0, 25, -14);
    rg.add(mast);
    const dish = new runtime.T.Mesh(new runtime.T.TorusGeometry(7, 0.65, 6, 24), light);
    dish.position.set(0, 44, -14);
    dish.rotation.x = 1.05;
    rg.add(dish);
    runtime.worldGroup.add(rg);
    runtime.worldFX.rotors.push({
      obj: dish,
      axis: 'y',
      speed: 0.018,
    });
    runtime.worldFX.pulseMats.push({
      mat: light,
      base: 0.35,
      amp: 0.22,
      speed: 1.3,
      phase: 0.8,
    });

    // Glacial wall / chasm silhouette along another sector.
    const gs = runtime.sampleTrack(runtime.track.L * 0.58, runtime.tmpA),
      gm = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x6388a2),
        roughness: 0.92,
        flatShading: true,
        emissive: runtime.col(c.accent2),
        emissiveIntensity: 0.025,
      });
    for (let i = 0; i < 14; i++) {
      const b = new runtime.T.Mesh(
        new runtime.T.ConeGeometry(18 + R() * 18, 80 + R() * 130, 5, 1),
        gm,
      );
      b.position
        .copy(gs.pos)
        .addScaledVector(gs.right, 210 + i * 26)
        .addScaledVector(runtime.WORLD_UP, 20 + R() * 25)
        .addScaledVector(gs.tan, (i - 7) * 22);
      b.rotation.y = R() * runtime.TAU;
      runtime.worldGroup.add(b);
    }
  };
  runtime.buildWorld = function (ci) {
    if (runtime.worldGroup) {
      runtime.scene.remove(runtime.worldGroup);
      runtime.disposeObj(runtime.worldGroup);
    }
    runtime.worldGroup = new runtime.T.Group();
    runtime.scene.add(runtime.worldGroup);
    runtime.padTex = null;
    runtime.slickTex = null;
    runtime.cloudTexes = [];
    runtime.auroraMats = [];
    runtime.Hazards.list = [];
    runtime.resetWorldFX();
    const c = runtime.CIRCUITS[ci],
      R = runtime.rng(ci * 977 + 13);
    runtime.applyBackground();
    runtime.scene.fog = new runtime.T.Fog(runtime.col(c.fog), 260, 2300);
    document.documentElement.style.setProperty('--accent', c.accent);
    document.documentElement.style.setProperty('--accent2', c.accent2);
    runtime.worldGroup.add(
      new runtime.T.HemisphereLight(runtime.col(c.hemiSky), runtime.col(c.hemiGround), 0.88),
    );
    const moon = new runtime.T.DirectionalLight(runtime.col(c.moon), 1.0);
    moon.position.set(-300, 500, 200);
    runtime.worldGroup.add(moon);
    const rim = new runtime.T.DirectionalLight(runtime.col(c.accent2), 0.24);
    rim.position.set(420, 180, -520);
    runtime.worldGroup.add(rim);
    runtime.buildTrackData(c);
    runtime.buildSkyAtmosphere(c);
    const W = runtime.track.halfW;

    // road: layered gradient, panel seams, grain and soft glowing edge rails instead of a flat tint + hard lines
    const roadTex = runtime.canvasTex(
      512,
      512,
      (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#060a13');
        grad.addColorStop(0.07, '#0b1120');
        grad.addColorStop(0.5, '#151f36');
        grad.addColorStop(0.93, '#0b1120');
        grad.addColorStop(1, '#060a13');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        // fine speckle so the surface reads as worked metal rather than a flat tint
        for (let i = 0; i < 1100; i++) {
          const x = Math.random() * w,
            y = Math.random() * h,
            r = Math.random() * 1.1 + 0.2;
          g.fillStyle = 'rgba(170,205,255,' + Math.random() * 0.06 + ')';
          g.beginPath();
          g.arc(x, y, r, 0, runtime.TAU);
          g.fill();
        }
        // panel seams: a few lengthwise + several crosswise, giving the surface real segmentation
        g.strokeStyle = 'rgba(150,195,255,.1)';
        g.lineWidth = 2;
        for (let i = 1; i < 4; i++) {
          g.beginPath();
          g.moveTo((i * w) / 4, 0);
          g.lineTo((i * w) / 4, h);
          g.stroke();
        }
        g.strokeStyle = 'rgba(150,195,255,.16)';
        g.lineWidth = 3;
        for (let y = 0; y < h; y += h / 7) {
          g.beginPath();
          g.moveTo(0, y + 3);
          g.lineTo(w, y + 3);
          g.stroke();
        }
        // soft glowing centre dash instead of a flat block
        const cx = w / 2,
          lg = g.createLinearGradient(0, h * 0.05, 0, h * 0.45);
        lg.addColorStop(0, 'rgba(0,0,0,0)');
        lg.addColorStop(0.5, c.accent);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg;
        g.fillRect(cx - 3, h * 0.05, 6, h * 0.4);
        // edge rails: a bright core with an inward glow falloff, replacing the old hard 4px bar
        const edgeGlow = (dir) => {
          const x0 = dir > 0 ? 0 : w,
            gg = g.createLinearGradient(x0, 0, x0 + dir * 30, 0);
          gg.addColorStop(0, 'rgba(255,255,255,.95)');
          gg.addColorStop(0.2, c.accent);
          gg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gg;
          g.fillRect(Math.min(x0, x0 + dir * 30), 0, 30, h);
        };
        edgeGlow(1);
        edgeGlow(-1);
        g.fillStyle = c.accent;
        g.fillRect(0, 0, 4, h);
        g.fillRect(w - 4, 0, 4, h);
      },
      true,
    );
    runtime.worldGroup.add(
      runtime.ribbon(
        -W,
        W,
        0,
        0,
        new runtime.T.MeshStandardMaterial({
          map: roadTex,
          emissiveMap: roadTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.16,
          roughness: 0.52,
          metalness: 0.42,
        }),
        24,
      ),
    );
    const edgeMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent),
    });
    runtime.worldGroup.add(
      runtime.ribbon(-W, -W + 0.7, 0.07, 0.07, edgeMat, 8),
      runtime.ribbon(W - 0.7, W, 0.07, 0.07, edgeMat, 8),
    );
    const skirt = new runtime.T.MeshStandardMaterial({
      color: runtime.col(0x0a0f1a),
      roughness: 0.7,
      metalness: 0.5,
      side: runtime.T.DoubleSide,
    });
    runtime.worldGroup.add(
      runtime.ribbon(-W, -W, 0, -3.2, skirt, 20),
      runtime.ribbon(W, W, 0, -3.2, skirt, 20),
      runtime.ribbon(-W, W, -3.2, -3.2, skirt, 20),
    );
    const railMat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent2),
      transparent: true,
      opacity: 0.3,
      side: runtime.T.DoubleSide,
      depthWrite: false,
      blending: runtime.T.AdditiveBlending,
    });
    runtime.worldGroup.add(
      runtime.ribbon(-W, -W, 0, 1.1, railMat, 20),
      runtime.ribbon(W, W, 0, 1.1, railMat, 20),
    );

    // pillars
    const pn = Math.floor(runtime.track.L / 70),
      floorY = c.kind === 'city' ? -300 : -100;
    const pil = new runtime.T.InstancedMesh(
      new runtime.T.CylinderGeometry(1.3, 2.4, 1, 8),
      new runtime.T.MeshStandardMaterial({
        color: runtime.col(c.kind === 'city' ? 0x121a30 : 0x9fc4dc),
        roughness: 0.6,
        metalness: 0.3,
      }),
      pn,
    );
    const dm = new runtime.T.Matrix4(),
      q0 = new runtime.T.Quaternion(),
      sc = new runtime.T.Vector3(),
      ps = new runtime.T.Vector3();
    for (let i = 0; i < pn; i++) {
      const p = runtime.track.pos[Math.floor((i * 70) / runtime.track.ds) % runtime.track.N],
        h = Math.max(4, p.y - 4 - floorY);
      ps.set(p.x, floorY + h / 2, p.z);
      sc.set(1, h, 1);
      dm.compose(ps, q0, sc);
      pil.setMatrixAt(i, dm);
    }
    pil.frustumCulled = false;
    runtime.worldGroup.add(pil);

    // speed pads
    runtime.track.pads = [];
    runtime.padTex = runtime.canvasTex(
      128,
      256,
      (g, w, h) => {
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#fff';
        g.lineWidth = 14;
        g.lineJoin = 'miter';
        for (let i = 0; i < 3; i++) {
          const y = 30 + i * 80;
          g.beginPath();
          g.moveTo(14, y + 40);
          g.lineTo(w / 2, y);
          g.lineTo(w - 14, y + 40);
          g.stroke();
        }
      },
      true,
    );
    const pf = [0.07, 0.2, 0.34, 0.5, 0.63, 0.78, 0.9],
      pl = [0, -6, 6, 0, 6, -6, 0];
    pf.forEach((f, i) => {
      const s = f * runtime.track.L,
        mat = new runtime.T.MeshBasicMaterial({
          map: runtime.padTex,
          color: runtime.col(c.accent2),
          transparent: true,
          opacity: 0.72,
          blending: runtime.T.AdditiveBlending,
          depthWrite: false,
        });
      runtime.track.pads.push({
        s,
        lat: pl[i],
        mat,
        flash: 0,
      });
      const m = new runtime.T.Mesh(new runtime.T.PlaneGeometry(9, 14).rotateX(-Math.PI / 2), mat);
      runtime.sampleTrack(s, runtime.tmpA);
      m.position
        .copy(runtime.tmpA.pos)
        .addScaledVector(runtime.tmpA.right, pl[i])
        .addScaledVector(runtime.tmpA.up, 0.14);
      runtime.frameQuat(runtime.tmpA, m.quaternion);
      runtime.worldGroup.add(m);
    });
    // risk-gate pads: threaded between a tight barrier pair, reward the tighter line with a bigger kick
    (c.shortcuts || []).forEach((sc) => {
      const s = sc.f * runtime.track.L,
        mat = new runtime.T.MeshBasicMaterial({
          map: runtime.padTex,
          color: runtime.col(0xffe25a),
          transparent: true,
          opacity: 0.8,
          blending: runtime.T.AdditiveBlending,
          depthWrite: false,
        });
      runtime.track.pads.push({
        s,
        lat: sc.lat,
        mat,
        flash: 0,
        risky: true,
      });
      const m = new runtime.T.Mesh(new runtime.T.PlaneGeometry(4.2, 12).rotateX(-Math.PI / 2), mat);
      runtime.sampleTrack(s, runtime.tmpA);
      m.position
        .copy(runtime.tmpA.pos)
        .addScaledVector(runtime.tmpA.right, sc.lat)
        .addScaledVector(runtime.tmpA.up, 0.14);
      runtime.frameQuat(runtime.tmpA, m.quaternion);
      runtime.worldGroup.add(m);
    });
    runtime.buildHazards(c);
    runtime.buildTrackEngineering(c, R);

    // start gate + finish line
    runtime.sampleTrack(0, runtime.tmpA);
    const gate = new runtime.T.Group();
    gate.position.copy(runtime.tmpA.pos);
    runtime.frameQuat(runtime.tmpA, gate.quaternion);
    const checker = runtime.canvasTex(
      256,
      32,
      (g, w, h) => {
        for (let y = 0; y < 2; y++)
          for (let x = 0; x < 16; x++) {
            g.fillStyle = (x + y) % 2 ? '#fff' : '#111';
            g.fillRect(x * 16, y * 16, 16, 16);
          }
      },
      true,
    );
    const line = new runtime.T.Mesh(
      new runtime.T.PlaneGeometry(2 * W, 3).rotateX(-Math.PI / 2),
      new runtime.T.MeshBasicMaterial({
        map: checker,
        transparent: true,
        opacity: 0.85,
      }),
    );
    line.position.y = 0.12;
    gate.add(line);
    const gmat = new runtime.T.MeshBasicMaterial({
      color: runtime.col(c.accent),
    });
    const px = new runtime.T.Mesh(new runtime.T.BoxGeometry(1.2, 11, 1.2), skirt);
    px.position.set(-W - 1.6, 5, 0);
    const px2 = px.clone();
    px2.position.x = W + 1.6;
    const bar = new runtime.T.Mesh(
      new runtime.T.BoxGeometry(2 * W + 5, 1.6, 1.4),
      new runtime.T.MeshBasicMaterial({
        map: checker,
      }),
    );
    bar.position.y = 11;
    const glow = new runtime.T.Mesh(new runtime.T.BoxGeometry(2 * W + 5, 0.3, 1.5), gmat);
    glow.position.y = 10.1;
    gate.add(px, px2, bar, glow);
    runtime.worldGroup.add(gate);
    runtime.buildStartComplex(c);

    // sky: layered star fields with different point sizes/brightness instead of a flat uniform texture
    const addStars = (count, size, op, radius) => {
      const sg = new runtime.T.BufferGeometry(),
        sp = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const a = R() * runtime.TAU,
          e = Math.acos(1 - R() * 0.96),
          r = radius;
        sp[3 * i] = Math.sin(e) * Math.cos(a) * r;
        sp[3 * i + 1] = Math.cos(e) * r;
        sp[3 * i + 2] = Math.sin(e) * Math.sin(a) * r;
      }
      sg.setAttribute('position', new runtime.T.BufferAttribute(sp, 3));
      const stars = new runtime.T.Points(
        sg,
        new runtime.T.PointsMaterial({
          color: 0xffffff,
          size,
          sizeAttenuation: false,
          transparent: true,
          opacity: op,
          fog: false,
          depthWrite: false,
        }),
      );
      stars.frustumCulled = false;
      runtime.worldGroup.add(stars);
    };
    addStars(runtime.SMALL ? 650 : 1050, 1.1, 0.58, 3750);
    addStars(runtime.SMALL ? 120 : 220, 2.2, 0.82, 3820);
    const glowTex = runtime.canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(210,225,255,.5)');
      gr.addColorStop(1, 'rgba(120,160,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
    const moonS = new runtime.T.Sprite(
      new runtime.T.SpriteMaterial({
        map: glowTex,
        color: runtime.col(c.moon),
        blending: runtime.T.AdditiveBlending,
        fog: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    moonS.position.set(-1500, 1000, -2600);
    moonS.scale.set(700, 700, 1);
    runtime.worldGroup.add(moonS);
    runtime.buildTrackside(c, R);
    if (c.kind === 'city') runtime.buildCity(c, R);
    else runtime.buildIce(c, R);
    runtime.addAmbientTraffic(c, R);
  };
  runtime.buildCity = function (c, R) {
    // Multiple independent cloud decks build parallax and keep the lower city partially obscured.
    const makeClouds = (rep, y, op, tint, drift) => {
      const t = runtime.canvasTex(
        512,
        512,
        (g, w, h) => {
          g.clearRect(0, 0, w, h);
          for (let i = 0; i < 220; i++) {
            const x = Math.random() * w,
              y2 = Math.random() * h,
              r = 18 + Math.random() * 70;
            for (const ox of [-w, 0, w])
              for (const oy of [-h, 0, h]) {
                const gr = g.createRadialGradient(x + ox, y2 + oy, 0, x + ox, y2 + oy, r);
                gr.addColorStop(0, 'rgba(220,230,255,' + (0.08 + Math.random() * 0.12) + ')');
                gr.addColorStop(0.5, 'rgba(145,175,230,.07)');
                gr.addColorStop(1, 'rgba(20,28,60,0)');
                g.fillStyle = gr;
                g.fillRect(x + ox - r, y2 + oy - r, r * 2, r * 2);
              }
          }
        },
        true,
      );
      t.repeat.set(rep, rep);
      runtime.cloudTexes.push(t);
      t.userData = {
        drift: drift || 0.001,
      };
      const m = new runtime.T.Mesh(
        new runtime.T.PlaneGeometry(10000, 10000).rotateX(-Math.PI / 2),
        new runtime.T.MeshBasicMaterial({
          map: t,
          color: runtime.col(tint),
          transparent: true,
          opacity: op,
          depthWrite: false,
          fog: true,
        }),
      );
      m.position.y = y;
      runtime.worldGroup.add(m);
    };
    const base = new runtime.T.Mesh(
      new runtime.T.PlaneGeometry(10000, 10000).rotateX(-Math.PI / 2),
      new runtime.T.MeshBasicMaterial({
        color: runtime.col(c.fog),
      }),
    );
    base.position.y = -345;
    runtime.worldGroup.add(base);
    makeClouds(7, -142, 0.48, 0x7084c0, 0.0007);
    makeClouds(10, -96, 0.62, 0x91a7df, 0.0011);
    makeClouds(15, -54, 0.38, 0xb5c6ef, 0.0017);

    // Procedural emissive façade atlas. Lit windows are irregular, with occasional advert strips.
    const win = runtime.canvasTex(
      96,
      384,
      (g, w, h) => {
        g.fillStyle = '#03050a';
        g.fillRect(0, 0, w, h);
        const cols = ['#ffd98a', '#7feaff', '#ff8ac2', '#bfe0ff', '#9effd9'];
        for (let y = 8; y < h - 6; y += 12)
          for (let x = 5; x < w - 5; x += 11) {
            if (Math.random() < 0.37) {
              g.fillStyle = cols[(Math.random() * cols.length) | 0];
              g.globalAlpha = 0.35 + Math.random() * 0.55;
              g.fillRect(x, y, 5 + (Math.random() > 0.86 ? 3 : 0), 6);
            }
          }
        g.globalAlpha = 1;
        for (let i = 0; i < 3; i++)
          if (Math.random() > 0.45) {
            const x = 10 + i * 28;
            const gr = g.createLinearGradient(0, 0, 0, h);
            gr.addColorStop(0, 'rgba(62,230,255,0)');
            gr.addColorStop(0.35, 'rgba(62,230,255,.65)');
            gr.addColorStop(0.72, 'rgba(255,61,138,.6)');
            gr.addColorStop(1, 'rgba(255,61,138,0)');
            g.fillStyle = gr;
            g.fillRect(x, 0, 3, h);
          }
      },
      true,
    );

    // Main near/mid city layer.
    const count = runtime.SMALL ? 190 : 330,
      inst = new runtime.T.InstancedMesh(
        new runtime.T.BoxGeometry(1, 1, 1),
        new runtime.T.MeshStandardMaterial({
          color: 0xffffff,
          emissiveMap: win,
          emissive: 0xffffff,
          emissiveIntensity: 0.82,
          roughness: 0.66,
          metalness: 0.42,
        }),
        count,
      );
    const m4 = new runtime.T.Matrix4(),
      q = new runtime.T.Quaternion(),
      sc = new runtime.T.Vector3(),
      ps = new runtime.T.Vector3(),
      rr = runtime.rng(7),
      tmpC = new runtime.T.Color(),
      up = new runtime.T.Vector3(0, 1, 0);
    let n = 0;
    for (let tries = 0; tries < 1900 && n < count; tries++) {
      const spread = rr() < 0.62 ? 900 : 1750,
        x = (rr() * 2 - 1) * spread,
        z = (rr() * 2 - 1) * spread;
      if (runtime.clearance(x, z) < 92) continue;
      const w = 12 + rr() * 34,
        d = 12 + rr() * 34,
        top = -75 + Math.pow(rr(), 1.9) * 390,
        bot = -300,
        h = top - bot;
      q.setFromAxisAngle(up, rr() * runtime.TAU);
      ps.set(x, bot + h / 2, z);
      sc.set(w, h, d);
      m4.compose(ps, q, sc);
      inst.setMatrixAt(n, m4);
      tmpC.setHSL(0.6 + rr() * 0.085, 0.32, 0.045 + rr() * 0.085);
      inst.setColorAt(n, tmpC);
      n++;
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    runtime.worldGroup.add(inst);

    // Far skyline layer: much larger silhouettes create the "city district" horizon.
    const farN = runtime.SMALL ? 75 : 155,
      farMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x080e20),
        roughness: 0.78,
        metalness: 0.36,
        emissive: runtime.col(c.accent),
        emissiveIntensity: 0.025,
      });
    const far = new runtime.T.InstancedMesh(
      new runtime.T.CylinderGeometry(1, 0.72, 1, 6),
      farMat,
      farN,
    );
    const fm = new runtime.T.Matrix4(),
      fq = new runtime.T.Quaternion(),
      fs = new runtime.T.Vector3(),
      fp = new runtime.T.Vector3();
    for (let i = 0; i < farN; i++) {
      const a = R() * runtime.TAU,
        rr2 = 1900 + R() * 1450,
        h = 210 + R() * 720,
        w = 28 + R() * 70;
      fp.set(Math.cos(a) * rr2, -300 + h / 2, Math.sin(a) * rr2);
      fq.setFromAxisAngle(runtime.WORLD_UP, R() * runtime.TAU);
      fs.set(w, h, w * (0.7 + R() * 0.6));
      fm.compose(fp, fq, fs);
      far.setMatrixAt(i, fm);
    }
    far.instanceMatrix.needsUpdate = true;
    far.frustumCulled = false;
    runtime.worldGroup.add(far);

    // Floating service platforms connect the track visually to the surrounding city.
    const platN = runtime.SMALL ? 14 : 28,
      pmat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x101a2d),
        roughness: 0.38,
        metalness: 0.8,
        emissive: runtime.col(c.accent2),
        emissiveIntensity: 0.08,
      });
    const plats = new runtime.T.InstancedMesh(
      new runtime.T.CylinderGeometry(1, 1, 0.28, 8),
      pmat,
      platN,
    );
    const pm = new runtime.T.Matrix4(),
      pq = new runtime.T.Quaternion(),
      ps2 = new runtime.T.Vector3(),
      pp2 = new runtime.T.Vector3();
    let pn2 = 0;
    for (let tries = 0; tries < 600 && pn2 < platN; tries++) {
      const a = R() * runtime.TAU,
        rr2 = 420 + R() * 1100,
        x = Math.cos(a) * rr2,
        z = Math.sin(a) * rr2;
      if (runtime.clearance(x, z) < 125) continue;
      pp2.set(x, -5 + R() * 250, z);
      pq.setFromAxisAngle(runtime.WORLD_UP, R() * runtime.TAU);
      const sz = 18 + R() * 34;
      ps2.set(sz, 1, sz * (0.65 + R() * 0.45));
      pm.compose(pp2, pq, ps2);
      plats.setMatrixAt(pn2++, pm);
    }
    plats.count = pn2;
    plats.instanceMatrix.needsUpdate = true;
    plats.frustumCulled = false;
    runtime.worldGroup.add(plats);

    // Large distant orbital/energy structures.
    for (let i = 0; i < (runtime.SMALL ? 2 : 4); i++) {
      const a = 0.7 + (i * runtime.TAU) / (runtime.SMALL ? 2 : 4),
        rr2 = 1280 + i * 290,
        mat = new runtime.T.MeshBasicMaterial({
          color: runtime.col(i % 2 ? c.accent : c.accent2),
          transparent: true,
          opacity: 0.11,
          blending: runtime.T.AdditiveBlending,
          depthWrite: false,
          fog: true,
        });
      const ring = new runtime.T.Mesh(new runtime.T.TorusGeometry(120 + i * 21, 2.4, 6, 52), mat);
      ring.position.set(Math.cos(a) * rr2, 210 + i * 72, Math.sin(a) * rr2);
      ring.rotation.set(0.6, a, 0.2);
      runtime.worldGroup.add(ring);
      runtime.worldFX.rotors.push({
        obj: ring,
        axis: i % 2 ? 'z' : 'x',
        speed: 0.022 + i * 0.007,
      });
      runtime.worldFX.pulseMats.push({
        mat,
        base: 0.065,
        amp: 0.055,
        speed: 0.75,
        phase: i,
      });
    }
    runtime.buildCityArchitecture(c, R);
  };
  runtime.buildIce = function (c, R) {
    const ground = new runtime.T.Mesh(
      new runtime.T.PlaneGeometry(10000, 10000).rotateX(-Math.PI / 2),
      new runtime.T.MeshStandardMaterial({
        color: runtime.col(0x456279),
        roughness: 0.96,
        metalness: 0,
      }),
    );
    ground.position.y = -100;
    runtime.worldGroup.add(ground);

    // Fractured ice fields: broad low ridges near/mid distance, intentionally clustered rather than uniformly scattered.
    const count = runtime.SMALL ? 150 : 245,
      inst = new runtime.T.InstancedMesh(
        new runtime.T.ConeGeometry(1, 1, 7, 1),
        new runtime.T.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.94,
          flatShading: true,
          emissive: runtime.col(c.accent),
          emissiveIntensity: 0.02,
        }),
        count,
      );
    const m4 = new runtime.T.Matrix4(),
      q = new runtime.T.Quaternion(),
      sc = new runtime.T.Vector3(),
      ps = new runtime.T.Vector3(),
      rr = runtime.rng(21),
      tmpC = new runtime.T.Color(),
      up = new runtime.T.Vector3(0, 1, 0);
    let n = 0;
    for (let tries = 0; tries < 1900 && n < count; tries++) {
      const cluster = tries % 5 < 3 ? 0.62 : 1,
        spread = rr() < 0.58 ? 980 : 2050,
        ang = rr() * runtime.TAU,
        rad = (0.25 + rr() * 0.75) * spread;
      const x = Math.cos(ang) * rad * cluster + (rr() - 0.5) * 180,
        z = Math.sin(ang) * rad * cluster + (rr() - 0.5) * 180;
      const r = 55 + rr() * 190,
        h = 110 + rr() * 430;
      if (runtime.clearance(x, z) < r + 78) continue;
      q.setFromAxisAngle(up, rr() * runtime.TAU);
      ps.set(x, -100 + h / 2, z);
      sc.set(r, h, r * (0.72 + rr() * 0.55));
      m4.compose(ps, q, sc);
      inst.setMatrixAt(n, m4);
      const l = 0.46 + rr() * 0.32;
      tmpC.setRGB(l * 0.72, l * 0.88, l);
      inst.setColorAt(n, tmpC);
      n++;
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    runtime.worldGroup.add(inst);

    // Layered ice mist, independently drifting.
    const mistTex = runtime.canvasTex(
      256,
      256,
      (g, w, h) => {
        for (let i = 0; i < 100; i++) {
          const x = Math.random() * w,
            y = Math.random() * h,
            r = 12 + Math.random() * 48,
            gr = g.createRadialGradient(x, y, 0, x, y, r);
          gr.addColorStop(0, 'rgba(205,248,255,.14)');
          gr.addColorStop(0.45, 'rgba(130,205,230,.07)');
          gr.addColorStop(1, 'rgba(80,130,165,0)');
          g.fillStyle = gr;
          g.fillRect(x - r, y - r, r * 2, r * 2);
        }
      },
      true,
    );
    for (const cfg of [
      [6, -58, 0.25, 0.0005],
      [10, -31, 0.22, 0.001],
      [14, -10, 0.12, 0.0015],
    ]) {
      const tx = mistTex.clone();
      tx.needsUpdate = true;
      tx.wrapS = tx.wrapT = runtime.T.RepeatWrapping;
      tx.repeat.set(cfg[0], cfg[0]);
      tx.userData = {
        drift: cfg[3],
      };
      runtime.cloudTexes.push(tx);
      const mm = new runtime.T.Mesh(
        new runtime.T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
        new runtime.T.MeshBasicMaterial({
          map: tx,
          color: runtime.col(0xb9eaff),
          transparent: true,
          opacity: cfg[2],
          depthWrite: false,
          fog: true,
        }),
      );
      mm.position.y = cfg[1];
      runtime.worldGroup.add(mm);
    }

    // Crystal fields near the racing corridor.
    const shardN = runtime.SMALL ? 70 : 130,
      shardMat = new runtime.T.MeshStandardMaterial({
        color: runtime.col(0xa9d9ef),
        roughness: 0.28,
        metalness: 0.06,
        emissive: runtime.col(c.accent),
        emissiveIntensity: 0.14,
        transparent: true,
        opacity: 0.9,
      });
    const shards = new runtime.T.InstancedMesh(
      new runtime.T.ConeGeometry(1, 1, 5, 1),
      shardMat,
      shardN,
    );
    const sm4 = new runtime.T.Matrix4(),
      sq = new runtime.T.Quaternion(),
      ss2 = new runtime.T.Vector3(),
      sp2 = new runtime.T.Vector3();
    let sn = 0;
    for (let tries = 0; tries < 900 && sn < shardN; tries++) {
      const a = R() * runtime.TAU,
        rr2 = 300 + R() * 1500,
        x = Math.cos(a) * rr2,
        z = Math.sin(a) * rr2;
      if (runtime.clearance(x, z) < 95) continue;
      const h = 16 + R() * 105,
        w = 2.5 + R() * 13;
      sp2.set(x, -100 + h / 2, z);
      sq.setFromAxisAngle(runtime.WORLD_UP, R() * runtime.TAU);
      ss2.set(w, h, w * (0.6 + R() * 0.6));
      sm4.compose(sp2, sq, ss2);
      shards.setMatrixAt(sn++, sm4);
    }
    shards.count = sn;
    shards.instanceMatrix.needsUpdate = true;
    shards.frustumCulled = false;
    runtime.worldGroup.add(shards);

    // Distant energy installations.
    for (let i = 0; i < (runtime.SMALL ? 2 : 3); i++) {
      const mat = new runtime.T.MeshBasicMaterial({
        color: runtime.col(i % 2 ? c.accent : c.accent2),
        transparent: true,
        opacity: 0.13,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new runtime.T.Mesh(new runtime.T.TorusGeometry(100 + i * 28, 1.9, 6, 52), mat),
        a = 0.8 + i * 2.1;
      ring.position.set(
        Math.cos(a) * (980 + i * 280),
        280 + i * 105,
        Math.sin(a) * (980 + i * 280),
      );
      ring.rotation.set(1.05, a, 0.2);
      runtime.worldGroup.add(ring);
      runtime.worldFX.rotors.push({
        obj: ring,
        axis: 'z',
        speed: 0.02 + i * 0.009,
      });
      runtime.worldFX.pulseMats.push({
        mat,
        base: 0.075,
        amp: 0.065,
        speed: 0.68,
        phase: i * 0.8,
      });
    }

    // Aurora curtains: multi-band shader with vertical falloff and layered wave distortion.
    const vs = [
      'varying vec2 vUv; uniform float uTime; uniform float uPhase;',
      'void main(){ vUv=uv; vec3 p=position;',
      'float w1=sin(p.x*.0046+uTime*.16+uPhase); float w2=sin(p.x*.009-uTime*.11+uPhase*1.7);',
      'p.z+=(w1*.72+w2*.28)*105.0*(.25+uv.y*.75); p.y+=sin(p.x*.0032+uTime*.09+uPhase)*32.0;',
      'gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
    ].join('\n');
    const fs = [
      'varying vec2 vUv; uniform float uTime; uniform float uPhase; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;',
      'void main(){ float edge=smoothstep(.02,.18,vUv.y)*(1.0-smoothstep(.68,.98,vUv.y));',
      'float folds=.45+.32*sin(vUv.x*30.0+uTime*.22+uPhase)+.23*sin(vUv.x*73.0-uTime*.13);',
      'float wisps=.62+.38*sin((vUv.x+vUv.y*.18)*13.0+uTime*.10+uPhase*.7);',
      'vec3 cc=mix(uA,uB,smoothstep(.1,.62,vUv.y)); cc=mix(cc,uC,smoothstep(.58,.92,vUv.y));',
      'float a=edge*clamp(folds*wisps,0.0,1.0)*(.52+.28*sin(vUv.x*7.0+uPhase));',
      'gl_FragColor=vec4(cc*(.82+a*.6),a*.72);',
      '#include <encodings_fragment>',
      '}',
    ].join('\n');
    for (let i = 0; i < (runtime.SMALL ? 3 : 5); i++) {
      const mat = new runtime.T.ShaderMaterial({
        vertexShader: vs,
        fragmentShader: fs,
        transparent: true,
        blending: runtime.T.AdditiveBlending,
        depthWrite: false,
        side: runtime.T.DoubleSide,
        fog: false,
        uniforms: {
          uTime: {
            value: i * 2.2,
          },
          uPhase: {
            value: i * 1.37,
          },
          uA: {
            value: new runtime.T.Color(0.12, 0.9, 0.48),
          },
          uB: {
            value: new runtime.T.Color(0.22, 0.92, 1.0),
          },
          uC: {
            value: new runtime.T.Color(0.62, 0.34, 1.0),
          },
        },
      });
      runtime.auroraMats.push(mat);
      const m = new runtime.T.Mesh(new runtime.T.PlaneGeometry(2500 + i * 240, 760, 96, 16), mat);
      const a = i * 1.35 + 0.25;
      m.position.set(Math.cos(a) * (1500 + i * 85), 510 + i * 38, Math.sin(a) * (1500 + i * 85));
      m.lookAt(0, 260, 0);
      m.frustumCulled = false;
      runtime.worldGroup.add(m);
    }
    runtime.buildBorealArchitecture(c, R);
  };
  /* =====================================================================
     WORLD
     ===================================================================== */
  runtime.worldGroup = null;
  runtime.padTex = null;
  runtime.slickTex = null;
  runtime.cloudTexes = [];
  runtime.auroraMats = [];
  runtime.worldFX = {
    movers: [],
    rotors: [],
    pulseMats: [],
    holo: [],
    startLights: [],
    wind: [],
  };
}
