import { DualComponentTracker } from '../src/vision/core.js';
import { mkdir, writeFile } from 'node:fs/promises';
const hand = (f) => ({
  confidence: 1,
  source: 'synthetic',
  points: Array.from({ length: 21 }, (_, k) => ({
    x: 0.4 + k * 0.003 + 0.009 * Math.sin(f * 2.3 + k),
    y: 0.5 - k * 0.004 + 0.008 * Math.cos(f * 1.9 + k),
    confidence: 1,
  })),
});
const a = new DualComponentTracker({ smoothing: false, continuity: false }),
  b = new DualComponentTracker({ continuity: false }),
  raw = [],
  filtered = [];
let pa, pb;
for (let f = 0; f < 600; f++) {
  const input = [hand(f)],
    x = a.update(input, (f * 1000) / 30).hands[0].points[8],
    y = b.update(input, (f * 1000) / 30).hands[0].points[8];
  if (f > 30) {
    raw.push(Math.hypot(x.x - pa.x, x.y - pa.y) * 640);
    filtered.push(Math.hypot(y.x - pb.x, y.y - pb.y) * 640);
  }
  pa = x;
  pb = y;
}
const tracker = new DualComponentTracker();
tracker.update([hand(0)], 0);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const report = {
  evidenceType: 'SYNTHETIC SOFTWARE CHECK ONLY',
  warning: 'Not a YOLO benchmark, webcam study, or participant result.',
  signal:
    'Stationary 21-point hand with deterministic sinusoidal coordinate noise, 600 frames at 30 Hz.',
  parameters: b.options,
  meanIndexTipFrameStepPixelsAt640: { raw: avg(raw), enhanced: avg(filtered) },
  continuityChecks: [33, 100, 200, 300, 301, 600].map((t) => ({
    timeSinceLastDetectionMs: t,
    heldPoints: tracker.update([], t).heldPoints,
  })),
  interpretation:
    'Verifies smoothing and expiry behavior only; does not establish improved recognition or localization.',
};
await mkdir('research/evidence', { recursive: true });
await writeFile(
  'research/evidence/synthetic-software-check.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(JSON.stringify(report, null, 2));
