/* Browser capabilities, helpers and local settings.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeRuntime(runtime) {
  runtime.fatal = function () {
    runtime.failed = true;
    document.getElementById('loading').style.display = 'none';
    document.getElementById('fatal').style.display = 'grid';
  };
  runtime.rng = function (seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  if (!window.THREE) {
    runtime.fatal();
    return;
  }
  runtime.T = THREE;
  runtime.$ = (id) => document.getElementById(id);
  runtime.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  runtime.lerp = (a, b, t) => a + (b - a) * t;
  runtime.TAU = Math.PI * 2;
  runtime.rand = (a, b) => a + Math.random() * (b - a);
  runtime.col = (hex) => new runtime.T.Color(hex).convertSRGBToLinear();
  runtime.store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('hoverline:' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('hoverline:' + k, JSON.stringify(v));
      } catch (e) {}
    },
  };
  runtime.coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  runtime.reduceMotion =
    window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  runtime.SMALL = runtime.coarse || Math.min(innerWidth, innerHeight) < 560;
  runtime.damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  runtime.WORLD_UP = new runtime.T.Vector3(0, 1, 0);
}
