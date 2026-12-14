import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVIDENCE_SCHEMA,
  analyzeEvidence,
  compareEvidence,
  enhancementFinding,
  matchReference,
  referenceReady,
  validateEvidence,
  evidenceRows,
} from '../../src/vision/evidence-core.js';
import { EvidenceCapture } from '../../src/vision/evidence-capture.js';
import { buildEvidencePdf } from '../../src/vision/dashboard/report.js';

const hand = (x = 0.25, dy = 0) => ({
  confidence: 0.9,
  source: 'synthetic unit fixture',
  points: Array.from({ length: 21 }, (_, i) => ({
    x: x + (i % 4) * 0.01,
    y: 0.5 + dy - Math.floor(i / 4) * 0.02,
    confidence: 0.9,
  })),
});
function pose(x = 0.25, dy = 0) {
  const h = hand(x, dy);
  h.points[0] = { x, y: 0.62 + dy, confidence: 0.9 };
  h.points[5] = { x: x - 0.03, y: 0.5 + dy, confidence: 0.9 };
  h.points[9] = { x, y: 0.5 + dy, confidence: 0.9 };
  h.points[13] = { x: x + 0.02, y: 0.5 + dy, confidence: 0.9 };
  h.points[17] = { x: x + 0.04, y: 0.5 + dy, confidence: 0.9 };
  return h;
}
const cameraHands = () => [pose(0.25), pose(0.75)];
function run(frames = 3) {
  return {
    schema: EVIDENCE_SCHEMA,
    id: 'unit-check',
    metadata: {
      trialId: 'unit',
      participantId: 'synthetic',
      startedAt: '2026-10-22T00:00:00Z',
      scenario: 'stationary',
      detector: { backend: 'synthetic fixture' },
      frameSize: { width: 640, height: 480 },
      protocol: { pckThreshold: 0.05, smallPalmWidthRatio: 0.125, holdMs: 300 },
    },
    review: { independentReferenceConfirmed: true, stationaryConfirmed: false },
    frames: Array.from({ length: frames }, (_, frameId) => ({
      frameId,
      timestampMs: frameId * 100,
      rawHands: cameraHands(),
      refinedHands: cameraHands(),
      fullFrameMs: 5,
      detectorMs: 8,
      cropPasses: 2,
    })),
  };
}
function reference(h = pose()) {
  return {
    points: h.points.map((p, i) =>
      [0, 5, 9, 8, 12].includes(i) ? { x: p.x, y: p.y, visible: true } : null,
    ),
  };
}
function reviewFrame(f, hands = [reference()]) {
  f.image = 'data:image/jpeg;base64,YQ==';
  f.reference = { reviewed: true, handCount: hands.length, hands };
}

