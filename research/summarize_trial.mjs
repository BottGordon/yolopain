import { readFile } from 'node:fs/promises';
import { mean, percentile, summarizeFrames } from '../src/vision/metrics.js';
const [file, ...flags] = process.argv.slice(2);
if (!file) throw Error('Provide coordinate JSON.');
const trial = JSON.parse(await readFile(file, 'utf8')),
  size = trial.metadata.frameSize,
  motion = {};
for (const variant of ['raw', 'enhanced']) {
  const steps = [],
    previous = new Map();
  for (const f of trial.coordinates)
    for (const hand of f[variant])
      hand.points.forEach((p, i) => {
        const key = hand.id + ':' + i,
          prev = previous.get(key);
        if (!p || p.state !== 'detected') {
          previous.delete(key);
          return;
        }
        if (prev && prev.frameId === f.frameId - 1)
          steps.push(Math.hypot((p.x - prev.x) * size.width, (p.y - prev.y) * size.height));
        previous.set(key, { ...p, frameId: f.frameId });
      });
  motion[variant] = {
    meanObservedFrameStepPixels: mean(steps),
    p95ObservedFrameStepPixels: percentile(steps, 0.95),
    interpretation: flags.includes('--static')
      ? 'Stationary-task movement proxy; verify hands were still.'
      : 'Includes real movement; do not label this jitter.',
  };
}
const summary = summarizeFrames(trial.measurements);
if (trial.metadata.timingNote) delete summary.measuredInferenceFps;
console.log(
  JSON.stringify(
    {
      metadata: trial.metadata,
      summary,
      motion,
      warning: 'No independent truth, accuracy or mAP is computed here.',
    },
    null,
    2,
  ),
);
