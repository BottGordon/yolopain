import { DualComponentTracker, PALM_INDICES, distance } from './core.js';
import { mean, percentile } from './metrics.js';

export const EVIDENCE_SCHEMA = 'hoverline.sop-evidence.v1';
export const POINT_NAMES = [
  'Wrist',
  'Thumb base',
  'Thumb knuckle',
  'Thumb joint',
  'Thumb tip',
  'Index knuckle',
  'Index middle joint',
  'Index end joint',
  'Index tip',
  'Middle knuckle',
  'Middle middle joint',
  'Middle end joint',
  'Middle tip',
  'Ring knuckle',
  'Ring middle joint',
  'Ring end joint',
  'Ring tip',
  'Little knuckle',
  'Little middle joint',
  'Little end joint',
  'Little tip',
];
export const METHODS = {
  raw: 'Raw selected provider',
  smoothing: 'Prototype · smoothing only',
  crop: 'Prototype · crop refinement only',
  continuity: 'Prototype · bounded holding only',
  combined: 'All three processing features',
};
const PALM = new Set(PALM_INDICES),
  TIPS = new Set([4, 8, 12, 16, 20]);
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const pointOK = (p) =>
  p && finite(p.x) && finite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
const configs = {
  raw: { smoothing: false, continuity: false },
  smoothing: { smoothing: true, continuity: false },
  crop: { smoothing: false, continuity: false },
  continuity: { smoothing: false, continuity: true },
  combined: { smoothing: true, continuity: true },
};

export function validateEvidence(run) {
  if (run?.schema !== EVIDENCE_SCHEMA) throw Error('Choose a Hoverline SOP evidence JSON file.');
  if (
    typeof run.id !== 'string' ||
    !run.id ||
    run.id.length > 128 ||
    typeof run.metadata?.startedAt !== 'string' ||
    typeof run.metadata.trialId !== 'string' ||
    typeof run.metadata.participantId !== 'string'
  )
    throw Error('Missing check identity or recording metadata.');
  const size = run.metadata?.frameSize;
  if (
    !finite(size?.width) ||
    !finite(size?.height) ||
    size.width < 1 ||
    size.height < 1 ||
    size.width > 3840 ||
    size.height > 2160
  )
    throw Error('Invalid camera frame dimensions.');
  if (!Array.isArray(run.frames) || !run.frames.length || run.frames.length > 600)
    throw Error('A check needs 1–600 recorded frames.');
  if (!['stationary', 'small', 'overlap'].includes(run.metadata.scenario))
    throw Error('Unknown test scenario.');
  const p = run.metadata.protocol;
  if (!p || p.pckThreshold !== 0.05 || p.smallPalmWidthRatio !== 0.125 || p.holdMs !== 300)
    throw Error('Unsupported evidence protocol.');
  const modelComparison = run.metadata.modelComparison;
  if (modelComparison) {
    const sourcePhotos = run.frames.filter((frame) => frame.image);
    if (
      modelComparison.status !== 'complete' ||
      modelComparison.controlModel?.backend !== 'Vanilla YOLOv26' ||
      modelComparison.controlModel?.task !== 'detect' ||
      modelComparison.controlModel?.keypoints !== 0 ||
      typeof modelComparison.controlModel?.modelSha256 !== 'string' ||
      !Number.isSafeInteger(modelComparison.pairedSourcePhotos) ||
      modelComparison.pairedSourcePhotos !== sourcePhotos.length ||
      sourcePhotos.some(
        (frame) =>
          !frame.modelControl ||
          frame.modelControl.modelSha256 !== modelComparison.controlModel.modelSha256,
      )
    )
      throw Error('The saved model-capability comparison is incomplete or inconsistent.');
  }
  let last = -Infinity;
  const ids = new Set();
  for (const f of run.frames) {
    if (
      !Number.isSafeInteger(f.frameId) ||
      f.frameId < 0 ||
      ids.has(f.frameId) ||
      !finite(f.timestampMs) ||
      f.timestampMs < 0 ||
      f.timestampMs <= last
    )
      throw Error('Frame IDs and timestamps must be unique and in order.');
    ids.add(f.frameId);
    last = f.timestampMs;
    for (const key of ['rawHands', 'refinedHands']) {
      if (!Array.isArray(f[key]) || f[key].length > 2)
        throw Error('Invalid recorded hand predictions.');
      for (const hand of f[key]) {
        if (!Array.isArray(hand.points) || hand.points.length !== 21)
          throw Error('Each predicted hand needs 21 landmark slots.');
        for (const pt of hand.points)
          if (
            pt &&
            (!finite(pt.x) || !finite(pt.y) || (pt.confidence != null && !finite(pt.confidence)))
          )
            throw Error('Invalid predicted coordinates.');
      }
    }
    if (!finite(f.fullFrameMs) || f.fullFrameMs < 0 || !finite(f.detectorMs) || f.detectorMs < 0)
      throw Error('Invalid detector timing.');
    if (
      (f.boxInferenceMs != null && (!finite(f.boxInferenceMs) || f.boxInferenceMs < 0)) ||
      (f.boxProposals != null && (!Number.isSafeInteger(f.boxProposals) || f.boxProposals < 0)) ||
      (f.personBoxCount != null &&
        (!Number.isSafeInteger(f.personBoxCount) || f.personBoxCount < 0)) ||
      (f.modelControl != null &&
        (!Number.isSafeInteger(f.modelControl.personBoxCount) ||
          f.modelControl.personBoxCount < 0 ||
          !finite(f.modelControl.inferenceMs) ||
          f.modelControl.inferenceMs < 0 ||
          typeof f.modelControl.modelSha256 !== 'string'))
    )
      throw Error('Invalid hybrid detector measurements.');
    if (
      f.image != null &&
      (typeof f.image !== 'string' ||
        !f.image.startsWith('data:image/jpeg;base64,') ||
        f.image.length > 1500000)
    )
      throw Error('Invalid reference photograph.');
    if (f.reference) {
      const ref = f.reference;
      if (
        !Array.isArray(ref.hands) ||
        ref.hands.length > 2 ||
        ![0, 1, 2].includes(ref.handCount) ||
        typeof ref.reviewed !== 'boolean'
      )
        throw Error('Invalid manual reference.');
      for (const h of ref.hands) {
        if (!Array.isArray(h.points) || h.points.length !== 21)
          throw Error('Each reference hand needs 21 landmark slots.');
        for (const pt of h.points)
          if (pt && (typeof pt.visible !== 'boolean' || (pt.visible && !pointOK(pt))))
            throw Error('Invalid reference landmark.');
      }
      if (ref.reviewed && (!f.image || !referenceReady(ref)))
        throw Error(
          'A reviewed frame needs its source photo, all declared hands, two palm anchors and a finger point per hand.',
        );
      if (ref.reviewed && run.review?.independentReferenceConfirmed !== true)
        throw Error('Reviewed reference points need an explicit independence declaration.');
    }
  }
  return run;
}

