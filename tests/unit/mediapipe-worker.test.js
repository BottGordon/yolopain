import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

test('MediaPipe small-hand ROI pass upsamples and remaps paired landmarks', async () => {
  const source = await readFile(
      new URL('../../public/vision/mediapipe-worker.js', import.meta.url),
      'utf8',
    ),
    rawPoints = Array.from({ length: 21 }, (_, i) => ({
      x: 0.46 + (i % 3) * 0.04,
      y: 0.46 + Math.floor(i / 3) * 0.01,
    })),
    cropPoints = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 })),
    detectors = {
      VIDEO: { detectForVideo: () => ({ landmarks: [rawPoints], handedness: [[]] }) },
      IMAGE: { detect: () => ({ landmarks: [cropPoints], handedness: [[]] }) },
    };
  let posted,
    clock = 0;
  class FakeCanvas {
    getContext() {
      return { drawImage() {} };
    }
  }
  const self = {
    Vision: {
      FilesetResolver: { forVisionTasks: async () => ({}) },
      HandLandmarker: {
        createFromOptions: async (_, options) => detectors[options.runningMode],
      },
    },
    postMessage: (message) => {
      posted = message;
    },
  };
  runInNewContext(source, {
    self,
    OffscreenCanvas: FakeCanvas,
    importScripts() {},
    postMessage: self.postMessage,
    performance: { now: () => clock++ },
    console: { info() {}, warn() {} },
  });

  await self.onmessage({
    data: { type: 'init', bundleUrl: '', wasmUrl: '', modelUrl: '' },
  });
  assert.equal(posted.type, 'ready');

  const bitmap = { width: 320, height: 240, closed: false, close() { this.closed = true; } };
  await self.onmessage({
    data: { type: 'frame', bitmap, timestampMs: 33, roi: true },
  });

  assert.equal(posted.type, 'result');
  assert.equal(posted.backend, 'MediaPipe temporary demo provider');
  assert.equal(posted.crops.length, 1);
  assert.equal(posted.raw[0].points[0].x, 0.46);
  assert.equal(posted.enhanced[0].source, 'mediapipe-roi');
  const crop = posted.crops[0],
    expectedX = (crop.x + crop.width / 2) / 320,
    expectedY = (crop.y + crop.height / 2) / 240;
  assert.ok(Math.abs(posted.enhanced[0].points[0].x - expectedX) < 0.001);
  assert.ok(Math.abs(posted.enhanced[0].points[0].y - expectedY) < 0.001);
  assert.equal(bitmap.closed, true);
});
