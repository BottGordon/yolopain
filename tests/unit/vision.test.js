import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DualComponentTracker,
  HandPointer,
  HandControls,
  cropToFrame,
  makeCrop,
} from '../../src/vision/core.js';
import { GestureReceiver } from '../../src/vision/game-input.js';
import { summarizeFrames } from '../../src/vision/metrics.js';
const hand = (x = 0.3, y = 0.5) => ({
  confidence: 0.9,
  source: 'unit',
  points: Array.from({ length: 21 }, (_, i) => ({
    x: x + ((i % 4) - 1.5) * 0.015,
    y: y - Math.floor(i / 4) * 0.018,
    confidence: 0.9,
  })),
});
const pointerHand = (ratio) => {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, state: 'detected' }));
  points[0] = { x: 0.5, y: 0.8, state: 'detected' };
  points[9] = { x: 0.5, y: 0.5, state: 'detected' };
  points[4] = { x: 0.5, y: 0.55, state: 'detected' };
  points[8] = { x: 0.5 + ratio * 0.3, y: 0.55, state: 'detected' };
  return { palm: { x: 0.5, y: 0.5, state: 'detected' }, points };
};
test('blank input invents no hands or throttle', () => {
  const out = new DualComponentTracker().update([], 0);
  assert.equal(out.hands.length, 0);
  assert.equal(new HandControls().read(out, true).throttle, 0);
});
test('holding expires from the last observation without extension', () => {
  const t = new DualComponentTracker();
  t.update([hand()], 0);
  for (const ms of [33, 100, 200, 300]) {
    const r = t.update([], ms);
    assert.equal(r.heldPoints, 21);
    assert.equal(r.observedPoints, 0);
  }
  assert.equal(t.update([], 301).hands.length, 0);
  assert.equal(t.update([], 600).hands.length, 0);
});
test('a fingertip expires while the palm is visible', () => {
  const t = new DualComponentTracker();
  t.update([hand()], 0);
  for (const ms of [100, 200, 301]) {
    const h = hand();
    h.points[8].confidence = 0.1;
    const r = t.update([h], ms).hands[0];
    assert.equal(r.palm.state, 'detected');
    assert.equal(r.points[8]?.state || 'missing', ms <= 300 ? 'held' : 'missing');
  }
});
test('identity retention does not extend coordinate holding', () => {
  const t = new DualComponentTracker(),
    id = t.update([hand()], 0).hands[0].id;
  assert.equal(t.update([], 500).hands.length, 0);
  assert.equal(t.update([hand()], 700).hands[0].id, id);
});
test('detector reordering preserves hand identities', () => {
  const t = new DualComponentTracker(),
    a = t.update([hand(0.25), hand(0.7)], 0).hands,
    b = t.update([hand(0.69), hand(0.26)], 33).hands;
  assert.deepEqual(
    b.map((h) => h.id),
    a.map((h) => h.id),
  );
  assert(b[0].palm.x < b[1].palm.x);
});
test('continuity disabled drops coordinates immediately', () => {
  const t = new DualComponentTracker({ continuity: false });
  t.update([hand()], 0);
  assert.equal(t.update([], 33).hands.length, 0);
});
test('hand pointer clicks once per pinch and requires a fresh release to re-arm', () => {
  const pointer = new HandPointer(),
    oneHand = (ratio) => ({ hands: [pointerHand(ratio)] });
  assert.equal(pointer.update(oneHand(0.2), true).click, false);
  assert.equal(pointer.update(oneHand(0.6), true).click, false);
  const click = pointer.update(oneHand(0.2), true);
  assert.equal(click.click, true);
  assert.equal(click.x, 1 - pointerHand(0.2).points[8].x);
  assert.equal(pointer.update(oneHand(0.2), true).click, false);
  pointer.update(oneHand(0.6), true);
  assert.equal(pointer.update(oneHand(0.2), true).click, true);
});
test('hand pointer hides and waits for release unless exactly one fresh hand is tracked', () => {
  const pointer = new HandPointer(),
    oneHand = (ratio) => ({ hands: [pointerHand(ratio)] });
  pointer.update(oneHand(0.6), true);
  assert.equal(pointer.update({ hands: [pointerHand(0.6), pointerHand(0.6)] }, true), null);
  assert.equal(pointer.update(oneHand(0.2), true).click, false);
  pointer.update(oneHand(0.6), true);
  assert.equal(pointer.update(oneHand(0.2), true).click, true);
  assert.equal(pointer.update(oneHand(0.2), false), null);
  assert.equal(pointer.update(oneHand(0.2), true).click, false);
});
test('crop geometry maps to the original frame and stays in bounds', () => {
  const c = makeCrop({ cx: 0.99, cy: 0.99, width: 0.2, height: 0.1 }, 640, 480);
  assert(c.x + c.width <= 640);
  assert(c.y + c.height <= 480);
  assert.deepEqual(
    cropToFrame(
      { x: 0.5, y: 0.25 },
      { x: 100, y: 50, width: 200, height: 200 },
      { width: 800, height: 400 },
    ),
    { x: 0.25, y: 0.25 },
  );
});
test('stalled sender brakes and malformed commands are rejected', () => {
  let now = 1000;
  const r = new GestureReceiver(() => now);
  assert(
    r.receive({
      type: 'control',
      enabled: true,
      timestamp: now,
      steer: 0.4,
      throttle: 1,
      brake: 0,
    }),
  );
  assert.equal(r.read().throttle, 1);
  now += 351;
  assert.equal(r.read().brake, 1);
  assert.equal(r.read().throttle, 0);
  assert(
    !r.receive({
      type: 'control',
      enabled: true,
      timestamp: now,
      steer: NaN,
      throttle: 1,
      brake: 0,
    }),
  );
  assert(!r.receive({ type: 'control', enabled: false, timestamp: 999 }));
  assert(r.receive({ type: 'control', enabled: false, timestamp: now }));
  assert.equal(r.read(), null);
});
test('held points cannot initiate turbo and expired palms stop driving', () => {
  const t = new DualComponentTracker(),
    c = new HandControls(),
    a = t.update([hand(0.25), hand(0.7)], 0);
  assert(c.calibrate(a));
  assert.equal(c.read(t.update([], 100), true).turbo, false);
  assert.equal(c.read(t.update([], 301), true).throttle, 0);
});
test('coverage keeps held estimates separate and excludes zero-hand segments', () => {
  const r = summarizeFrames([
    { expectedHands: 1, observedPoints: 10, heldPoints: 11, pipelineMs: 12, timestampMs: 0 },
    { expectedHands: 0, observedPoints: 0, heldPoints: 0, pipelineMs: 10, timestampMs: 50 },
  ]);
  assert.equal(r.detectedCoordinateCoverage, 10 / 21);
  assert.equal(r.heldCoordinateCoverage, 11 / 21);
  assert.equal(r.outputCoordinateCoverage, 1);
  assert.equal(r.eligibleFrames, 1);
  assert.equal(r.measuredInferenceFps, 20);
});