export function referenceReady(ref) {
  return (
    ref.hands.length === ref.handCount &&
    ref.hands.every(
      (h) =>
        PALM_INDICES.filter((i) => h.points[i]?.visible && pointOK(h.points[i])).length >= 2 &&
        PALM_INDICES.some((i) =>
          PALM_INDICES.some(
            (j) =>
              h.points[i]?.visible &&
              h.points[j]?.visible &&
              distance(h.points[i], h.points[j]) > 0,
          ),
        ) &&
        h.points.some((p, i) => !PALM.has(i) && p?.visible && pointOK(p)),
    )
  );
}

function refGeometry(hand, size) {
  const anchors = PALM_INDICES.map((i) => hand.points[i]).filter((p) => p?.visible && pointOK(p));
  const center = { x: mean(anchors.map((p) => p.x)), y: mean(anchors.map((p) => p.y)) };
  const scale = Math.max(
    0,
    ...anchors.flatMap((p) =>
      anchors.map((q) => Math.hypot((p.x - q.x) * size.width, (p.y - q.y) * size.height)),
    ),
  );
  return { center, scale };
}

// Match to independently marked palms for this photo. No detector ID is assumed
// correct after an overlap, and one prediction cannot satisfy two reference hands.
export function matchReference(hands, predictions, size) {
  let best = { cost: Infinity, indices: [] };
  function search(i, used, cost, indices) {
    if (i === hands.length) {
      if (cost < best.cost) best = { cost, indices };
      return;
    }
    search(i + 1, used, cost + 0.35, [...indices, -1]);
    const target = refGeometry(hands[i], size).center;
    predictions.forEach((h, j) => {
      const d = distance(target, h.palm);
      if (used.has(j) || d > 0.35) return;
      search(i + 1, new Set([...used, j]), cost + d, [...indices, j]);
    });
  }
  search(0, new Set(), 0, []);
  return best.indices;
}

