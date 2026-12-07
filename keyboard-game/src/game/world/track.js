/* Spline samples, banking, road ribbons and route queries.
 * @param {import('../types.js').GameRuntime} runtime
 */
export function initializeTrack(runtime) {
  runtime.mkSample = function () {
    return {
      pos: new runtime.T.Vector3(),
      tan: new runtime.T.Vector3(),
      right: new runtime.T.Vector3(),
      up: new runtime.T.Vector3(),
      k: 0,
    };
  };
  runtime.buildTrackData = function (c) {
    const pts = c.pts.map(
      (p) => new runtime.T.Vector3(p[0] * c.scale, p[2] * c.scale, p[1] * c.scale),
    );
    const curve = new runtime.T.CatmullRomCurve3(pts, true, 'centripetal');
    curve.arcLengthDivisions = 1500;
    curve.updateArcLengths();
    const L = curve.getLength(),
      N = Math.round(L / 4);
    const sp = curve.getSpacedPoints(N);
    const P = [];
    for (let i = 0; i < N; i++) P.push(sp[i]);
    const tan = [],
      raw = new Float32Array(N),
      kk = new Float32Array(N);
    for (let i = 0; i < N; i++)
      tan.push(
        P[(i + 1) % N]
          .clone()
          .sub(P[(i - 1 + N) % N])
          .normalize(),
      );
    const ds = L / N;
    for (let i = 0; i < N; i++) {
      const a = tan[(i - 1 + N) % N],
        b = tan[(i + 1) % N];
      raw[i] = (a.z * b.x - a.x * b.z) / (2 * ds);
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let j = -6; j <= 6; j++) s += raw[(i + j + N) % N];
      kk[i] = s / 13;
    }
    const worldUp = new runtime.T.Vector3(0, 1, 0),
      right = [],
      up = [];
    for (let i = 0; i < N; i++) {
      const r0 = new runtime.T.Vector3().crossVectors(tan[i], worldUp).normalize();
      const u0 = new runtime.T.Vector3().crossVectors(r0, tan[i]).normalize();
      const b = runtime.clamp(kk[i] * 70, -0.42, 0.42),
        cb = Math.cos(b),
        sb = Math.sin(b);
      right.push(r0.clone().multiplyScalar(cb).addScaledVector(u0, sb));
      up.push(u0.clone().multiplyScalar(cb).addScaledVector(r0, -sb));
    }
    // ideal racing line (lateral offset): outside on entry, inside at the apex, outside on exit.
    const kMid = new Float32Array(N),
      kFar = new Float32Array(N),
      line = new Float32Array(N);
    const blur = (arr, out, w) => {
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let j = -w; j <= w; j++) s += arr[(i + j + N) % N];
        out[i] = s / (2 * w + 1);
      }
    };
    blur(raw, kMid, 5);
    blur(raw, kFar, 22);
    for (let i = 0; i < N; i++) line[i] = runtime.clamp(-2600 * (kMid[i] - 0.55 * kFar[i]), -9, 9);
    runtime.track.line = line;
    runtime.track.L = L;
    runtime.track.N = N;
    runtime.track.ds = ds;
    runtime.track.pos = P;
    runtime.track.tan = tan;
    runtime.track.right = right;
    runtime.track.up = up;
    runtime.track.k = kk;
    runtime.track.xz = new Float32Array(N * 2);
    let minx = 1e9,
      maxx = -1e9,
      minz = 1e9,
      maxz = -1e9;
    for (let i = 0; i < N; i++) {
      const p = P[i];
      runtime.track.xz[2 * i] = p.x;
      runtime.track.xz[2 * i + 1] = p.z;
      minx = Math.min(minx, p.x);
      maxx = Math.max(maxx, p.x);
      minz = Math.min(minz, p.z);
      maxz = Math.max(maxz, p.z);
    }
    runtime.track.bounds = {
      minx,
      maxx,
      minz,
      maxz,
    };
  };
  runtime.sampleTrack = function (s, o) {
    const L = runtime.track.L,
      N = runtime.track.N;
    const u = (((s % L) + L) % L) / runtime.track.ds;
    let i0 = Math.floor(u);
    const f = u - i0;
    i0 %= N;
    const i1 = (i0 + 1) % N;
    o.pos.lerpVectors(runtime.track.pos[i0], runtime.track.pos[i1], f);
    o.tan.lerpVectors(runtime.track.tan[i0], runtime.track.tan[i1], f).normalize();
    o.right.lerpVectors(runtime.track.right[i0], runtime.track.right[i1], f).normalize();
    o.up.lerpVectors(runtime.track.up[i0], runtime.track.up[i1], f).normalize();
    o.k = runtime.track.k[i0] * (1 - f) + runtime.track.k[i1] * f;
    return o;
  };
  runtime.gapAhead = function (from, to) {
    const L = runtime.track.L;
    let d = (to - from) % L;
    if (d > L / 2) d -= L;
    else if (d < -L / 2) d += L;
    return d;
  };
  runtime.ribbon = function (latA, latB, yA, yB, mat, uvScale) {
    const N = runtime.track.N,
      g = new runtime.T.BufferGeometry();
    const pos = new Float32Array((N + 1) * 6),
      uv = new Float32Array((N + 1) * 4),
      idx = [];
    for (let i = 0; i <= N; i++) {
      const j = i % N,
        p = runtime.track.pos[j],
        r = runtime.track.right[j],
        u = runtime.track.up[j];
      for (let k = 0; k < 2; k++) {
        const lat = k ? latB : latA,
          y = k ? yB : yA,
          o = (i * 2 + k) * 3;
        pos[o] = p.x + r.x * lat + u.x * y;
        pos[o + 1] = p.y + r.y * lat + u.y * y;
        pos[o + 2] = p.z + r.z * lat + u.z * y;
        uv[(i * 2 + k) * 2] = k;
        uv[(i * 2 + k) * 2 + 1] = (i * runtime.track.ds) / uvScale;
      }
      if (i < N) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setAttribute('position', new runtime.T.BufferAttribute(pos, 3));
    g.setAttribute('uv', new runtime.T.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new runtime.T.Mesh(g, mat);
  };
  runtime.clearance = function (x, z) {
    let m = 1e12;
    for (let i = 0; i < runtime.track.N; i += 2) {
      const dx = runtime.track.xz[2 * i] - x,
        dz = runtime.track.xz[2 * i + 1] - z,
        d = dx * dx + dz * dz;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  runtime.frameQuat = function (s, q) {
    runtime._bn.copy(s.tan).negate();
    runtime._bm.makeBasis(s.right, s.up, runtime._bn);
    q.setFromRotationMatrix(runtime._bm);
  };
  /* =====================================================================
     TRACK
     ===================================================================== */
  runtime.track = {
    L: 1,
    N: 1,
    ds: 1,
    pos: [],
    tan: [],
    right: [],
    up: [],
    k: [],
    halfW: 15,
    pads: [],
    xz: null,
    bounds: null,
    line: null,
  };
  runtime.tmpA = runtime.mkSample();
  runtime.tmpB = runtime.mkSample();
  runtime.Track = {
    at(arr, s) {
      const u = (((s % runtime.track.L) + runtime.track.L) % runtime.track.L) / runtime.track.ds,
        i0 = Math.floor(u) % runtime.track.N,
        f = u - Math.floor(u);
      return arr[i0] * (1 - f) + arr[(i0 + 1) % runtime.track.N] * f;
    },
    lineAt(s) {
      return this.at(runtime.track.line, s);
    },
    kAt(s) {
      return this.at(runtime.track.k, s);
    },
  };
  runtime._bm = new runtime.T.Matrix4();
  runtime._bn = new runtime.T.Vector3();
}
