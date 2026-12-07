import { shipProfiles as FLEET } from './data/ships.js';
(() => {
  const T = window.THREE;
  if (!T) return;
  const mat = (color, rough = 0.34, metal = 0.28) => {
    const base = new T.Color(color);
    const hsl = {
      h: 0,
      s: 0,
      l: 0,
    };
    base.getHSL(hsl);
    // Solid livery paint: keep the exact racer color visible on the body.
    if (hsl.s > 0.1) base.offsetHSL(0, 0.07, 0);
    base.convertSRGBToLinear();
    return new T.MeshPhysicalMaterial({
      color: base,
      emissive: new T.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.32,
      clearcoatRoughness: 0.24,
      reflectivity: 0.42,
      side: T.DoubleSide,
    });
  };
  const glass = (color) =>
    new T.MeshPhysicalMaterial({
      color: new T.Color(color).convertSRGBToLinear(),
      roughness: 0.12,
      metalness: 0.07,
      transmission: 0.18,
      transparent: true,
      opacity: 0.96,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.2,
      emissive: color,
      emissiveIntensity: 0.16,
      side: T.DoubleSide,
    });
  const glowMat = (color) =>
    new T.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.25,
      toneMapped: false,
      side: T.DoubleSide,
    });
  function shapeMesh(points, material, depth = 0.28, y = 0.12) {
    const s = new T.Shape();
    points.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
    s.closePath();
    const g = new T.ExtrudeGeometry(s, {
      depth: Math.max(depth, 0.18),
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.028,
      bevelSegments: 2,
      curveSegments: 3,
    });
    g.rotateX(Math.PI / 2);
    const m = new T.Mesh(g, material);
    m.position.y = y;
    return m;
  }
  function box(w, h, d, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  }
  function pod(radius, length, material, x, z, scaleY = 1) {
    const m = new T.Mesh(new T.CylinderGeometry(radius * 0.82, radius, length, 18), material);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, 0, z);
    m.scale.y = scaleY;
    return m;
  }
  function engine(group, x, z, dark, glow, scale = 1) {
    (group.userData.enginePositions ||= []).push([x, 0, z + 0.36 * scale]);
    const nac = pod(0.21 * scale, 0.64 * scale, dark, x, z);
    group.add(nac);
    const ring = new T.Mesh(new T.TorusGeometry(0.16 * scale, 0.035 * scale, 10, 24), glow);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0, z + 0.33 * scale);
    group.add(ring);
    const core = new T.Mesh(new T.SphereGeometry(0.115 * scale, 16, 12), glow);
    core.scale.z = 0.4;
    core.position.set(x, 0, z + 0.36 * scale);
    group.add(core);
  }
  function canopy(group, color, z = -1.25, sx = 0.58, sy = 0.4, sz = 1.0) {
    const c = new T.Mesh(new T.SphereGeometry(0.55, 24, 16), glass(color));
    c.scale.set(sx, sy, sz);
    c.position.set(0, 0.43, z);
    group.add(c);
    return c;
  }
  function winglet(group, side, x, z, h, material, lean = 0.14) {
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.lineTo(side * 0.52, 0.08);
    s.lineTo(side * 0.3, h);
    s.lineTo(side * -0.04, h * 0.92);
    s.closePath();
    const g = new T.ExtrudeGeometry(s, {
      depth: 0.07,
      bevelEnabled: false,
    });
    const m = new T.Mesh(g, material);
    m.position.set(x, 0.05, z);
    m.rotation.x = -Math.PI / 2 + lean;
    group.add(m);
  }
  function stripe(group, material, z = -1.9, w = 0.14, len = 1.45) {
    group.add(box(w, 0.07, len, material, 0, 0.3, z));
  }
  function panel(group, w, d, material, x = 0, y = 0.22, z = 0, ry = 0) {
    group.add(box(w, 0.032, d, material, x, y, z, 0, ry, 0));
  }
  function lightOrb(group, x, y, z, glow, s = 0.05) {
    const l = new T.Mesh(new T.SphereGeometry(s, 10, 8), glow);
    l.position.set(x, y, z);
    group.add(l);
  }
  function finPlate(group, side, x, z, h, material) {
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.lineTo(side * 0.22, 0.08);
    s.lineTo(side * 0.16, h);
    s.lineTo(0, h * 0.92);
    s.closePath();
    const geo = new T.ExtrudeGeometry(s, {
      depth: 0.045,
      bevelEnabled: false,
    });
    const mesh = new T.Mesh(geo, material);
    mesh.position.set(x, 0.22, z);
    mesh.rotation.x = -Math.PI / 2 + 0.2;
    group.add(mesh);
  }
  function vent(group, side, x, y, z, body, accent) {
    group.add(box(0.22, 0.09, 0.38, body, x, y, z, 0.12, side * 0.22, 0));
    group.add(box(0.16, 0.018, 0.26, accent, x, y + 0.055, z + 0.03, 0.12, side * 0.22, 0));
  }
  function sideIntake(group, side, x, z, body, accent) {
    group.add(box(0.28, 0.16, 0.46, body, x, 0.08, z, 0.08, side * 0.26, 0));
    group.add(box(0.18, 0.03, 0.22, accent, x, 0.15, z - 0.03, 0.08, side * 0.26, 0));
  }
  function dorsal(group, matA, matB, z = 0) {
    group.add(box(0.22, 0.18, 0.66, matA, 0, 0.42, z, 0.1, 0, 0));
    group.add(box(0.11, 0.03, 0.54, matB, 0, 0.53, z + 0.02, 0.1, 0, 0));
  }
  function finPair(group, matA, matB, z = 0) {
    [-1, 1].forEach((s) => {
      group.add(box(0.12, 0.28, 0.42, matA, s * 0.22, 0.38, z, 0.24, 0, s * 0.12));
      group.add(box(0.07, 0.03, 0.24, matB, s * 0.22, 0.5, z + 0.02, 0.24, 0, s * 0.12));
    });
  }
  function cheekPanel(group, side, matA, matB, x, z) {
    group.add(box(0.28, 0.06, 0.52, matA, side * x, 0.24, z, 0.08, side * 0.18, side * 0.06));
    group.add(
      box(0.18, 0.02, 0.3, matB, side * (x + 0.03), 0.29, z - 0.02, 0.08, side * 0.18, side * 0.06),
    );
  }
  function ellipsoid(material, sx, sy, sz, x = 0, y = 0, z = 0, segments = 28) {
    const m = new T.Mesh(
      new T.SphereGeometry(1, segments, Math.max(12, Math.floor(segments * 0.55))),
      material,
    );
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    return m;
  }
  function coneNose(material, radius, length, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(new T.ConeGeometry(radius, length, 24, 1, false), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    return m;
  }
  function cleanShipDetails(g, p, hull, secondary, trim, dark, glow) {
    // One coherent fuselage instead of many unrelated panels.
    g.add(ellipsoid(hull, 0.53, 0.2, 1.78, 0, 0.22, -0.42, 30));
    g.add(coneNose(hull, 0.34, 0.9, 0, 0.22, -2.35));
    g.add(ellipsoid(secondary, 0.34, 0.12, 0.88, 0, 0.15, 1.15, 26));

    // Continuous center livery stripe that follows the body.
    g.add(box(0.12, 0.035, 2.45, trim, 0, 0.405, -0.55, 0.035, 0, 0));

    // Integrated shoulder fairings and intakes.
    [-1, 1].forEach((s) => {
      g.add(ellipsoid(hull, 0.34, 0.1, 0.72, s * 0.66, 0.18, -0.22, 22));
      g.add(ellipsoid(secondary, 0.25, 0.075, 0.5, s * 0.98, 0.1, 0.34, 20));
      g.add(box(0.26, 0.07, 0.36, dark, s * 0.98, 0.13, -0.03, 0.06, s * 0.18, 0));
      g.add(box(0.08, 0.025, 0.7, trim, s * 0.69, 0.31, -0.34, 0.05, s * 0.08, 0));
      g.add(box(0.16, 0.035, 0.42, trim, s * 1.1, 0.16, 0.5, 0.04, s * 0.18, 0));
      lightOrb(g, s * 0.78, 0.02, 1.56, glow, 0.035);
    });

    // Rear deck and engine bridge give the craft a deliberate mechanical structure.
    g.add(box(0.7, 0.09, 0.54, secondary, 0, 0.2, 1.56, -0.03, 0, 0));
    g.add(box(0.42, 0.055, 0.34, trim, 0, 0.29, 1.48, -0.03, 0, 0));
    g.add(box(0.2, 0.1, 0.72, dark, 0, -0.07, 0.78, -0.04, 0, 0));
  }
  function styleDetails(g, p, hull, secondary, trim, dark, glow) {
    if (p.style === 'swept') {
      [-1, 1].forEach((s) => {
        g.add(box(0.95, 0.055, 0.22, trim, s * 1.52, 0.02, 0.4, 0, s * 0.22, s * 0.04));
        g.add(ellipsoid(secondary, 0.18, 0.07, 0.52, s * 1.56, 0.04, 0.52, 18));
      });
    } else if (p.style === 'spear') {
      g.add(box(0.1, 0.05, 1.15, trim, 0, 0.29, -2.25, 0.1, 0, 0));
      [-1, 1].forEach((s) =>
        g.add(box(1.12, 0.045, 0.16, secondary, s * 1.1, -0.01, 0.05, 0, s * 0.25, 0)),
      );
    } else if (p.style === 'twinpod') {
      [-1, 1].forEach((s) => {
        g.add(ellipsoid(hull, 0.44, 0.2, 0.92, s * 2.0, 0.05, 0.55, 26));
        g.add(box(0.46, 0.06, 0.62, trim, s * 2.0, 0.25, -0.03, 0.02, 0, 0));
        g.add(box(1.05, 0.075, 0.2, secondary, s * 1.38, -0.02, 0.24, 0, s * 0.12, 0));
      });
    } else if (p.style === 'aegis') {
      [-1, 1].forEach((s) => {
        g.add(ellipsoid(hull, 0.5, 0.08, 0.66, s * 1.48, 0.02, 0.34, 22));
        g.add(box(0.18, 0.045, 0.72, trim, s * 1.72, 0.12, 0.22, 0.02, s * 0.1, 0));
      });
    } else if (p.style === 'split') {
      [-1, 1].forEach((s) => {
        g.add(box(0.92, 0.05, 0.17, hull, s * 1.25, -0.02, -0.14, 0, s * 0.32, 0));
        g.add(box(0.8, 0.045, 0.14, trim, s * 1.6, -0.01, 0.72, 0, s * -0.25, 0));
      });
    } else if (p.style === 'vector') {
      [-1, 1].forEach((s) => {
        g.add(box(0.82, 0.05, 0.2, trim, s * 1.44, 0.0, 0.4, 0, s * 0.18, 0));
        g.add(ellipsoid(secondary, 0.18, 0.065, 0.42, s * 1.4, 0.05, 0.54, 18));
      });
    } else if (p.style === 'stealth') {
      [-1, 1].forEach((s) => {
        g.add(box(1.18, 0.04, 0.15, hull, s * 1.5, -0.02, 0.24, 0, s * 0.3, 0));
        g.add(box(0.62, 0.035, 0.11, trim, s * 1.92, 0.0, 0.82, 0, s * -0.18, 0));
      });
    } else {
      // raptor
      [-1, 1].forEach((s) => {
        g.add(box(0.82, 0.055, 0.18, trim, s * 1.1, 0.0, -0.3, 0, s * 0.36, 0));
        g.add(ellipsoid(secondary, 0.22, 0.075, 0.44, s * 1.16, 0.05, 0.3, 18));
      });
    }
  }
  function build(id) {
    const p = FLEET[id] || FLEET.lia;
    const hull = mat(p.primary, 0.3, 0.28),
      secondary = mat(p.secondary, 0.37, 0.25),
      trim = mat(p.trim, 0.27, 0.24),
      dark = mat(0x171d26, 0.44, 0.18),
      glow = glowMat(p.glow);
    const g = new T.Group();
    g.userData.profile = p;
    if (p.style === 'swept') {
      g.add(
        shapeMesh(
          [
            [0, -3.25],
            [0.42, -2.5],
            [0.58, -1.25],
            [2.55, 0.3],
            [2.05, 1.18],
            [0.66, 1.48],
            [0, 2.8],
            [-0.66, 1.48],
            [-2.05, 1.18],
            [-2.55, 0.3],
            [-0.58, -1.25],
            [-0.42, -2.5],
          ],
          secondary,
          0.32,
          0.15,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.95],
            [0.36, -2.2],
            [0.42, -0.8],
            [0.34, 1.15],
            [0, 1.52],
            [-0.34, 1.15],
            [-0.42, -0.8],
            [-0.36, -2.2],
          ],
          hull,
          0.1,
          0.29,
        ),
      );
      stripe(g, trim, -2.05, 0.12, 1.55);
      canopy(g, p.canopy, -1.32, 0.62, 0.42, 1.02);
      [-1, 1].forEach((s) => {
        g.add(box(1.35, 0.06, 0.25, trim, s * 1.62, -0.02, 0.38, 0, s * 0.22, s * 0.05));
        winglet(g, s, s * 0.48, 1.95, 0.92, secondary, 0.17);
      });
      engine(g, -0.72, 2.72, dark, glow, 0.95);
      engine(g, 0.72, 2.72, dark, glow, 0.95);
    } else if (p.style === 'spear') {
      g.add(
        shapeMesh(
          [
            [0, -3.75],
            [0.28, -3.05],
            [0.42, -1.5],
            [1.5, -0.15],
            [1.15, 0.7],
            [0.45, 1.3],
            [0.25, 2.55],
            [0, 3.0],
            [-0.25, 2.55],
            [-0.45, 1.3],
            [-1.15, 0.7],
            [-1.5, -0.15],
            [-0.42, -1.5],
            [-0.28, -3.05],
          ],
          secondary,
          0.27,
          0.12,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -3.48],
            [0.22, -2.65],
            [0.3, -0.85],
            [0.22, 0.9],
            [0, 1.65],
            [-0.22, 0.9],
            [-0.3, -0.85],
            [-0.22, -2.65],
          ],
          hull,
          0.09,
          0.26,
        ),
      );
      stripe(g, trim, -2.45, 0.09, 1.9);
      canopy(g, p.canopy, -1.45, 0.52, 0.37, 0.98);
      [-1, 1].forEach((s) => {
        g.add(box(1.45, 0.05, 0.18, trim, s * 1.25, -0.04, 0.05, 0, s * 0.26, s * 0.04));
        winglet(g, s, s * 0.35, 2.12, 1.08, secondary, 0.18);
      });
      engine(g, -0.48, 2.72, dark, glow, 0.82);
      engine(g, 0.48, 2.72, dark, glow, 0.82);
    } else if (p.style === 'twinpod') {
      g.add(
        shapeMesh(
          [
            [0, -2.7],
            [0.5, -2.15],
            [0.7, -0.65],
            [1.55, 0.25],
            [1.2, 1.05],
            [0.52, 1.42],
            [0.35, 2.35],
            [0, 2.72],
            [-0.35, 2.35],
            [-0.52, 1.42],
            [-1.2, 1.05],
            [-1.55, 0.25],
            [-0.7, -0.65],
            [-0.5, -2.15],
          ],
          secondary,
          0.36,
          0.13,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.55],
            [0.38, -1.9],
            [0.46, -0.65],
            [0.32, 0.8],
            [0, 1.4],
            [-0.32, 0.8],
            [-0.46, -0.65],
            [-0.38, -1.9],
          ],
          hull,
          0.11,
          0.28,
        ),
      );
      stripe(g, trim, -1.8, 0.16, 1.35);
      canopy(g, p.canopy, -1.15, 0.65, 0.43, 0.94);
      [-1, 1].forEach((s) => {
        const P = new T.Group();
        P.add(box(0.82, 0.4, 1.7, hull, s * 2.05, 0.02, 0.55, 0, 0, s * 0.04));
        P.add(box(0.66, 0.18, 0.92, trim, s * 2.05, 0.23, -0.06, 0, 0, s * 0.03));
        g.add(P);
        g.add(box(1.15, 0.07, 0.28, secondary, s * 1.38, -0.08, 0.22, 0, s * 0.15, 0));
        engine(g, s * 2.05, 1.35, dark, glow, 1.18);
      });
    } else if (p.style === 'aegis') {
      g.add(
        shapeMesh(
          [
            [0, -3.0],
            [0.58, -2.38],
            [0.82, -1.2],
            [2.78, 0.1],
            [2.45, 0.96],
            [1.1, 1.45],
            [0.62, 2.35],
            [0, 2.75],
            [-0.62, 2.35],
            [-1.1, 1.45],
            [-2.45, 0.96],
            [-2.78, 0.1],
            [-0.82, -1.2],
            [-0.58, -2.38],
          ],
          secondary,
          0.3,
          0.13,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.72],
            [0.42, -2.0],
            [0.5, -0.55],
            [0.38, 1.1],
            [0, 1.5],
            [-0.38, 1.1],
            [-0.5, -0.55],
            [-0.42, -2.0],
          ],
          hull,
          0.11,
          0.29,
        ),
      );
      stripe(g, trim, -2.0, 0.13, 1.45);
      canopy(g, p.canopy, -1.3, 0.64, 0.41, 1.0);
      [-1, 1].forEach((s) => {
        g.add(box(1.65, 0.07, 0.3, hull, s * 1.55, -0.03, 0.45, 0, s * 0.1, 0));
        winglet(g, s, s * 0.52, 1.95, 0.72, secondary, 0.13);
      });
      engine(g, -0.82, 2.45, dark, glow, 1.0);
      engine(g, 0.82, 2.45, dark, glow, 1.0);
    } else if (p.style === 'split') {
      g.add(
        shapeMesh(
          [
            [0, -3.1],
            [0.38, -2.45],
            [0.5, -1.12],
            [1.45, -0.12],
            [1.08, 0.72],
            [0.5, 1.1],
            [0.55, 2.52],
            [0, 2.9],
            [-0.55, 2.52],
            [-0.5, 1.1],
            [-1.08, 0.72],
            [-1.45, -0.12],
            [-0.5, -1.12],
            [-0.38, -2.45],
          ],
          secondary,
          0.29,
          0.12,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.9],
            [0.3, -2.12],
            [0.34, -0.7],
            [0.22, 0.82],
            [0, 1.35],
            [-0.22, 0.82],
            [-0.34, -0.7],
            [-0.3, -2.12],
          ],
          hull,
          0.09,
          0.27,
        ),
      );
      canopy(g, p.canopy, -1.25, 0.59, 0.4, 0.99);
      stripe(g, trim, -2.05, 0.11, 1.45);
      [-1, 1].forEach((s) => {
        g.add(box(1.35, 0.055, 0.22, hull, s * 1.28, -0.05, -0.18, 0, s * 0.34, s * 0.04));
        g.add(box(1.2, 0.05, 0.18, trim, s * 1.62, -0.04, 0.72, 0, s * -0.28, s * 0.03));
        winglet(g, s, s * 0.46, 2.12, 0.8, secondary, 0.17);
      });
      engine(g, -0.62, 2.62, dark, glow, 0.86);
      engine(g, 0.62, 2.62, dark, glow, 0.86);
    } else if (p.style === 'vector') {
      g.add(
        shapeMesh(
          [
            [0, -3.15],
            [0.48, -2.55],
            [0.62, -1.05],
            [2.3, 0.25],
            [1.9, 1.25],
            [0.65, 1.48],
            [0.48, 2.55],
            [0, 3.0],
            [-0.48, 2.55],
            [-0.65, 1.48],
            [-1.9, 1.25],
            [-2.3, 0.25],
            [-0.62, -1.05],
            [-0.48, -2.55],
          ],
          secondary,
          0.32,
          0.14,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.88],
            [0.36, -2.2],
            [0.44, -0.72],
            [0.32, 1.12],
            [0, 1.48],
            [-0.32, 1.12],
            [-0.44, -0.72],
            [-0.36, -2.2],
          ],
          hull,
          0.1,
          0.29,
        ),
      );
      canopy(g, p.canopy, -1.3, 0.62, 0.42, 1.02);
      stripe(g, trim, -2.0, 0.12, 1.52);
      [-1, 1].forEach((s) => {
        g.add(box(1.15, 0.06, 0.25, trim, s * 1.55, -0.04, 0.4, 0, s * 0.18, 0));
        winglet(g, s, s * 0.46, 2.08, 0.86, secondary, 0.16);
      });
      engine(g, -0.7, 2.72, dark, glow, 0.94);
      engine(g, 0.7, 2.72, dark, glow, 0.94);
    } else if (p.style === 'stealth') {
      g.add(
        shapeMesh(
          [
            [0, -3.35],
            [0.7, -2.72],
            [1.0, -1.45],
            [2.62, -0.25],
            [2.32, 0.66],
            [1.45, 1.38],
            [0.72, 1.72],
            [0.55, 2.48],
            [0, 2.72],
            [-0.55, 2.48],
            [-0.72, 1.72],
            [-1.45, 1.38],
            [-2.32, 0.66],
            [-2.62, -0.25],
            [-1.0, -1.45],
            [-0.7, -2.72],
          ],
          secondary,
          0.25,
          0.11,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -3.12],
            [0.46, -2.32],
            [0.58, -0.9],
            [0.44, 0.76],
            [0, 1.25],
            [-0.44, 0.76],
            [-0.58, -0.9],
            [-0.46, -2.32],
          ],
          hull,
          0.075,
          0.24,
        ),
      );
      canopy(g, p.canopy, -1.25, 0.68, 0.31, 0.93);
      [-1, 1].forEach((s) => {
        g.add(box(1.5, 0.045, 0.18, hull, s * 1.55, -0.05, 0.25, 0, s * 0.31, s * 0.02));
        g.add(box(0.85, 0.045, 0.16, trim, s * 1.95, -0.04, 0.82, 0, s * -0.2, 0));
        winglet(g, s, s * 0.42, 2.15, 0.76, secondary, 0.13);
      });
      engine(g, -0.58, 2.52, dark, glow, 0.78);
      engine(g, 0.58, 2.52, dark, glow, 0.78);
    } else {
      // raptor
      g.add(
        shapeMesh(
          [
            [0, -2.95],
            [0.5, -2.35],
            [0.72, -1.1],
            [2.0, -0.18],
            [1.72, 0.72],
            [0.8, 1.28],
            [0.56, 2.34],
            [0, 2.72],
            [-0.56, 2.34],
            [-0.8, 1.28],
            [-1.72, 0.72],
            [-2.0, -0.18],
            [-0.72, -1.1],
            [-0.5, -2.35],
          ],
          secondary,
          0.34,
          0.13,
        ),
      );
      g.add(
        shapeMesh(
          [
            [0, -2.72],
            [0.37, -2.05],
            [0.46, -0.62],
            [0.32, 0.82],
            [0, 1.38],
            [-0.32, 0.82],
            [-0.46, -0.62],
            [-0.37, -2.05],
          ],
          hull,
          0.105,
          0.29,
        ),
      );
      canopy(g, p.canopy, -1.2, 0.63, 0.41, 0.96);
      stripe(g, trim, -1.92, 0.15, 1.35);
      [-1, 1].forEach((s) => {
        g.add(box(1.05, 0.06, 0.21, trim, s * 1.22, -0.04, -0.35, 0, s * 0.38, s * 0.05));
        winglet(g, s, s * 0.55, 1.95, 1.16, secondary, 0.19);
      });
      engine(g, -0.74, 2.48, dark, glow, 1.06);
      engine(g, 0.74, 2.48, dark, glow, 1.06);
    }

    // universal under-body and running lights
    const keel = box(0.24, 0.07, 2.15, dark, 0, -0.15, 0.15);
    g.add(keel);
    [-1, 1].forEach((s) => {
      const lamp = new T.Mesh(new T.SphereGeometry(0.055, 10, 8), glow);
      lamp.position.set(s * 0.9, -0.1, 0.25);
      g.add(lamp);
    });
    cleanShipDetails(g, p, hull, secondary, trim, dark, glow);
    styleDetails(g, p, hull, secondary, trim, dark, glow);
    g.scale.setScalar(p.scale || 1);
    g.userData.pilotId = id;
    g.userData.materials = {
      body: hull,
      dark,
      panel: secondary,
      accentMat: glow,
    };
    g.traverse((o) => {
      if (o.material?.transmission > 0) g.userData.materials.glass = o.material;
    });
    return g;
  }
  window.HoverlineFleet = {
    create: (id, loadout) => {
      id = id in FLEET ? id : 'lia';
      return window.HoverlineFeatures.decorateShip(build(id), id, loadout);
    },
    profiles: FLEET,
    ids: Object.keys(FLEET),
  };
})();
export const fleet = window.HoverlineFleet;