export function compareEvidence(run) {
  validateEvidence(run);
  const trackers = Object.fromEntries(
    Object.entries(configs).map(([k, c]) => [
      k,
      new DualComponentTracker({
        ...c,
        holdMs: 300,
        palmTauMs: 70,
        fingerTauMs: 40,
        confidence: 0.5,
      }),
    ]),
  );
  return run.frames.map((f) => ({
    frameId: f.frameId,
    timestampMs: f.timestampMs,
    variants: Object.fromEntries(
      Object.entries(trackers).map(([k, t]) => [
        k,
        t.update(['crop', 'combined'].includes(k) ? f.refinedHands : f.rawHands, f.timestampMs),
      ]),
    ),
  }));
}

const group = () => ({
  visible: 0,
  detected: 0,
  held: 0,
  correctDetected: 0,
  correctOutput: 0,
  errors: [],
});
function add(g, p, reference, scale, size, threshold) {
  g.visible++;
  if (!p) return;
  const e = Math.hypot((p.x - reference.x) * size.width, (p.y - reference.y) * size.height);
  if (p.state === 'held') g.held++;
  else {
    g.detected++;
    g.errors.push(e);
  }
  if (e <= scale * threshold) {
    g.correctOutput++;
    if (p.state !== 'held') g.correctDetected++;
  }
}
function summarizeGroup(g) {
  return {
    visibleReferencePoints: g.visible,
    detectedPoints: g.detected,
    heldPoints: g.held,
    missedPoints: g.visible - g.detected - g.held,
    detectedPCK: g.visible ? g.correctDetected / g.visible : null,
    outputPCK: g.visible ? g.correctOutput / g.visible : null,
    detectedMeanErrorPx: mean(g.errors),
  };
}

export function enhancementFinding(
  name,
  baseline,
  enhanced,
  sampleDescription = '',
  { lowerIsBetter = false, scale = 100, unit = 'percentage points', decimals = 1 } = {},
) {
  const sample = sampleDescription ? ` (${sampleDescription})` : '';
  if (baseline == null || enhanced == null)
    return `Not assessed: ${name} could not be compared because required reference measurements are unavailable${sample}. No conclusion about this enhancement can be drawn from this recording.`;
  const change = Number(((enhanced - baseline) * scale).toFixed(decimals));
  if (change === 0)
    return `No measured improvement: ${name} was unchanged${sample} on this recording.`;
  const direction = change > 0 ? 'increased' : 'decreased',
    amount = `${Math.abs(change).toFixed(decimals)} ${unit}`,
    improved = lowerIsBetter ? change < 0 : change > 0;
  if (improved)
    return `Measured improvement: ${name} ${direction} by ${change > 0 ? '+' : ''}${amount}${sample} on this recording. This is evidence for this recording only, not proof of general effectiveness.`;
  return `No improvement on this recording: ${name} ${direction} by ${amount}${sample}.`;
}

