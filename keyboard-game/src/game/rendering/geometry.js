/* Reusable canvas textures and geometry cleanup.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeGeometry(runtime) {
  /* =====================================================================
     TEXTURE + GEOMETRY HELPERS
     ===================================================================== */
  runtime.canvasTex = function (w, h, draw, repeat, srgb) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new runtime.T.CanvasTexture(c);
    if (srgb !== false) t.encoding = runtime.T.sRGBEncoding;
    if (repeat) t.wrapS = t.wrapT = runtime.T.RepeatWrapping;
    t.anisotropy = runtime.maxAniso;
    return t;
  };
  runtime.disposeObj = function (o) {
    o.traverse((n) => {
      if (n.geometry) n.geometry.dispose();
      if (n.material) {
        (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => {
          if (m.map) m.map.dispose();
          if (m.emissiveMap) m.emissiveMap.dispose();
          m.dispose();
        });
      }
    });
  };
}