test('evidence with no references reports accuracy as unmeasured, not zero or a pass', () => {
  const r = analyzeEvidence(run());
  assert.equal(r.reviewedFrames, 0);
  assert.equal(r.results.raw.accuracy.all.detectedPCK, null);
  assert.equal(r.results.raw.outputAvailability, 1);
  assert.match(r.evidenceStatus, /not measured/);
  assert(!('passed' in r));
});
test('raw and each feature condition replay the same captured frame IDs and times', () => {
  const input = run(),
    before = structuredClone(input),
    replay = compareEvidence(input);
  assert.equal(replay.length, 3);
  assert.deepEqual(
    replay.map((f) => f.timestampMs),
    [0, 100, 200],
  );
  assert.equal(Object.keys(replay[0].variants).length, 5);
  assert.deepEqual(input, before);
});
test('missing reference-visible hands are PCK failures and mean error stays unmeasured', () => {
  const input = run();
  input.frames[1].rawHands = [];
  input.frames[1].refinedHands = [];
  reviewFrame(input.frames[1]);
  const r = analyzeEvidence(input).results;
  assert.equal(r.raw.accuracy.all.visibleReferencePoints, 5);
  assert.equal(r.raw.accuracy.all.detectedPCK, 0);
  assert.equal(r.raw.accuracy.all.detectedMeanErrorPx, null);
  assert.equal(r.raw.accuracy.all.missedPoints, 5);
});
test('held values can support output PCK but never detected PCK and expire after 300 ms', () => {
  const input = run(3);
  input.frames[1].timestampMs = 150;
  input.frames[2].timestampMs = 351;
  for (const f of input.frames.slice(1)) {
    f.rawHands = [];
    f.refinedHands = [];
    reviewFrame(f);
  }
  const report = analyzeEvidence(input),
    replay = compareEvidence(input);
  assert.equal(replay[1].variants.continuity.heldPoints, 42);
  assert.equal(replay[2].variants.continuity.heldPoints, 0);
  assert.equal(report.results.continuity.accuracy.all.detectedPCK, 0);
  assert.equal(report.results.continuity.accuracy.all.outputPCK, 0.5);
  assert.equal(report.results.continuity.accuracy.all.heldPoints, 5);
  assert(report.results.continuity.outputAvailability > report.results.raw.outputAvailability);
});
test('a visible wrong landmark lowers PCK; invisible reference points are excluded', () => {
  const input = run(1);
  input.frames[0].rawHands[0].points[8].x += 0.2;
  const ref = reference();
  ref.points[4] = { visible: false };
  reviewFrame(input.frames[0], [ref]);
  const r = analyzeEvidence(input).results.raw.accuracy.all;
  assert.equal(r.visibleReferencePoints, 5);
  assert.equal(r.detectedPCK, 0.8);
  assert(r.detectedMeanErrorPx > 0);
});
test('small-hand fingertip score reports when crop refinement improves on this recording', async () => {
  const input = run(1);
  input.metadata.scenario = 'small';
  input.frames[0].rawHands[0].points[8].x += 0.2;
  reviewFrame(input.frames[0]);
  const report = analyzeEvidence(input),
    r = report.results;
  assert.equal(r.raw.accuracy.smallTips.visibleReferencePoints, 2);
  assert.equal(r.raw.accuracy.smallTips.detectedPCK, 0.5);
  assert.equal(r.crop.accuracy.smallTips.detectedPCK, 1);
  assert.equal(r.smoothing.accuracy.smallTips.detectedPCK, 0.5);
  const pdf = await buildEvidencePdf(report).text();
  assert.match(
    pdf,
    /Measured improvement: crop refinement small-hand fingertip PCK increased by \+50\.0/,
  );
});
test('large reference palms do not enter the small-hand denominator and report why PCK is unmeasured', async () => {
  const input = run(1),
    ref = reference();
  ref.points[0].y = 0.9;
  reviewFrame(input.frames[0], [ref]);
  const report = analyzeEvidence(input),
    r = report.results.raw.accuracy.smallTips;
  assert.equal(r.visibleReferencePoints, 0);
  assert.equal(r.detectedPCK, null);
  assert.equal(report.smallHandReferenceHands, 0);
  assert(report.smallestReferencePalmWidthRatio > input.metadata.protocol.smallPalmWidthRatio);
  const pdf = await buildEvidencePdf(report).text();
  assert.match(pdf, /No reviewed reference hand met the 12\.5% small-hand cutoff/);
  assert.match(pdf, /Move hands farther from the camera/);
  assert.match(pdf, /Not assessed: crop refinement small-hand fingertip PCK could not be compared/);
});
test('enhancement findings distinguish measured gains, losses and unavailable evidence', () => {
  assert.match(
    enhancementFinding('smoothing PCK', 0.5, 0.75, '4 visible points'),
    /Measured improvement: smoothing PCK increased by \+25\.0 percentage points/,
  );
  assert.match(
    enhancementFinding('crop PCK', 0.75, 0.5),
    /No improvement on this recording: crop PCK decreased by 25\.0 percentage points/,
  );
  assert.match(
    enhancementFinding('holding PCK', null, null),
    /Not assessed: holding PCK could not be compared/,
  );
  assert.match(
    enhancementFinding('static motion', 5, 3, '10 samples', {
      lowerIsBetter: true,
      scale: 1,
      unit: 'px/frame',
      decimals: 2,
    }),
    /Measured improvement: static motion decreased by 2\.00 px\/frame/,
  );
});
test('manual palm matching is one-to-one and independent of prediction order', () => {
  const input = run(1),
    out = compareEvidence(input)[0].variants.raw.hands,
    size = input.metadata.frameSize;
  assert.deepEqual(
    matchReference([reference(), reference(pose(0.75))], [out[1], out[0]], size),
    [1, 0],
  );
  assert.deepEqual(matchReference([reference(), reference(pose(0.75))], [out[0]], size), [0, -1]);
});
test('verified empty photos count false hands instead of inventing accuracy', () => {
  const input = run(1);
  reviewFrame(input.frames[0], []);
  const r = analyzeEvidence(input).results.raw;
  assert.equal(r.extraPredictedHandsOnReviewedFrames, 2);
  assert.equal(r.accuracy.all.detectedPCK, null);
  input.review.independentReferenceConfirmed = false;
  assert.throws(() => analyzeEvidence(input), /independence declaration/);
});
test('static motion proxy needs a stationary declaration and preserves the real accuracy requirement', () => {
  const input = run(20);
  input.frames.forEach((f, i) => {
    f.timestampMs = i * 33;
    f.rawHands = [pose(0.25, i % 2 ? 0.015 : -0.015), pose(0.75)];
    f.refinedHands = structuredClone(f.rawHands);
  });
  assert.equal(analyzeEvidence(input).results.raw.staticMeanStepPx, null);
  input.review.stationaryConfirmed = true;
  const r = analyzeEvidence(input).results;
  assert(r.smoothing.staticMeanStepPx < r.raw.staticMeanStepPx);
  assert.equal(r.smoothing.accuracy.all.detectedPCK, null);
  input.metadata.scenario = 'overlap';
  assert.equal(analyzeEvidence(input).results.raw.staticMeanStepPx, null);
});
test('invalid, duplicate and unreviewable references are rejected before scoring', () => {
  const input = run();
  input.frames[1].timestampMs = 0;
  assert.throws(() => validateEvidence(input), /timestamps/);
  const bad = run(1);
  reviewFrame(bad.frames[0], [{ points: Array(21).fill(null) }]);
  assert.throws(() => validateEvidence(bad), /palm anchors/);
  const duplicate = run();
  duplicate.frames[1].frameId = 0;
  assert.throws(() => validateEvidence(duplicate), /Frame IDs/);
  assert.equal(referenceReady({ handCount: 0, hands: [] }), true);
});
test('capture excludes frames requested before a check and stops recording on finish', async () => {
  const capture = new EvidenceCapture(),
    input = run(1);
  capture.start(input.metadata, 100);
  const result = {
    raw: cameraHands(),
    enhanced: cameraHands(),
    fullFrameMs: 5,
    detectorMs: 8,
    timestampMs: 99,
  };
  capture.record(result, 10, null, null);
  assert.equal(capture.run.frames.length, 0);
  capture.record({ ...result, timestampMs: 101 }, 10, null, null);
  const saved = await capture.finish('finished early');
  capture.record({ ...result, timestampMs: 200 }, 10, null, null);
  assert.equal(saved.frames.length, 1);
  assert.equal(saved.metadata.finishReason, 'finished early');
  assert.equal(saved.frames[0].reference, undefined);
});
test('hybrid evidence stores only matching sampled YOLO frames', async () => {
  const capture = new EvidenceCapture(),
    input = run(1);
  input.metadata.scenario = 'small';
  input.metadata.detector.backend = 'YOLOv26 hand-box-assisted MediaPipe';
  capture.start(input.metadata, 100);
  const result = {
    raw: cameraHands(),
    enhanced: cameraHands(),
    fullFrameMs: 5,
    detectorMs: 25,
    boxInferenceMs: 15,
    assistedBoxes: [[0.5, 0.5, 0.2, 0.2]],
    crops: [{}],
    timestampMs: 101,
  };
  capture.record(result, 30, null, null);
  assert.equal(capture.run.frames.length, 0);

  const ticket = capture.reserve(result.timestampMs);
  capture.record(result, 30, ticket, null);
  const saved = await capture.finish();
  assert.equal(saved.frames.length, 1);
  assert.equal(saved.frames[0].boxProposals, 1);
  assert.equal(saved.frames[0].cropPasses, 1);
});
test('hybrid evidence reports box proposals separately from crop attempts and timings', async () => {
  const input = run(2);
  input.metadata.scenario = 'small';
  input.metadata.detector.backend = 'YOLOv26 hand-box-assisted MediaPipe';
  Object.assign(input.frames[0], {
    fullFrameMs: 18,
    detectorMs: 145,
    boxInferenceMs: 110,
    boxProposals: 1,
    cropPasses: 1,
  });
  Object.assign(input.frames[1], {
    fullFrameMs: 22,
    detectorMs: 22,
    boxInferenceMs: 90,
    boxProposals: 0,
    cropPasses: 0,
  });

  const report = analyzeEvidence(input);
  assert.equal(report.boxProposalCount, 1);
  assert.equal(report.boxProposalFrames, 1);
  assert.equal(report.cropPassFrames, 1);
  assert.equal(report.fullFrameP95Ms, 22);
  assert.equal(report.boxInferenceP95Ms, 110);
  assert.equal(report.cropInclusiveP95Ms, 145);
  assert.match(report.limitations.join(' '), /sampled SOP 2 frames/);

  const pdf = await buildEvidencePdf(report).text();
  assert.match(pdf, /YOLO box proposals/);
  assert.match(pdf, /YOLO box inference p95/);
  assert.match(pdf, /Legacy full-frame hand-landmark output/);
  assert.match(pdf, /Full-frame preview inference p95/);
});
test('YOLO-Pose evidence labels raw output as a within-model reference', async () => {
  const input = run(1);
  input.metadata.detector = {
    backend: 'Ultralytics hand checkpoint',
    architectureConfig: 'yolo26n-pose.yaml',
    checkpoint: 'yolov26_hand_keypoints_best.pt',
  };
  const pdf = await buildEvidencePdf(analyzeEvidence(input)).text();
  assert.match(pdf, /Within-provider reference: Hand model raw full-frame YOLOv26-Pose/);
  assert.match(pdf, /Hand model raw full-frame YOLOv26-Pose/);
});
test('pretrained box-only control reports person boxes and hand PCK as not applicable', async () => {
  const input = run(1);
  input.metadata.detector = {
    backend: 'Vanilla YOLOv26',
    checkpoint: 'yolo26n.pt',
    task: 'detect',
    keypoints: 0,
  };
  input.frames[0].rawHands = [];
  input.frames[0].refinedHands = [];
  input.frames[0].personBoxCount = 1;
  reviewFrame(input.frames[0]);

  const report = analyzeEvidence(input);
  assert.equal(report.personBoxCount, 1);
  assert.equal(report.personBoxFrames, 1);
  assert.equal(report.cropPassFrames, 0);
  assert.equal(report.results.raw.accuracy.all.visibleReferencePoints, 5);
  assert.equal(report.results.raw.accuracy.all.detectedPCK, null);
  assert.equal(report.results.raw.accuracy.all.outputPCK, null);
  assert.equal(report.results.raw.accuracy.all.missedPoints, 5);
  assert.match(report.limitations.join(' '), /Hand-keypoint PCK is not applicable/);

  const pdf = await buildEvidencePdf(report).text();
  assert.match(pdf, /Generic pretrained YOLOv26 person boxes/);
  assert.match(pdf, /Person-box detections across frames: 1/);
  assert.match(pdf, /hand-keypoint PCK is not applicable/);
  assert.match(pdf, /not an untrained\/random-weight control/);
  assert.match(pdf, /Selected inference provider: Pretrained YOLOv26 person-box detector/);
  assert.match(pdf, /not a paired comparison between models/);
  assert.match(pdf, /Hand-crop inference: Not performed by this box-only provider/);
});
test('paired capability report scores the hand model and keeps control PCK not applicable', async () => {
  const input = run(1);
  input.metadata.detector = {
    backend: 'Ultralytics hand checkpoint',
    architectureConfig: 'yolo26n-pose.yaml',
    checkpoint: 'yolov26_hand_keypoints_best.pt',
    keypoints: 21,
    modelSha256: 'hand-hash',
  };
  input.metadata.modelComparison = {
    status: 'complete',
    controlModel: {
      backend: 'Vanilla YOLOv26',
      checkpoint: 'yolo26n.pt',
      task: 'detect',
      keypoints: 0,
      modelSha256: 'control-hash',
    },
    pairedSourcePhotos: 1,
    method: 'Same saved source JPEGs',
    completedAt: '2026-10-22T00:01:00Z',
  };
  reviewFrame(input.frames[0]);
  input.frames[0].modelControl = {
    personBoxCount: 1,
    inferenceMs: 22,
    modelSha256: 'control-hash',
  };

  const report = analyzeEvidence(input),
    comparison = report.capabilityComparison,
    pdf = await buildEvidencePdf(report).text();
  assert.equal(comparison.pairedSourcePhotos, 1);
  assert.equal(comparison.controlPersonBoxCount, 1);
  assert.equal(comparison.controlHandKeypointPCK, null);
  assert.equal(comparison.targetHandInstanceRecall, 1);
  assert.equal(comparison.targetHandPCK, 1);
  assert.match(pdf, /New hand capability vs generic pretrained control/);
  assert.match(pdf, /Control hand-keypoint PCK: Not applicable/);
  assert.match(pdf, /Hand-model matched reference hands: 1 \/ 1/);
  assert.match(pdf, /not a PCK improvement delta against an incompatible control/);

  delete input.frames[0].modelControl;
  assert.throws(() => validateEvidence(input), /comparison is incomplete or inconsistent/);
});
test('CSV result rows retain model identity, denominators and missing accuracy values', () => {
  const input = run();
  input.metadata.detector = { backend: 'unit checkpoint', modelSha256: 'abc' };
  const rows = evidenceRows(analyzeEvidence(input));
  assert.equal(rows.length, 5);
  assert.equal(rows[0].checkpointSha256, 'abc');
  assert.equal(rows[0].visiblePoints, 0);
  assert.equal(rows[0].smallTipDetectedPCK, null);
  assert.equal(rows[0].boxProposals, 0);
});