function capabilityComparison(run, replay, results) {
  const comparison = run.metadata.modelComparison;
  if (!comparison) return null;
  const predictionsByFrame = new Map(
      replay.map((frame) => [frame.frameId, frame.variants.raw.hands]),
    ),
    pairedFrames = run.frames.filter((frame) => frame.image && frame.modelControl);
  let predictedHandInstances = 0,
    handOutputFrames = 0,
    reviewedReferenceHands = 0,
    matchedReferenceHands = 0;
  for (const frame of pairedFrames) {
    const predictions = predictionsByFrame.get(frame.frameId) || [];
    predictedHandInstances += predictions.length;
    if (predictions.length) handOutputFrames++;
    if (!frame.reference?.reviewed) continue;
    reviewedReferenceHands += frame.reference.hands.length;
    matchedReferenceHands += matchReference(
      frame.reference.hands,
      predictions,
      run.metadata.frameSize,
    ).filter((index) => index >= 0).length;
  }
  const reviewedPairedFrames = pairedFrames.filter((frame) => frame.reference?.reviewed);
  return {
    controlModel: comparison.controlModel,
    pairedSourcePhotos: pairedFrames.length,
    reviewedPairedPhotos: reviewedPairedFrames.length,
    controlPersonBoxCount: pairedFrames.reduce(
      (sum, frame) => sum + frame.modelControl.personBoxCount,
      0,
    ),
    controlPersonBoxFrames: pairedFrames.filter((frame) => frame.modelControl.personBoxCount > 0)
      .length,
    controlInferenceP95Ms: percentile(
      pairedFrames.map((frame) => frame.modelControl.inferenceMs),
      0.95,
    ),
    controlHandKeypointPCK: null,
    targetHandOutputFrames: handOutputFrames,
    targetHandInstances: predictedHandInstances,
    reviewedReferenceHands,
    matchedReferenceHands,
    targetHandInstanceRecall: reviewedReferenceHands
      ? matchedReferenceHands / reviewedReferenceHands
      : null,
    targetHandPCK: results.raw.accuracy.all.detectedPCK,
    targetSmallHandFingertipPCK: results.raw.accuracy.smallTips.detectedPCK,
  };
}

