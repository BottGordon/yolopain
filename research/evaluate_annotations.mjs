/** node research/evaluate_annotations.mjs trial.json reference.json
 * Reference: {frames:[{frameId,hands:[{id,rawId?,enhancedId?,points:[{x,y,visible},null,...]}]}]}
 * Normalized reference x/y; manually match IDs separately after occlusion.
 */
import { readFile } from 'node:fs/promises';
const [a, b] = process.argv.slice(2);
if (!a || !b) throw Error('Provide trial and independent reference JSON.');
const trial = JSON.parse(await readFile(a, 'utf8')),
  ref = JSON.parse(await readFile(b, 'utf8')),
  { width, height } = trial.metadata.frameSize,
  threshold = 0.05,
  results = {};
for (const variant of ['raw', 'enhanced']) {
  let visible = 0,
    detected = 0,
    held = 0,
    correctDetected = 0,
    correctOutput = 0;
  const errors = [];
  for (const frame of ref.frames) {
    const prediction = trial.coordinates.find((f) => f.frameId === frame.frameId);
    for (const hand of frame.hands) {
      const h = prediction?.[variant]?.find((h) => h.id === (hand[variant + 'Id'] ?? hand.id)),
        anchors = [0, 5, 9, 13, 17].map((i) => hand.points[i]).filter((p) => p?.visible);
      if (anchors.length < 2) throw Error('Reference needs at least two visible palm anchors.');
      const scale = Math.max(
        ...anchors.flatMap((p) =>
          anchors.map((q) => Math.hypot((p.x - q.x) * width, (p.y - q.y) * height)),
        ),
      );
      if (scale <= 0) throw Error('Reference palm scale must be positive.');
      hand.points.forEach((point, i) => {
        if (!point?.visible) return;
        visible++;
        const p = h?.points[i];
        if (!p) return;
        const e = Math.hypot((p.x - point.x) * width, (p.y - point.y) * height);
        if (p.state === 'held') held++;
        else {
          detected++;
          errors.push(e);
        }
        if (e / scale <= threshold) {
          correctOutput++;
          if (p.state !== 'held') correctDetected++;
        }
      });
    }
  }
  results[variant] = {
    visibleReferencePoints: visible,
    detectedPoints: detected,
    heldPoints: held,
    detectedOnlyPCK: visible ? correctDetected / visible : null,
    outputPCKIncludingHeld: visible ? correctOutput / visible : null,
    detectedMeanPixelError: errors.length
      ? errors.reduce((a, b) => a + b, 0) / errors.length
      : null,
    note: 'Missing reference-visible points count as PCK failures. Mean error excludes misses and must be read with coverage.',
  };
}
console.log(
  JSON.stringify(
    {
      threshold,
      normalization: 'Maximum pairwise distance of reference-visible palm anchors in pixels',
      results,
    },
    null,
    2,
  ),
);
