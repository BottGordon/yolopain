(() => {
  // Racer picker fleet: every pilot gets a distinct chassis and a livery tied to their suit palette.
  // The material/lighting treatment intentionally matches the main-menu WebGL ship.
  const mount = document.getElementById('racerShipCanvas');
  const fallback = document.getElementById('racerShip');
  if (!mount || !window.THREE) {
    fallback && fallback.classList.add('show');
    return;
  }

  const T = window.THREE;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 100);
  const cameraDir = new T.Vector3(2.9, 1.62, 6.05).normalize();
  const cameraTarget = new T.Vector3(0, 0.05, 0.18);
  let shipRadius = 3.25;
  camera.position.copy(cameraDir).multiplyScalar(7.15).add(cameraTarget);
  camera.lookAt(cameraTarget);

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = T.SRGBColorSpace;
  else renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  mount.appendChild(renderer.domElement);

  scene.add(new T.AmbientLight(0xffffff, 0.46));
  const hemi = new T.HemisphereLight(0xffffff, 0x10151d, 0.4);
  scene.add(hemi);
  const key = new T.DirectionalLight(0xffffff, 1.28);
  key.position.set(4.6, 6.4, 4.4);
  scene.add(key);
  const rim = new T.DirectionalLight(0xb9ebff, 0.72);
  rim.position.set(-6, 2.4, -5);
  scene.add(rim);
  const warm = new T.DirectionalLight(0xffc08a, 0.18);
  warm.position.set(3, -2, -2);
  scene.add(warm);
  const fillA = new T.PointLight(0xffffff, 0.34, 14, 2.0);
  fillA.position.set(-2.8, 0.95, 1.6);
  scene.add(fillA);
  const fillB = new T.PointLight(0xffffff, 0.24, 11, 2.0);
  fillB.position.set(2.7, 0.45, -0.8);
  scene.add(fillB);
  const accentLight = new T.PointLight(0xffffff, 0.42, 12, 2.0);
  accentLight.position.set(0, 1.45, 1.3);
  scene.add(accentLight);
  const fillC = new T.PointLight(0xffffff, 0.28, 11, 2.0);
  fillC.position.set(0, 1.2, -2.15);
  scene.add(fillC);
  const underGlow = new T.PointLight(0x6bdfff, 0.62, 10, 2.0);
  underGlow.position.set(0, -0.5, 0.6);
  scene.add(underGlow);
  const backGlow = new T.SpotLight(0xa8f1ff, 1.4, 18, 0.62, 0.55, 1.1);
  backGlow.position.set(0, 4, -6);
  backGlow.target.position.set(0, 0.2, 0.2);
  scene.add(backGlow);
  scene.add(backGlow.target);

  const shadow = new T.Mesh(
    new T.CircleGeometry(2.9, 64),
    new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.36 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.78;
  scene.add(shadow);

  const FLEET = window.HoverlineFleet.profiles;
  const build = (id) => window.HoverlineFleet.create(id);
  let ship = null,
    activeId = 'lia',
    rotY = 0.55,
    rotX = 0.15,
    dragging = false,
    lastX = 0,
    lastY = 0,
    autorotate = false,
    resumeTimer = null;
  function fitShipCamera() {
    const aspect = Math.max(0.68, camera.aspect || 1);
    camera.fov = aspect < 1.05 ? 47 : aspect < 1.35 ? 43 : 39;
    const vFov = T.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const limiting = Math.min(vFov, hFov);
    const dist = (shipRadius / Math.sin(limiting / 2)) * 1.14;
    camera.position.copy(cameraDir).multiplyScalar(dist).add(cameraTarget);
    camera.near = 0.05;
    camera.far = Math.max(80, dist + shipRadius * 5);
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();
  }

  function setPilot(id) {
    activeId = id in FLEET ? id : 'lia';
    const old = ship;
    ship = build(activeId);
    ship.rotation.set(0, 0, 0);
    ship.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(ship);
    const sphere = bounds.getBoundingSphere(new T.Sphere());
    shipRadius = Math.max(3.18, sphere.radius * 0.98);
    cameraTarget.copy(sphere.center);
    cameraTarget.y += 0.12;
    cameraTarget.z += 0.12;
    ship.rotation.x = 0.04;
    ship.rotation.y = rotY;
    scene.add(ship);
    fitShipCamera();
    if (old) {
      scene.remove(old);
      old.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    const p = FLEET[activeId];
    const c = '#' + p.glow.toString(16).padStart(6, '0');
    mount.style.setProperty('--ship-glow', c);
    accentLight.color.setHex(0xffffff);
    accentLight.intensity = 0.42;
    fillA.color.setHex(0xffffff);
    fillA.intensity = 0.34;
    fillB.color.setHex(0xffffff);
    fillB.intensity = 0.24;
    fillC.color.setHex(0xffffff);
    fillC.intensity = 0.28;
    underGlow.color.setHex(p.glow);
    underGlow.intensity = 0.62;
    backGlow.color.setHex(p.glow);
    backGlow.intensity = 0.72;
  }

  window.FN1RacerShip = {
    setPilot,
    createPilotShip: (id) => build(id in FLEET ? id : 'lia'),
    getProfile: (id) => ({ ...FLEET[id in FLEET ? id : 'lia'] }),
  };
  setPilot(activeId);

  function resize() {
    const w = mount.clientWidth || 1,
      h = mount.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    fitShipCamera();
  }
  new ResizeObserver(resize).observe(mount);
  resize();

  mount.style.cursor = 'grab';
  mount.addEventListener('pointerdown', (e) => {
    dragging = true;
    autorotate = false;
    clearTimeout(resumeTimer);
    lastX = e.clientX;
    lastY = e.clientY;
    mount.style.cursor = 'grabbing';
  });
  addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    mount.style.cursor = 'grab';
    resumeTimer = setTimeout(() => (autorotate = false), 1600);
  });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    rotY += (e.clientX - lastX) * 0.008;
    rotX = Math.max(-0.35, Math.min(0.5, rotX + (e.clientY - lastY) * 0.006));
    lastX = e.clientX;
    lastY = e.clientY;
  });

  function animate() {
    requestAnimationFrame(animate);
    if (document.getElementById('app')?.dataset.screen !== 'racers') return;
    const t = Date.now();
    if (autorotate) rotY += 0.00155;
    if (ship) {
      ship.rotation.y = rotY;
      ship.rotation.x = 0.04 + rotX * 0.19;
      ship.rotation.z = 0;
      ship.position.y = Math.sin(t * 0.00115) * 0.032;
      ship.position.x = Math.sin(t * 0.00063) * 0.005;
    }
    shadow.scale.set(
      1.04 + Math.sin(t * 0.00115) * 0.05,
      1.02,
      1.04 + Math.sin(t * 0.00115) * 0.05,
    );
    shadow.material.opacity = 0.3 - Math.sin(t * 0.00115) * 0.03;
    accentLight.position.x = Math.sin(t * 0.00085) * 0.28;
    accentLight.position.y = 1.42 + Math.sin(t * 0.0012) * 0.08;
    underGlow.position.z = 0.6 + Math.sin(t * 0.0015) * 0.18;
    backGlow.position.x = Math.sin(t * 0.0005) * 0.8;
    fillA.intensity = 0.32 + Math.sin(t * 0.0011) * 0.035;
    fillB.intensity = 0.22 + Math.cos(t * 0.0013) * 0.03;
    fillC.position.x = Math.sin(t * 0.0009) * 0.36;
    fillC.intensity = 0.26 + Math.cos(t * 0.00115) * 0.035;
    underGlow.intensity = 0.58 + Math.sin(t * 0.0016) * 0.06;
    renderer.render(scene, camera);
  }
  animate();
})();