export function analyzeEvidence(run) {
  const replay = compareEvidence(run),
    size = run.metadata.frameSize,
    reviewed = run.frames.filter((f) => f.reference?.reviewed),
    smallHandRatios = reviewed
      .flatMap((f) => f.reference.hands.map((hand) => refGeometry(hand, size).scale / size.width))
      .filter((ratio) => ratio > 0),
    smallHandReferenceHands = smallHandRatios.filter(
      (ratio) => ratio <= run.metadata.protocol.smallPalmWidthRatio,
    ).length,
    isTemporaryPreviewProvider = String(run.metadata.detector?.backend || '')
      .toLowerCase()
      .includes('mediapipe'),
    isVanilla = String(run.metadata.detector?.backend || '')
      .toLowerCase()
      .includes('vanilla yolov26'),
    isP2Pose = /p2/i.test(String(run.metadata.detector?.architectureConfig || '')),
    results = {};
  for (const method of Object.keys(METHODS)) {
    const groups = Object.fromEntries(
      ['all', 'palm', 'finger', 'tips', 'smallTips'].map((k) => [k, group()]),
    );
    let extraPredictedHands = 0,
      observed = 0,
      held = 0,
      missingSpan = 0,
      longestMissingSpanMs = 0;
    const steps = [],
      previous = new Map();
    replay.forEach((f, index) => {
      const output = f.variants[method],
        source = run.frames[index];
      observed += output.observedPoints;
      held += output.heldPoints;
      const span = index + 1 < replay.length ? replay[index + 1].timestampMs - f.timestampMs : 0;
      if (output.hands.length < 2) {
        missingSpan += span;
        longestMissingSpanMs = Math.max(longestMissingSpanMs, missingSpan);
      } else missingSpan = 0;
      for (const hand of output.hands)
        hand.points.forEach((p, i) => {
          const key = hand.id + ':' + i,
            old = previous.get(key);
          if (!p || p.state !== 'detected') {
            previous.delete(key);
            return;
          }
          if (old?.index === index - 1)
            steps.push(Math.hypot((p.x - old.x) * size.width, (p.y - old.y) * size.height));
          previous.set(key, { ...p, index });
        });
      const ref = source.reference;
      if (!ref?.reviewed) return;
      const matched = matchReference(ref.hands, output.hands, size);
      extraPredictedHands += output.hands.length - matched.filter((j) => j >= 0).length;
      ref.hands.forEach((hand, j) => {
        const { scale } = refGeometry(hand, size),
          prediction = output.hands[matched[j]];
        if (scale <= 0) return;
        const small = scale / size.width <= run.metadata.protocol.smallPalmWidthRatio;
        hand.points.forEach((p, i) => {
          if (!p?.visible) return;
          const predicted = prediction?.points[i];
          for (const key of [
            'all',
            PALM.has(i) ? 'palm' : 'finger',
            ...(TIPS.has(i) ? ['tips'] : []),
            ...(TIPS.has(i) && small ? ['smallTips'] : []),
          ])
            add(groups[key], predicted, p, scale, size, run.metadata.protocol.pckThreshold);
        });
      });
    });
    const denominator = run.frames.length * 42;
    const accuracy = Object.fromEntries(
      Object.entries(groups).map(([k, g]) => [k, summarizeGroup(g)]),
    );
    if (isVanilla) {
      for (const summary of Object.values(accuracy)) {
        summary.detectedPCK = null;
        summary.outputPCK = null;
        summary.detectedMeanErrorPx = null;
      }
    }
    results[method] = {
      accuracy,
      extraPredictedHandsOnReviewedFrames: extraPredictedHands,
      detectedAvailability: observed / denominator,
      heldAvailability: held / denominator,
      outputAvailability: (observed + held) / denominator,
      longestMissingHandSpanMs: longestMissingSpanMs,
      staticMeanStepPx:
        run.metadata.scenario === 'stationary' && run.review?.stationaryConfirmed
          ? mean(steps)
          : null,
      staticStepSamples:
        run.metadata.scenario === 'stationary' && run.review?.stationaryConfirmed
          ? steps.length
          : 0,
    };
  }
  const capability = capabilityComparison(run, replay, results);
  return {
    schema: 'hoverline.sop-report.v1',
    id: run.id,
    metadata: run.metadata,
    evidenceStatus: reviewed.length
      ? 'Measurements on reviewed frames; no automatic SOP verdict'
      : 'Reference review needed; accuracy not measured',
    reviewDeclaration: run.review?.independentReferenceConfirmed === true,
    recordedFrames: run.frames.length,
    referencePhotos: run.frames.filter((f) => f.image).length,
    reviewedFrames: reviewed.length,
    smallHandReferenceHands,
    smallestReferencePalmWidthRatio: smallHandRatios.length ? Math.min(...smallHandRatios) : null,
    elapsedMs: run.frames.at(-1).timestampMs - run.frames[0].timestampMs,
    throughputFps:
      run.frames.length > 1
        ? ((run.frames.length - 1) * 1000) /
          (run.frames.at(-1).timestampMs - run.frames[0].timestampMs)
        : null,
    fullFrameP95Ms: percentile(
      run.frames.map((f) => f.fullFrameMs),
      0.95,
    ),
    boxInferenceP95Ms: percentile(
      run.frames.filter((f) => finite(f.boxInferenceMs)).map((f) => f.boxInferenceMs),
      0.95,
    ),
    cropInclusiveP95Ms: percentile(
      run.frames.map((f) => f.detectorMs),
      0.95,
    ),
    boxProposalCount: run.frames.reduce((sum, f) => sum + (f.boxProposals || 0), 0),
    boxProposalFrames: run.frames.filter((f) => f.boxProposals > 0).length,
    personBoxCount: run.frames.reduce((sum, f) => sum + (f.personBoxCount || 0), 0),
    personBoxFrames: run.frames.filter((f) => f.personBoxCount > 0).length,
    cropPassFrames: isVanilla ? 0 : run.frames.filter((f) => f.cropPasses > 0).length,
    capabilityComparison: capability,
    results,
    limitations: [
      'One recording is descriptive evidence, not proof that an SOP is resolved for all users or conditions.',
      isP2Pose
        ? 'The selected hand-pose checkpoint declares a P2 architecture. This recording does not isolate P2’s contribution without a matched standard YOLOv26-Pose hand-model control. Smoothing, crop refinement and holding are separate prototype controls; the proposed weighted coordinate loss and occlusion-training changes are not implemented.'
        : 'Smoothing, crop refinement and holding are prototype controls; they are not the paper’s proposed SOP interventions. Weighted coordinate loss, stride-4 P2, and occlusion-training changes are not implemented.',
      ...(!isVanilla
        ? [
            isP2Pose
              ? 'Small-hand ROI refinement requires an initial full-frame hand detection; it cannot recover a hand missed in that pass. It is separate from the selected model’s P2 architecture.'
              : 'Small-hand ROI refinement requires an initial full-frame hand detection; it cannot recover a hand missed in that pass and is not the YOLO P2 path.',
          ]
        : []),
      'YOLOv26 claims require the actual trained hand checkpoint, verified model provenance and matched tests.',
      ...(isTemporaryPreviewProvider
        ? [
            'This historical run used a legacy non-YOLOv26 landmark provider; its measurements are not trained YOLOv26 results.',
            'This historical provider used VIDEO mode with temporal tracking and does not match the chapter’s frame-independent YOLO inference protocol.',
          ]
        : []),
      ...(isVanilla
        ? [
            'The generic COCO-pretrained YOLOv26 detector returns whole-person boxes, not hand/fingertip landmarks. Hand-keypoint PCK is not applicable because this model has no keypoint head; person boxes are reported separately and are not hand detections.',
          ]
        : []),
      'References are manually placed with predictions hidden. Independence and exclusion from training are reviewer declarations, not automatically verified.',
      'Only manually marked visible points are scored. Hidden finger locations are unknown; held estimates are never counted as new detections.',
      'PCK uses 5% of the maximum distance between marked palm anchors. Missing visible points count as failures. Mean error excludes misses.',
      'Small-hand subset: marked palm-anchor span at most 12.5% of frame width. Confirm the operational definition before formal tests.',
      'Static step is a movement proxy only after the reviewer confirms stationary hands; it is not localization accuracy.',
      ...(isVanilla
        ? [
            'This box-only provider performs no hand-crop inference. End-to-end response delay and downstream command correctness need separate tests.',
          ]
        : [
            'Full-frame and crop-inclusive timings are measured in order on the same image; crop runs have extra computational cost. End-to-end response delay, identity switches and command correctness need additional tests.',
          ]),
      ...(String(run.metadata.detector?.backend || '')
        .toLowerCase()
        .includes('hand-box-assisted')
        ? [
            'YOLO box proposals and box-inference timings are recorded only for sampled SOP 2 frames. A proposal is not proof of correct localization; crop passes are not successful landmark detections.',
          ]
        : []),
      'Output availability uses the declared two-hand task, not reference recall. Longest missing span is bounded by captured sample timestamps.',
    ],
  };
}

