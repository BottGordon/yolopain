/** Eight paired conditions on identical full-frame/ROI predictions from infer_video.py. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DualComponentTracker } from '../src/vision/core.js';
import { summarizeFrames, toCsv } from '../src/vision/metrics.js';
const [input, out = 'research/results', expectedArg = '2'] = process.argv.slice(2);
if (!input) throw Error('Provide detector sequence JSON.');
const seq = JSON.parse(await readFile(input, 'utf8')),
  expectedHands = Number(expectedArg);
if (![0, 1, 2].includes(expectedHands)) throw Error('Expected hands must be 0, 1 or 2.');
await mkdir(out, { recursive: true });
const summaries = [];
for (const smoothing of [false, true])
  for (const roi of [false, true])
    for (const continuity of [false, true]) {
      const condition = `smooth_${+smoothing}_roi_${+roi}_hold_${+continuity}`,
        config = { smoothing, roi, continuity },
        tracker = new DualComponentTracker(config),
        base = new DualComponentTracker({ smoothing: false, continuity: false }),
        rows = [],
        coordinates = [];
      for (const f of seq.frames) {
        const a = base.update(f.raw, f.timestampMs),
          b = tracker.update(roi ? f.enhanced : f.raw, f.timestampMs);
        rows.push({
          frameId: f.frameId,
          timestampMs: f.timestampMs,
          expectedHands,
          observedPoints: b.observedPoints,
          heldPoints: b.heldPoints,
          pipelineMs: roi ? f.detectorMs : f.fullFrameMs,
        });
        coordinates.push({
          frameId: f.frameId,
          timestampMs: f.timestampMs,
          raw: a.hands,
          enhanced: b.hands,
        });
      }
      const summary = summarizeFrames(rows);
      delete summary.measuredInferenceFps;
      summaries.push({ condition, ...config, ...summary });
      await writeFile(
        join(out, condition + '.json'),
        JSON.stringify({
          metadata: {
            ...seq.metadata,
            config,
            timingNote: 'Offline computation timing only. Video timestamps are not inference FPS.',
          },
          summary,
          measurements: rows,
          coordinates,
        }),
      );
    }
await writeFile(join(out, 'condition-summary.csv'), toCsv(summaries));
console.log('Saved eight paired conditions. Evaluate accuracy against independent annotations.');
