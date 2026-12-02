import test from 'node:test';
import assert from 'node:assert/strict';
import { installRaceCalibrationGate } from '../../src/vision/race-gate.js';
import { pseudoPoseLabels } from '../../src/vision/training-data.js';
import { crc32, makeZip } from '../../src/vision/zip.js';

function setupGate() {
  let receive,
    requests = [],
    started = 0,
    launched = 0,
    next = 0;
  const parent = { postMessage: (data) => requests.push(data) };
  const host = {
    parent,
    location: { origin: 'http://test' },
    __LAUNCH: { gestureRequired: true },
    crypto: { randomUUID: () => 'test-race-' + ++next },
    addEventListener: (_, fn) => {
      receive = fn;
    },
  };
  const runtime = {
    Race: {
      begin() {
        started++;
      },
      go() {
        launched++;
      },
    },
    G: { phase: 'menu' },
    sfx: { engine() {} },
    show() {},
    S: { pilot: 0, circuit: 0, diff: 0, laps: 3 },
    Input: { queue: [], gesture: { trackingUsable: () => true } },
    Game: {
      togglePause() {
        if (runtime.G.phase === 'paused') runtime.G.phase = runtime.G.prev;
        else {
          runtime.G.prev = runtime.G.phase;
          runtime.G.phase = 'paused';
        }
      },
    },
    PILOTS: [{ id: 'lia' }],
    CIRCUITS: [{ id: 'cloudline' }],
  };
  installRaceCalibrationGate(runtime, host);
  return {
    runtime,
    requests,
    started: () => started,
    launched: () => launched,
    approve: (id, source = parent, origin = 'http://test') =>
      receive({ source, origin, data: { type: 'hoverline:calibration-complete', requestId: id } }),
  };
}
test('each race/restart blocks until its own parent calibration succeeds', () => {
  const t = setupGate();
  t.runtime.Race.begin();
  assert.equal(t.runtime.G.phase, 'calibrating');
  assert.equal(t.started(), 0);
  const first = t.requests[0].requestId;
  t.approve(first, {}, 'http://test');
  t.approve(first, undefined, 'http://wrong');
  assert.equal(t.started(), 0);
  t.approve(first);
  assert.equal(t.started(), 1);
  t.runtime.Race.go();
  assert.equal(t.launched(), 1);
  t.runtime.Race.begin();
  assert.notEqual(t.requests[1].requestId, first);
  t.approve(first);
  assert.equal(t.started(), 1);
  t.approve(t.requests[1].requestId);
  assert.equal(t.started(), 2);
});
test('launch cannot bypass calibration or multiply a pending request', () => {
  const t = setupGate();
  t.runtime.Race.go();
  t.runtime.Race.begin();
  t.runtime.Race.go();
  assert.equal(t.requests.length, 1);
  assert.equal(t.started(), 0);
  assert.equal(t.launched(), 0);
});
test('pose exports contain 21 points and do not assert visibility for predictions', () => {
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: 0.2 + i * 0.01,
    y: 0.3 + i * 0.01,
    confidence: 0.9,
  }));
  points[8].confidence = 0.1;
  const values = pseudoPoseLabels([{ points, confidence: 0.9 }])
    .trim()
    .split(/\s+/)
    .map(Number);
  assert.equal(values.length, 68);
  assert.equal(values[7], 1);
  assert.deepEqual(values.slice(29, 32), [0, 0, 0]);
  assert(values[3] > 0 && values[4] > 0);
  assert.equal(pseudoPoseLabels([{ points, confidence: 0.1 }]), '');
  assert.equal(pseudoPoseLabels([]), '');
});
test('ZIP uses the standard CRC and rejects unsafe filenames', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const zip = await makeZip([
    { name: 'images/test.jpg', content: new Blob(['image']) },
    { name: 'manifest.json', content: '{}' },
  ]);
  assert.equal(zip.type, 'application/zip');
  assert(zip.size > 100);
  await assert.rejects(makeZip([{ name: '../outside', content: 'x' }]));
});