export function evidenceRows(report) {
  return Object.keys(METHODS).map((method) => {
    const r = report.results[method],
      capability = report.capabilityComparison;
    return {
      trialId: report.metadata.trialId,
      participantId: report.metadata.participantId,
      scenario: report.metadata.scenario,
      backend: report.metadata.detector?.backend || 'unknown',
      checkpointSha256: report.metadata.detector?.modelSha256 || '',
      capabilityControlBackend: capability?.controlModel.backend || '',
      capabilityControlCheckpointSha256: capability?.controlModel.modelSha256 || '',
      pairedSourcePhotos: capability?.pairedSourcePhotos || 0,
      controlPersonBoxes: capability?.controlPersonBoxCount || 0,
      controlPersonBoxFrames: capability?.controlPersonBoxFrames || 0,
      controlHandKeypointPCK: capability?.controlHandKeypointPCK ?? null,
      targetHandInstanceRecall: capability?.targetHandInstanceRecall ?? null,
      targetHandPCK: capability?.targetHandPCK ?? null,
      targetSmallHandFingertipPCK: capability?.targetSmallHandFingertipPCK ?? null,
      boxProposals: report.boxProposalCount,
      boxProposalFrames: report.boxProposalFrames,
      personBoxes: report.personBoxCount,
      personBoxFrames: report.personBoxFrames,
      method,
      frames: report.recordedFrames,
      reviewedFrames: report.reviewedFrames,
      visiblePoints: r.accuracy.all.visibleReferencePoints,
      palmDetectedPCK: r.accuracy.palm.detectedPCK,
      fingerDetectedPCK: r.accuracy.finger.detectedPCK,
      smallTipDetectedPCK: r.accuracy.smallTips.detectedPCK,
      allOutputPCK: r.accuracy.all.outputPCK,
      detectedMeanErrorPx: r.accuracy.all.detectedMeanErrorPx,
      detectedAvailability: r.detectedAvailability,
      heldAvailability: r.heldAvailability,
      outputAvailability: r.outputAvailability,
      longestMissingHandSpanMs: r.longestMissingHandSpanMs,
      staticMeanStepPx: r.staticMeanStepPx,
      fullFrameP95Ms: report.fullFrameP95Ms,
      cropInclusiveP95Ms: report.cropInclusiveP95Ms,
      independentReferenceDeclared: report.reviewDeclaration,
    };
  });
}
