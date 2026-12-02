import test from 'node:test';
import assert from 'node:assert/strict';
import { HandControls } from '../../src/vision/core.js';
import { GestureReceiver } from '../../src/vision/game-input.js';
import { installRaceCalibrationGate } from '../../src/vision/race-gate.js';
import { initializeControls } from '../../src/game/input/controls.js';

function hand(id, x, kind = null) {
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: x + (i % 4) * 0.01,
    y: 0.5 - Math.floor(i / 4) * 0.02,
    state: 'detected',
  }));
  points[0] = { x, y: 0.62, state: 'detected' };
  points[9] = { x, y: 0.5, state: 'detected' };
  points[4] = { x: x - 0.1, y: 0.46, state: 'detected' };
  points[8] = { x: x + 0.04, y: 0.38, state: 'detected' };
  points[12] = { x: x + 0.08, y: 0.35, state: 'detected' };
  if (kind) points[kind === 'index' ? 8 : 12] = { ...points[4], x: points[4].x + 0.005 };
  return { id, points, palm: { x, y: 0.5, state: 'detected' } };
}
const frame = (left = null, right = null) => ({
  hands: [hand(1, 0.25, right), hand(2, 0.75, left)],
});
test('left middle pinch drifts without braking and reaches the game input', () => {
  const controls = new HandControls();
  assert(controls.calibrate(frame()));
  controls.read(frame(), true);
  const command = controls.read(frame('middle'), true);
  assert.equal(command.drift, true);
  assert.equal(command.brake, 0);
  assert.equal(command.throttle, 1);
  const receiver = new GestureReceiver(() => 1000);
  receiver.receive({ type: 'control', timestamp: 1000, ...command });
  const runtime = {
    coarse: false,
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
    TUNE: { driftMin: 42 },
  };
  initializeControls(runtime);
  runtime.Input.pad = () => null;
  runtime.Input.gesture = receiver;
  assert.equal(runtime.Input.read({ spd: 60 }).drift, true);
  assert.equal(controls.read(frame(), true).drift, false);
  assert.equal(controls.read(frame('index'), true).brake, 1);
});
test('right middle pinch fires ability once and requires release before turbo or another ability', () => {
  const c = new HandControls();
  c.calibrate(frame());
  c.read(frame(), true);
  assert.equal(c.read(frame(null, 'middle'), true).ability, true);
  assert.equal(c.read(frame(null, 'middle'), true).ability, false);
  assert.equal(c.read(frame(null, 'index'), true).turbo, false);
  c.read(frame(), true);
  assert.equal(c.read(frame(null, 'index'), true).turbo, true);
  assert.equal(c.read(frame(null, 'index'), true).turbo, false);
  c.calibrate(frame(null, 'middle'));
  assert.equal(c.read(frame(null, 'middle'), true).ability, false);
  c.read(frame(), true);
  assert.equal(c.read(frame(null, 'middle'), true).ability, true);
});
test('held landmarks and ambiguous pinches do not create discrete actions', () => {
  const c = new HandControls();
  c.calibrate(frame());
  c.read(frame(), true);
  const held = frame(null, 'middle');
  held.hands[0].palm.state = 'held';
  held.hands[0].points.forEach((p) => {
    p.state = 'held';
  });
  assert.equal(c.read(held, true).ability, false);
  const ambiguous = frame(null, 'middle');
  ambiguous.hands[0].points[8] = { ...ambiguous.hands[0].points[12] };
  c.read(frame(), true);
  const result = c.read(ambiguous, true);
  assert.equal(result.ability, false);
  assert.equal(result.turbo, false);
});
test('tracking watchdog expires held hands and stale senders; unsafe drift flags are rejected', () => {
  let time = 1000;
  const r = new GestureReceiver(() => time);
  const packet = {
    type: 'control',
    enabled: true,
    timestamp: time,
    steer: 0.4,
    throttle: 1,
    brake: 0,
    drift: true,
    trackingValid: true,
  };
  assert(r.receive(packet));
  assert(r.trackingUsable());
  assert(r.read().drift);
  time = 1200;
  r.receive({ ...packet, timestamp: time, trackingValid: false });
  assert(r.trackingUsable());
  time = 1301;
  assert.equal(r.trackingUsable(), false);
  time = 1600;
  assert(r.read().stale);
  assert.equal(r.read().drift, false);
  assert.equal(r.receive({ ...packet, timestamp: time, ability: 'true' }), false);
});
test('tracking loss preserves the race and blocks manual resume until a new calibration approval', () => {
  let receive,
    time = 1000,
    usable = true,
    sequence = 0,
    began = 0;
  const requests = [],
    parent = { postMessage: (data) => requests.push(data) };
  const host = {
    parent,
    location: { origin: 'http://test' },
    __LAUNCH: { gestureRequired: true },
    Date: { now: () => time },
    crypto: { randomUUID: () => `calibration-${++sequence}` },
    addEventListener: (_, fn) => {
      receive = fn;
    },
  };
  const runtime = {
    G: { phase: 'menu', raceTime: 42 },
    Input: { queue: [], gesture: { trackingUsable: () => usable } },
    S: { pilot: 0, circuit: 0, diff: 0, laps: 3 },
    PILOTS: [{ id: 'lia' }],
    CIRCUITS: [{ id: 'cloudline' }],
    show() {},
    sfx: { engine() {} },
    player: { dist: 123, drift: { on: true } },
    Drift: {
      cancel(p) {
        p.drift.on = false;
      },
    },
    Game: {
      togglePause() {
        if (runtime.G.phase === 'paused') runtime.G.phase = runtime.G.prev;
        else {
          runtime.G.prev = runtime.G.phase;
          runtime.G.phase = 'paused';
        }
      },
    },
    Race: {
      begin() {
        began++;
        runtime.G.phase = 'intro';
      },
      go() {
        runtime.G.phase = 'racing';
      },
    },
  };
  installRaceCalibrationGate(runtime, host);
  const approve = (id) =>
    receive({
      source: parent,
      origin: 'http://test',
      data: { type: 'hoverline:calibration-complete', requestId: id },
    });
  runtime.Race.begin();
  approve(requests[0].requestId);
  runtime.Race.go();
  const id = runtime.GestureGate.raceId;
  time = 1500;
  usable = false;
  runtime.GestureGate.checkTracking();
  assert.equal(runtime.G.phase, 'paused');
  assert.equal(requests[1].mode, 'resume');
  assert.equal(requests[1].raceId, id);
  assert.equal(runtime.player.drift.on, false);
  runtime.Game.togglePause();
  runtime.Race.go();
  assert.equal(runtime.G.phase, 'paused');
  approve(requests[0].requestId);
  assert.equal(runtime.G.phase, 'paused');
  usable = true;
  approve(requests[1].requestId);
  assert.equal(runtime.G.phase, 'racing');
  assert.equal(runtime.G.raceTime, 42);
  assert.equal(runtime.player.dist, 123);
  assert.equal(runtime.GestureGate.raceId, id);
  assert.equal(began, 1);
});
