/** Coordinate-pipeline enhancements. Does not modify detector weights or loss. */
export const PALM_INDICES = [0, 5, 9, 13, 17];
export const VISION_DEFAULTS = {
  smoothing: true,
  continuity: true,
  holdMs: 300,
  palmTauMs: 70,
  fingerTauMs: 40,
  confidence: 0.5,
  associationGate: 0.35,
  maxHands: 2,
  trackRetentionMs: 1500,
};
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const valid = (p, t) =>
  p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.confidence == null || p.confidence >= t);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function palmCenter(points, t = 0.5) {
  const wrist = points[0],
    knuckles = [5, 9, 13, 17].map((i) => points[i]).filter((p) => valid(p, t));
  if (valid(wrist, t) && knuckles.length >= 2) {
    const knuckleCenter = knuckles.reduce(
      (center, point) => ({ x: center.x + point.x / knuckles.length, y: center.y + point.y / knuckles.length }),
      { x: 0, y: 0 },
    );
    return {
      x: (wrist.x + knuckleCenter.x) / 2,
      y: (wrist.y + knuckleCenter.y) / 2,
    };
  }
  const anchors = PALM_INDICES.map((i) => points[i]).filter((point) => valid(point, t));
  return anchors.length < 3
    ? null
    : {
        x: anchors.reduce((sum, point) => sum + point.x, 0) / anchors.length,
        y: anchors.reduce((sum, point) => sum + point.y, 0) / anchors.length,
      };
}
export function makeCrop(box, width, height, padding = 0.3) {
  const size = Math.max(
    1,
    Math.min(
      Math.ceil(Math.max(box.width * width, box.height * height) * (1 + padding * 2)),
      width,
      height,
    ),
  );
  return {
    x: Math.round(clamp(box.cx * width - size / 2, 0, width - size)),
    y: Math.round(clamp(box.cy * height - size / 2, 0, height - size)),
    width: size,
    height: size,
  };
}
export const cropToFrame = (p, c, f) => ({
  ...p,
  x: (c.x + p.x * c.width) / f.width,
  y: (c.y + p.y * c.height) / f.height,
});
function updateState(prev, p, t, tau, smooth) {
  const a = !prev || !smooth ? 1 : 1 - Math.exp(-(t - prev.updatedAt) / tau);
  return {
    x: prev ? prev.x + a * (p.x - prev.x) : p.x,
    y: prev ? prev.y + a * (p.y - prev.y) : p.y,
    seenAt: t,
    updatedAt: t,
  };
}
function sample(s, t, detected, o) {
  if (!s || (!detected && (!o.continuity || t - s.seenAt > o.holdMs))) return null;
  return { x: s.x, y: s.y, state: detected ? 'detected' : 'held', ageMs: t - s.seenAt };
}
function associate(tracks, observations, gate) {
  let best = { cost: Infinity, pairs: [] };
  function search(i, used, cost, pairs) {
    if (i === tracks.length) {
      if (cost < best.cost) best = { cost, pairs: [...pairs] };
      return;
    }
    search(i + 1, used, cost + gate, [...pairs, -1]);
    observations.forEach((h, j) => {
      if (used.has(j)) return;
      const d = distance(tracks[i].lastRawPalm, h.palm);
      if (d > gate) return;
      used.add(j);
      search(i + 1, used, cost + d, [...pairs, j]);
      used.delete(j);
    });
  }
  search(0, new Set(), 0, []);
  return best.pairs;
}
export class DualComponentTracker {
  constructor(options = {}) {
    this.options = { ...VISION_DEFAULTS, ...options };
    this.reset();
  }
  reset() {
    this.tracks = [];
    this.nextId = 1;
    this.lastTime = -Infinity;
  }
  update(hands, t) {
    if (!Number.isFinite(t) || t <= this.lastTime) throw Error('Frame timestamps must increase.');
    this.lastTime = t;
    const o = this.options;
    const obs = hands
      .filter(
        (h) => h.points?.length === 21 && (h.confidence == null || h.confidence >= o.confidence),
      )
      .map((h) => ({ ...h, palm: palmCenter(h.points, o.confidence) }))
      .filter((h) => h.palm)
      .slice(0, o.maxHands)
      .sort((a, b) => a.palm.x - b.palm.x);
    // Identity retention does not extend coordinate holding.
    this.tracks = this.tracks.filter((tr) => t - tr.lastSeen <= o.trackRetentionMs);
    const pairs = associate(this.tracks, obs, o.associationGate),
      used = new Set(pairs.filter((j) => j >= 0));
    const assigned = this.tracks.map((track, i) => ({ track, observation: obs[pairs[i]] }));
    obs.forEach((observation, i) => {
      if (used.has(i) || this.tracks.length >= o.maxHands) return;
      const track = {
        id: this.nextId++,
        lastSeen: t,
        lastRawPalm: observation.palm,
        palm: null,
        relative: Array(21).fill(null),
      };
      this.tracks.push(track);
      assigned.push({ track, observation });
    });
    const output = assigned
      .map(({ track, observation: h }) => {
        if (h) {
          track.lastSeen = t;
          track.lastRawPalm = h.palm;
          track.palm = updateState(track.palm, h.palm, t, o.palmTauMs, o.smoothing);
        }
        const palm = sample(track.palm, t, !!h, o);
        if (!palm) return null;
        const points = Array.from({ length: 21 }, (_, i) => {
          const p = h?.points[i],
            detected = !!valid(p, o.confidence);
          if (detected)
            track.relative[i] = updateState(
              track.relative[i],
              { x: p.x - h.palm.x, y: p.y - h.palm.y },
              t,
              o.fingerTauMs,
              o.smoothing,
            );
          const relative = sample(track.relative[i], t, detected, o);
          if (!relative) return null;
          return {
            x: palm.x + relative.x,
            y: palm.y + relative.y,
            state: palm.state === 'held' || relative.state === 'held' ? 'held' : 'detected',
            ageMs: Math.max(palm.ageMs, relative.ageMs),
          };
        });
        return {
          id: track.id,
          palm,
          points,
          source: h?.source || 'cached',
          observedPoints: points.filter((p) => p?.state === 'detected').length,
          heldPoints: points.filter((p) => p?.state === 'held').length,
        };
      })
      .filter(Boolean);
    return {
      timestampMs: t,
      hands: output,
      observedPoints: output.reduce((s, h) => s + h.observedPoints, 0),
      heldPoints: output.reduce((s, h) => s + h.heldPoints, 0),
    };
  }
}
function pinch(hand, tip) {
  const p = hand.points;
  if (![0, 4, tip, 9].every((i) => p[i]?.state === 'detected')) return null;
  return distance(p[4], p[tip]) / Math.max(distance(p[0], p[9]), 0.025);
}
function handGesture(hand, previous) {
  const index = pinch(hand, 8),
    middle = pinch(hand, 12);
  const choices = [
    ['index', index],
    ['middle', middle],
  ]
    .filter(([kind, ratio]) => ratio != null && ratio < (kind === previous ? 0.45 : 0.3))
    .sort((a, b) => a[1] - b[1]);
  if (choices.length === 2 && choices[1][1] - choices[0][1] < 0.08)
    return { kind: choices.some(([kind]) => kind === previous) ? previous : null, open: false };
  return {
    kind: choices[0]?.[0] || null,
    open: index != null && middle != null && index >= 0.45 && middle >= 0.45,
  };
}
export function calibrationHands(result) {
  const hs = result.hands
    .filter((h) => h.palm.state === 'detected')
    .sort((a, b) => a.palm.x - b.palm.x);
  return hs.length === 2 && distance(hs[0].palm, hs[1].palm) >= 0.15 ? hs : null;
}
export class HandControls {
  constructor() {
    this.reset();
  }
  reset() {
    this.ids = null;
    this.neutralAngle = null;
    this.leftKind = this.rightKind = null;
    this.rightActionReady = false;
  }
  calibrate(result) {
    const hs = calibrationHands(result);
    if (!hs) return false;
    this.leftKind = this.rightKind = null;
    this.rightActionReady = false;
    this.ids = hs.map((h) => h.id);
    this.neutralAngle = Math.atan2(hs[1].palm.y - hs[0].palm.y, hs[1].palm.x - hs[0].palm.x);
    return true;
  }
  isTrackingFresh(result) {
    return (
      !!this.ids &&
      this.ids.every((id) => result.hands.some((h) => h.id === id && h.palm.state === 'detected'))
    );
  }
  read(result, armed) {
    const stop = {
      enabled: armed,
      steer: 0,
      throttle: 0,
      brake: armed ? 1 : 0,
      drift: false,
      turbo: false,
      ability: false,
      trackingValid: false,
      status: 'stopped',
    };
    if (!armed || !this.ids) return stop;
    const hs = this.ids.map((id) => result.hands.find((h) => h.id === id));
    if (hs.some((h) => !h)) {
      this.leftKind = this.rightKind = null;
      this.rightActionReady = false;
      return stop;
    }
    const [a, b] = hs,
      r = Math.atan2(b.palm.y - a.palm.y, b.palm.x - a.palm.x) - this.neutralAngle,
      angle = Math.atan2(Math.sin(r), Math.cos(r));
    const steer =
      -Math.sign(angle) *
      clamp((Math.abs(angle) - (3 * Math.PI) / 180) / ((22 * Math.PI) / 180), 0, 1);
    // Mirrored preview: raw-image right is preview left.
    const fresh = this.isTrackingFresh(result);
    const left = handGesture(b, this.leftKind),
      right = handGesture(a, this.rightKind);
    let turbo = false,
      ability = false;
    if (!fresh) this.rightActionReady = false;
    else {
      this.leftKind = left.kind;
      this.rightKind = right.kind;
      if (right.open) this.rightActionReady = true;
      if (right.kind && this.rightActionReady) {
        turbo = right.kind === 'index';
        ability = right.kind === 'middle';
        this.rightActionReady = false;
      }
    }
    return {
      enabled: true,
      steer,
      throttle: this.leftKind === 'index' ? 0 : 1,
      brake: this.leftKind === 'index' ? 1 : 0,
      drift: this.leftKind === 'middle',
      turbo,
      ability,
      trackingValid: fresh,
      status: fresh ? 'detected' : 'held',
    };
  }
}

export class HandPointer {
  constructor() {
    this.armed = false;
  }
  update(result, enabled) {
    if (!enabled) {
      this.armed = false;
      return null;
    }
    const hands = result?.hands?.filter((hand) => hand.palm?.state === 'detected') || [];
    if (hands.length !== 1) {
      this.armed = false;
      return null;
    }
    const hand = hands[0],
      tip = hand.points?.[8],
      ratio = pinch(hand, 8);
    if (tip?.state !== 'detected') {
      this.armed = false;
      return null;
    }
    let click = false;
    if (ratio == null) this.armed = false;
    else if (ratio >= 0.45) this.armed = true;
    else if (ratio <= 0.3 && this.armed) {
      click = true;
      this.armed = false;
    }
    return {
      x: clamp(1 - tip.x, 0, 1),
      y: clamp(tip.y, 0, 1),
      click,
    };
  }
}
