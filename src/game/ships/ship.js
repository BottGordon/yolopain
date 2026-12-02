/* Instantiate each pilot chassis with racing lights and thrusters.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeShipRendering(runtime) {
  runtime.makeShip = function (pilot) {
    const g = new runtime.T.Group(),
      m = new runtime.T.Group();
    g.add(m);
    const model = window.HoverlineFleet.create(
      pilot.id,
      pilot.id === runtime.PILOTS[runtime.S.pilot].id
        ? window.HoverlineProfile.loadout(pilot.id)
        : {
            paint: 'pilot',
            trail: 'pilot',
            effect: 'pulse',
            number: window.HoverlineFeatures.ids.indexOf(pilot.id) + 1,
          },
    );
    m.add(model);
    const profile = model.userData.profile,
      materials = model.userData.materials;
    const body = materials.body,
      dark = materials.dark,
      panel = materials.panel,
      accentMat = materials.accentMat,
      glass = materials.glass;
    const primary = body.color.clone(),
      trail = window.HoverlineFeatures.trails.find((t) => t.id === model.userData.loadout.trail),
      gc = new runtime.T.Color(trail?.color || profile.glow);
    body.emissive.copy(primary);
    body.emissiveIntensity = 0.08;
    const plumeMat = new runtime.T.MeshBasicMaterial({
      color: gc,
      transparent: true,
      opacity: 0.46,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
      side: runtime.T.DoubleSide,
    });
    const plumeCoreMat = new runtime.T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
      side: runtime.T.DoubleSide,
    });
    const hoverMat = new runtime.T.MeshBasicMaterial({
      color: gc,
      transparent: true,
      opacity: 0.34,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
    });
    const plumes = [],
      plumeCores = [],
      hoverRings = [];
    const anchors = (
      model.userData.enginePositions || [
        [-0.7, 0, 2.8],
        [0.7, 0, 2.8],
      ]
    ).map((p) => p.map((v) => v * model.scale.x));
    anchors.forEach(([x, y, z]) => {
      const p = new runtime.T.Mesh(
        new runtime.T.ConeGeometry(0.26, 3.3, 10, 1, true).rotateX(Math.PI / 2),
        plumeMat,
      );
      p.position.set(x, y, z + 1.6);
      p.userData.engineZ = z;
      m.add(p);
      plumes.push(p);
      const pc = new runtime.T.Mesh(
        new runtime.T.ConeGeometry(0.12, 2.6, 8, 1, true).rotateX(Math.PI / 2),
        plumeCoreMat,
      );
      pc.position.set(x, y, z + 1.25);
      pc.userData.engineZ = z;
      m.add(pc);
      plumeCores.push(pc);
      const ring = new runtime.T.Mesh(
        new runtime.T.TorusGeometry(0.26, 0.035, 6, 18).rotateX(Math.PI / 2),
        hoverMat,
      );
      ring.position.set(x, -0.35, z - 0.7);
      m.add(ring);
      hoverRings.push(ring);
    });
    const boostRingMat = new runtime.T.MeshBasicMaterial({
      color: gc,
      transparent: true,
      opacity: 0,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
    });
    const boostRing = new runtime.T.Mesh(
      new runtime.T.TorusGeometry(1.4, 0.05, 6, 26),
      boostRingMat,
    );
    boostRing.position.set(0, 0, Math.max(...anchors.map((a) => a[2])) + 0.7);
    m.add(boostRing);
    const glowTex = runtime.canvasTex(64, 64, (q, w, h) => {
      const gr = q.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,.75)');
      gr.addColorStop(0.38, 'rgba(255,255,255,.22)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = gr;
      q.fillRect(0, 0, w, h);
    });
    const underMat = new runtime.T.MeshBasicMaterial({
      map: glowTex,
      color: primary,
      transparent: true,
      opacity: 0.21,
      blending: runtime.T.AdditiveBlending,
      depthWrite: false,
    });
    const underGlow = new runtime.T.Mesh(
      new runtime.T.PlaneGeometry(5, 7.4).rotateX(-Math.PI / 2),
      underMat,
    );
    underGlow.position.y = -0.47;
    g.add(underGlow);
    const blob = new runtime.T.Mesh(
      new runtime.T.PlaneGeometry(5.2, 8.2).rotateX(-Math.PI / 2),
      new runtime.T.MeshBasicMaterial({
        map: runtime.blobTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    g.add(blob);
    g.userData.pilotId = pilot.id;
    return {
      g,
      m,
      model,
      plumes,
      plumeCores,
      plumeMat,
      plumeCoreMat,
      hoverMat,
      hoverRings,
      underGlow,
      underMat,
      blob,
      body,
      dark,
      panel,
      accentMat,
      glass,
      gc,
      boostRing,
      boostRingMat,
    };
  };
  runtime.nameSprite = function (name, color) {
    const t = runtime.canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = 'rgba(6,10,20,.7)';
      g.beginPath();
      g.roundRect ? g.roundRect(4, 8, w - 8, h - 16, 18) : g.rect(4, 8, w - 8, h - 16);
      g.fill();
      g.fillStyle = '#' + new runtime.T.Color(color).getHexString();
      g.fillRect(14, 20, 6, 24);
      g.fillStyle = '#eaf2ff';
      g.font = '600 26px "Chakra Petch",system-ui,sans-serif';
      g.textBaseline = 'middle';
      g.fillText(name, 32, 33);
    });
    const s = new runtime.T.Sprite(
      new runtime.T.SpriteMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    s.scale.set(6, 1.5, 1);
    s.position.y = 2.7;
    return s;
  };
  /* =====================================================================
     SHIPS
     ===================================================================== */
  runtime.blobTex = runtime.canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,.7)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}
