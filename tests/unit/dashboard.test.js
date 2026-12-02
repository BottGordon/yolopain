import test from 'node:test';
import assert from 'node:assert/strict';
import {
  labelsFromFrame,
  validateLabels,
  poseText,
  datasetReadiness,
  checkImageSplits,
  parseTrainingCsv,
} from '../../src/vision/dashboard/data.js';

const frame = () => ({
  rawHands: [
    {
      points: Array.from({ length: 21 }, (_, i) => ({
        x: 0.2 + i * 0.01,
        y: 0.3 + i * 0.005,
        confidence: 0.9,
      })),
    },
  ],
});
test('training proposals remain provisional; YOLO rows preserve corrected visibility and boxes', () => {
  const hands = labelsFromFrame(frame());
  assert(hands[0].points.every((p) => p.v === 1));
  hands[0].points[8] = { x: 0.6, y: 0.5, v: 2 };
  hands[0].points[12] = { x: 0, y: 0, v: 0 };
  const row = poseText(hands).trim().split(/\s+/).map(Number);
  assert.equal(row.length, 68);
  assert.equal(row[5 + 8 * 3 + 2], 2);
  assert.equal(row[5 + 12 * 3 + 2], 0);
  assert.equal(poseText([]), '');
  hands[0].box = [0.95, 0.5, 0.3, 0.2];
  assert.throws(() => validateLabels(hands), /box/);
});
test('readiness excludes drafts and rejected photos and requires participant-level split assignments', () => {
  const hands = labelsFromFrame(frame());
  const records = [
    { participantId: 'A', sessionId: 'one', status: 'approved', hands },
    { participantId: 'A', sessionId: 'two', status: 'approved', hands },
    { participantId: 'B', status: 'approved', hands },
    { participantId: 'C', status: 'rejected', hands: [] },
    { participantId: 'D', status: 'unreviewed', hands: [] },
  ];
  assert.equal(datasetReadiness(records, { A: 'train' }).ready, false);
  const ready = datasetReadiness(records, { A: 'train', B: 'val' });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.counts, { train: 2, val: 1, test: 0, unassigned: 0 });
  assert.deepEqual(ready.participants, { train: 1, val: 1, test: 0 });
  assert.equal(datasetReadiness(records, { A: 'test', B: 'val' }).ready, false);
});
test('identical source photos cannot leak across dataset splits even with different participant IDs', async () => {
  const image = new Blob(['identical image bytes']);
  const hashes = await checkImageSplits([
    { image, split: 'train' },
    { image, split: 'train' },
  ]);
  assert.equal(hashes[0], hashes[1]);
  assert.equal(hashes[0].length, 64);
  await assert.rejects(
    checkImageSplits([
      { image, split: 'train' },
      { image, split: 'val' },
    ]),
    /same photo/,
  );
  assert.equal(
    (
      await checkImageSplits([
        { image, split: 'train' },
        { image: new Blob(['different']), split: 'val' },
      ])
    ).length,
    2,
  );
});
test('training CSV parser reads quoted Ultralytics headers and gaps without inventing epochs or metrics', () => {
  const parsed = parseTrainingCsv(
    '\uFEFF epoch, "train/pose_loss", "metrics/mAP50(P)", note\r\n1,2.4,0.1,"a,b"\r\n2,,0.2,"a"\r\n,0.1,0.9,x\r\n-1,1,0.1,x\r\n',
  );
  assert.equal(parsed.epochColumn, 'epoch');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[1]['train/pose_loss'], null);
  assert.deepEqual(parsed.columns, ['train/pose_loss', 'metrics/mAP50(P)']);
  assert.throws(() => parseTrainingCsv('accuracy,value\n1,2'), /epoch column/);
  assert.throws(() => parseTrainingCsv('epoch,loss\n1,"unfinished'), /unfinished/);
});
