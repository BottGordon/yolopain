/* WebGL renderer, camera, resizing and bloom.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRenderer(runtime) {
  runtime.setupComposer = function () {
    runtime.composer = null;
    if (
      !runtime.S.opts.glow ||
      !runtime.T.EffectComposer ||
      !runtime.T.UnrealBloomPass ||
      !runtime.T.GammaCorrectionShader ||
      !runtime.T.RenderPass ||
      !runtime.T.ShaderPass
    ) {
      runtime.applyBackground();
      return;
    }
    try {
      const size = runtime.renderer.getSize(new runtime.T.Vector2());
      const pr = runtime.renderer.getPixelRatio();
      let c;
      try {
        if (runtime.renderer.capabilities.isWebGL2 && runtime.T.WebGLMultisampleRenderTarget) {
          const rt = new runtime.T.WebGLMultisampleRenderTarget(size.x * pr, size.y * pr, {
            minFilter: runtime.T.LinearFilter,
            magFilter: runtime.T.LinearFilter,
            format: runtime.T.RGBAFormat,
          });
          c = new runtime.T.EffectComposer(runtime.renderer, rt);
        } else c = new runtime.T.EffectComposer(runtime.renderer);
      } catch (e) {
        c = new runtime.T.EffectComposer(runtime.renderer);
      }
      c.addPass(new runtime.T.RenderPass(runtime.scene, runtime.camera));
      c.addPass(
        new runtime.T.UnrealBloomPass(new runtime.T.Vector2(size.x, size.y), 0.68, 0.42, 0.78),
      );
      c.addPass(new runtime.T.ShaderPass(runtime.T.GammaCorrectionShader));
      if (c.setPixelRatio) c.setPixelRatio(pr);
      c.setSize(size.x, size.y);
      runtime.composer = c;
    } catch (e) {
      runtime.composer = null;
    }
    runtime.applyBackground();
  };
  runtime.applyBackground = function () {
    const c = runtime.CIRCUITS[runtime.S.circuit];
    runtime.scene.background = runtime.composer ? runtime.col(c.sky) : new runtime.T.Color(c.sky);
  };
  runtime.resize = function () {
    const w = innerWidth,
      h = innerHeight;
    runtime.renderer.setSize(w, h, false);
    runtime.camera.aspect = w / h;
    runtime.camera.updateProjectionMatrix();
    if (runtime.composer) {
      if (runtime.composer.setPixelRatio)
        runtime.composer.setPixelRatio(runtime.renderer.getPixelRatio());
      runtime.composer.setSize(w, h);
    }
  };
  /* =====================================================================
     RENDERER
     ===================================================================== */
  runtime.renderer = void 0;
  try {
    runtime.renderer = new runtime.T.WebGLRenderer({
      canvas: runtime.$('gl'),
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    runtime.fatal();
    return;
  }
  runtime.renderer.outputEncoding = runtime.T.sRGBEncoding;
  runtime.renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, runtime.SMALL ? 1.5 : 1.75),
  );
  runtime.maxAniso = runtime.renderer.capabilities.getMaxAnisotropy();
  runtime.scene = new runtime.T.Scene();
  runtime.camera = new runtime.T.PerspectiveCamera(68, 1, 1, 6000);
  runtime.scene.add(runtime.camera);
  runtime.composer = null;
  addEventListener('resize', runtime.resize);
  runtime.resize();

  /* =====================================================================
     TEXTURE + GEOMETRY HELPERS
     ===================================================================== */
}
