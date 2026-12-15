import '../styles/evidence.css';
import { initEvidenceWorkspace } from './dashboard/evidence-workspace.js';
import { EvidenceStore } from './evidence-capture.js';
import {
  POINT_NAMES,
  METHODS,
  analyzeEvidence,
  compareEvidence,
  enhancementFinding,
  evidenceRows,
  referenceReady,
  validateEvidence,
} from './evidence-core.js';
import { toCsv } from './metrics.js';

const $ = (id) => document.getElementById(id),
  store = new EvidenceStore();
const embedded = new URLSearchParams(location.search).get('embedded') === '1';
let evidenceWorkspace = null;
let run = null,
  report = null,
  replay = [],
  checks = [],
  photos = [],
  photoIndex = 0,
  capabilityComparisonBusy = false,
  drawGeneration = 0,
  loadedPhoto = null;
const history = new Map(),
  imageCache = new Map();
const percentage = (n) => (n == null ? '—' : (n * 100).toFixed(1) + '%');
const number = (n, unit = '') => (n == null ? '—' : n.toFixed(2) + unit);
const status = (text) => {
  $('pageStatus').textContent = text;
};
function publishEmbeddedRunState(hasRun, runId = null) {
  if (embedded)
    parent.postMessage({ type: 'hoverline:evidence-run-state', hasRun, runId }, location.origin);
}
function element(tag, text, className) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (className) e.className = className;
  return e;
}
function download(value, name, type = 'application/json') {
  const link = document.createElement('a'),
    url = URL.createObjectURL(
      new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type }),
    );
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileName = () => String(run.metadata.trialId || 'sop_check').replace(/[^A-Za-z0-9_-]/g, '_');
function pair(
  parent,
  label,
  a,
  b,
  { format = percentage, counts = '', missingLabel = 'Reference points needed' } = {},
) {
  const row = element('div', null, 'pair');
  row.append(element('p', label, 'pairLabel'));
  const values = element('div', null, 'pairValues');
  values.append(element('strong', format(a)), element('span', '→'), element('strong', format(b)));
  row.append(values);
  let change = missingLabel;
  if (a != null && b != null) {
    const diff = b - a;
    change =
      format === percentage
        ? `${diff >= 0 ? '+' : ''}${(diff * 100).toFixed(1)} percentage points`
        : `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} px / frame`;
    if (diff !== 0)
      change += diff > 0 ? ' · higher on this recording' : ' · lower on this recording';
  }
  row.append(element('div', change + (counts ? ' · ' + counts : ''), 'pairFoot'));
  parent.append(row);
}
function resultState(id, text, measured = false) {
  $(id).textContent = text;
  $(id).dataset.kind = measured ? 'measured' : 'pending';
}
function supportsCapabilityComparison() {
  return (
    run?.metadata.detector?.backend === 'Ultralytics hand checkpoint' &&
    run.metadata.detector?.keypoints === 21
  );
}
function renderCapabilityComparison() {
  const section = $('capabilityControl'),
    button = $('runCapabilityControl'),
    baseline = run?.metadata.modelComparison,
    comparison = report?.capabilityComparison;
  section.hidden = !supportsCapabilityComparison();
  if (section.hidden) return;
  button.disabled = capabilityComparisonBusy || !photos.length;
  button.textContent = baseline
    ? 'Re-run generic pretrained YOLOv26 control on these photos'
    : 'Run generic pretrained YOLOv26 control on these photos';
  $('capabilityResults').replaceChildren();
  if (!baseline) {
    $('capabilityControlStatus').textContent = photos.length
      ? 'Not run yet. This saved check currently compares processing features on the hand checkpoint only.'
      : 'No saved source photos are available to pair.';
    return;
  }
  $('capabilityControlStatus').textContent =
    `Paired control complete: ${baseline.pairedSourcePhotos} saved photo(s) processed with ${baseline.controlModel.checkpoint}.`;
  if (!comparison) return;
  const control = comparison.controlModel;
  $('capabilityResults').append(
    element(
      'p',
      `CONTROL: ${control.checkpoint} returned ${comparison.controlPersonBoxCount} whole-person box(es) on ${comparison.controlPersonBoxFrames} photo(s). It has no hand-keypoint head, so hand PCK is not applicable.`,
    ),
    element(
      'p',
      `HAND MODEL: ${comparison.targetHandInstances} hand prediction(s) on ${comparison.targetHandOutputFrames}/${comparison.pairedSourcePhotos} paired photos; ${comparison.targetHandPCK == null ? 'overall PCK not measured' : 'overall hand PCK ' + percentage(comparison.targetHandPCK)}; small-hand fingertip PCK ${percentage(comparison.targetSmallHandFingertipPCK)}.`,
    ),
    element(
      'p',
      comparison.targetHandInstanceRecall == null
        ? 'Reference-hand matching is not measured until paired photos are reviewed.'
        : `On reviewed paired photos, the hand model matched ${comparison.matchedReferenceHands}/${comparison.reviewedReferenceHands} annotated hand instance(s) (${percentage(comparison.targetHandInstanceRecall)}). This is a capability/recall measure, not a PCK delta against the box-only control.`,
    ),
    element(
      'p',
      'Purpose: add 21-point palm/fingertip output for hand localization. The control provides person boxes only; the hand model’s accuracy is scored separately.',
    ),
  );
}
function renderResults() {
  if (!run) return;
  report = analyzeEvidence(run);
  const r = report.results,
    reviewCount = report.reviewedFrames,
    source = String(run.metadata.detector?.backend || 'Unknown backend');
  const architectureConfig = String(run.metadata.detector?.architectureConfig || ''),
    p2Pose = /p2/i.test(architectureConfig);
  const hybrid = source.toLowerCase().includes('hand-box-assisted'),
    vanilla = source.toLowerCase().includes('vanilla yolov26'),
    isV26Preview = !hybrid && source.toLowerCase().includes('mediapipe'),
    baselineLabel = vanilla
      ? 'Generic pretrained YOLOv26 person boxes (no hand keypoints)'
      : hybrid
        ? 'Legacy full-frame hand-landmark output'
        : isV26Preview
          ? 'Legacy raw full-frame hand-landmark output'
        : /pose/i.test(architectureConfig)
          ? `Hand model · raw full-frame YOLOv26-Pose${p2Pose ? ' with P2' : ''}`
            : 'Raw full-frame ' + source,
    displaySource = vanilla
      ? 'Generic pretrained YOLOv26 · whole-person boxes only'
      : hybrid
        ? 'Legacy hand-box-assisted landmark record'
        : isV26Preview
          ? 'Legacy non-YOLOv26 hand-landmark record'
          : `21-point hand model${p2Pose ? ' · YOLOv26 P2' : ''} · ${source}`,
    cropMethod = vanilla
      ? 'No hand-keypoint output'
      : hybrid
        ? 'Legacy hand-box-assisted crops (separate from P2)'
        : isV26Preview
          ? 'Legacy small-hand ROI upscaling comparison (separate from P2)'
          : p2Pose
            ? 'Crop refinement only (separate from model P2)'
            : 'crop refinement only';
  $('modelBadge').textContent = displaySource;
  $('modelBadge').dataset.kind = vanilla
    ? 'vanilla'
    : hybrid
      ? 'hybrid'
      : isV26Preview
        ? 'demo'
        : 'pending';
  $('frameFact').textContent = String(report.recordedFrames);
  $('photoFact').textContent = String(report.referencePhotos);
  $('reviewFact').textContent = String(reviewCount);
  $('reviewProgress').textContent = `${reviewCount} / ${report.referencePhotos} photos reviewed`;
  $('modelFact').textContent =
    (vanilla ? 'Control output: ' : 'Within-provider reference: ') +
    baselineLabel +
    ' · Runtime: ' +
    displaySource +
    (run.metadata.detector?.checkpoint ? ' · ' + run.metadata.detector.checkpoint : '') +
    (run.metadata.detector?.architectureConfig
      ? ' · ' + run.metadata.detector.architectureConfig
      : '') +
    (run.metadata.detector?.modelSha256 ? ' · SHA-256 ' + run.metadata.detector.modelSha256 : '');
  if (vanilla)
    $('modelFact').textContent +=
      ` · ${report.personBoxCount} person box(es) on ${report.personBoxFrames} frame(s); no hand keypoints`;
  for (const id of ['precisionResults', 'smallResults', 'continuityResults'])
    $(id).replaceChildren();
  resultState(
    'precisionState',
    r.raw.accuracy.all.visibleReferencePoints
      ? 'Measured on reviewed points'
      : 'Accuracy needs reference review',
    !!r.raw.accuracy.all.visibleReferencePoints,
  );
  pair(
    $('precisionResults'),
    `Palm PCK · ${baselineLabel} vs prototype smoothing`,
    r.raw.accuracy.palm.detectedPCK,
    r.smoothing.accuracy.palm.detectedPCK,
    { counts: r.raw.accuracy.palm.visibleReferencePoints + ' visible points' },
  );
  pair(
    $('precisionResults'),
    `Finger PCK · ${baselineLabel} vs prototype smoothing`,
    r.raw.accuracy.finger.detectedPCK,
    r.smoothing.accuracy.finger.detectedPCK,
    { counts: r.raw.accuracy.finger.visibleReferencePoints + ' visible points' },
  );
  $('precisionResults').append(
    element(
      'p',
      vanilla
        ? 'No hand-keypoint output from this model. Reviewed visible hand points without landmarks count as misses.'
        : 'Result: ' +
            enhancementFinding(
              'smoothing detected PCK',
              r.raw.accuracy.all.detectedPCK,
              r.smoothing.accuracy.all.detectedPCK,
              `${r.raw.accuracy.all.visibleReferencePoints} manually marked visible points`,
            ),
      'resultInterpretation',
    ),
  );
  if (r.raw.staticMeanStepPx != null && r.smoothing.staticMeanStepPx != null)
    $('precisionResults').append(
      element(
        'p',
        'Result: ' +
          enhancementFinding(
            'smoothing static point motion',
            r.raw.staticMeanStepPx,
            r.smoothing.staticMeanStepPx,
            `${r.smoothing.staticStepSamples} consecutive point steps`,
            { lowerIsBetter: true, scale: 1, unit: 'px/frame', decimals: 2 },
          ),
        'resultInterpretation',
      ),
    );
  if (run.metadata.scenario === 'stationary')
    pair(
      $('precisionResults'),
      `Static point motion · ${baselineLabel} vs prototype smoothing`,
      r.raw.staticMeanStepPx,
      r.smoothing.staticMeanStepPx,
      {
        format: (n) => number(n, ' px'),
        missingLabel: run.review?.stationaryConfirmed
          ? 'Consecutive detected points needed'
          : 'Confirm stationary hands below',
        counts: run.review?.stationaryConfirmed ? 'stationary task declared' : '',
      },
    );
  else
    $('precisionResults').append(
      element(
        'p',
        'Use the palm/finger localization scenario to measure static point motion.',
        'pairFoot',
      ),
    );
  resultState(
    'smallState',
    r.raw.accuracy.smallTips.visibleReferencePoints
      ? 'Measured small-hand reference tips'
      : 'Small-hand reference tips needed',
    !!r.raw.accuracy.smallTips.visibleReferencePoints,
  );
  pair(
    $('smallResults'),
    'Small-hand fingertip PCK · ' + baselineLabel + ' vs ' + cropMethod,
    r.raw.accuracy.smallTips.detectedPCK,
    r.crop.accuracy.smallTips.detectedPCK,
    { counts: r.raw.accuracy.smallTips.visibleReferencePoints + ' visible small-hand tips' },
  );
  $('smallResults').append(
    element(
      'p',
      vanilla
        ? 'Not applicable: this box-only detector has no fingertip landmarks for crop refinement.'
        : 'Result: ' +
            enhancementFinding(
              'crop refinement small-hand fingertip PCK',
              r.raw.accuracy.smallTips.detectedPCK,
              r.crop.accuracy.smallTips.detectedPCK,
              `${r.raw.accuracy.smallTips.visibleReferencePoints} reviewed small-hand fingertip points`,
            ),
      'resultInterpretation',
    ),
  );
  $('smallResults').append(
    element(
      'p',
      `${vanilla ? 'No hand crops run for this box-only provider. ' : `${report.cropPassFrames} / ${report.recordedFrames} frames attempted an extra crop. `}${
        report.metadata.detector?.backend?.toLowerCase().includes('hand-box-assisted')
          ? `${report.boxProposalCount} YOLO box proposal(s) across ${report.boxProposalFrames} frame(s); sampled SOP2 frames only. YOLO box inference p95: ${number(report.boxInferenceP95Ms, ' ms')}. `
          : ''
      }${vanilla ? 'Pretrained YOLOv26 detection' : isV26Preview || hybrid ? 'Legacy full-frame inference' : 'Full-frame YOLOv26-Pose'} p95: ${number(report.fullFrameP95Ms, ' ms')}${vanilla ? '.' : `; crop-inclusive p95: ${number(report.cropInclusiveP95Ms, ' ms')}.`}`,
      'pairFoot',
    ),
  );
  const hadGap = r.raw.outputAvailability < 1;
  resultState(
    'continuityState',
    hadGap ? 'Detection gaps captured' : 'No baseline gap captured',
    hadGap,
  );
  pair(
    $('continuityResults'),
    `Output availability · ${baselineLabel} vs prototype holding`,
    r.raw.outputAvailability,
    r.continuity.outputAvailability,
    { counts: 'declared two-hand task; this is not accuracy' },
  );
  pair(
    $('continuityResults'),
    `Visible-point output PCK · ${baselineLabel} vs prototype holding`,
    r.raw.accuracy.all.outputPCK,
    r.continuity.accuracy.all.outputPCK,
    { counts: r.raw.accuracy.all.visibleReferencePoints + ' marked visible points' },
  );
  $('continuityResults').append(
    element(
      'p',
      vanilla
        ? 'No hand landmarks were available to hold; person-box detections are not hand-coordinate output.'
        : 'Result: ' +
            enhancementFinding(
              'holding output availability',
              r.raw.outputAvailability,
              r.continuity.outputAvailability,
              'declared two-hand task',
            ),
      'resultInterpretation',
    ),
    element(
      'p',
      vanilla
        ? 'Holding cannot improve hand PCK for this detector because it produces no hand landmarks.'
        : 'Result: ' +
            enhancementFinding(
              'holding visible-point output PCK',
              r.raw.accuracy.all.outputPCK,
              r.continuity.accuracy.all.outputPCK,
              `${r.raw.accuracy.all.visibleReferencePoints} manually marked visible points`,
            ),
      'resultInterpretation',
    ),
  );
  $('continuityResults').append(
    element(
      'p',
      `Holding condition: ${percentage(r.continuity.detectedAvailability)} detected + ${percentage(r.continuity.heldAvailability)} held. Longest missing-hand span: ${number(r.raw.longestMissingHandSpanMs, ' ms')} → ${number(r.continuity.longestMissingHandSpanMs, ' ms')}.`,
      'pairFoot',
    ),
  );
  $('conditionRows').replaceChildren();
  for (const [method, title] of Object.entries(METHODS)) {
    const result = r[method],
      accuracy = result.accuracy.all,
      tr = element('tr');
    for (const text of [
      title,
      String(accuracy.visibleReferencePoints),
      percentage(accuracy.detectedPCK),
      percentage(accuracy.outputPCK),
      number(accuracy.detectedMeanErrorPx, ' px'),
      percentage(result.detectedAvailability),
      percentage(result.heldAvailability),
    ])
      tr.append(element('td', text));
    $('conditionRows').append(tr);
  }
  $('timingSummary').textContent =
    `Captured interval: ${number(report.elapsedMs / 1000, ' s')}. Processed camera throughput: ${number(report.throughputFps, ' frames/s')}. These timings include the extra crop workload during the evidence check; they are not a measurement of camera-to-display response delay.`;
  $('referenceSummary').textContent =
    `Accuracy denominator: ${r.raw.accuracy.all.visibleReferencePoints} manually marked visible points in ${reviewCount} reviewed photos. Extra predicted hands on reviewed photos (baseline / combined): ${r.raw.extraPredictedHandsOnReviewedFrames} / ${r.combined.extraPredictedHandsOnReviewedFrames}. Reference independence declared: ${report.reviewDeclaration ? 'yes' : 'not yet'}. No automatic SOP pass/fail verdict.`;
  $('metricLimits').replaceChildren(...report.limitations.map((text) => element('li', text)));
  renderCapabilityComparison();
  evidenceWorkspace?.update(run, report);
}
function photoReference() {
  const f = photos[photoIndex];
  if (!f) return null;
  if (!f.reference)
    f.reference = {
      reviewed: false,
      handCount: 2,
      hands: [{ points: Array(21).fill(null) }, { points: Array(21).fill(null) }],
    };
  return f.reference;
}
function beforeEdit() {
  const f = photos[photoIndex],
    ref = photoReference();
  const wasReviewed = ref.reviewed;
  const entries = history.get(f.frameId) || [];
  entries.push(structuredClone(ref));
  if (entries.length > 30) entries.shift();
  history.set(f.frameId, entries);
  ref.reviewed = false;
  $('predictionOverlay').value = 'none';
  $('predictionOverlay').disabled = true;
  if (wasReviewed) {
    renderResults();
    updatePhotoChoices();
  }
  $('referenceStatus').textContent =
    'Reference edited. Save this photo to include it in accuracy measurements.';
}
async function paintPhoto() {
  const f = photos[photoIndex],
    generation = ++drawGeneration,
    canvas = $('reviewPhoto'),
    ctx = canvas.getContext('2d');
  canvas.dataset.ready = 'false';
  loadedPhoto = null;
  if (!f) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  if (!imageCache.has(f.frameId))
    imageCache.set(
      f.frameId,
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(Error('Source photo cannot be decoded.'));
        image.src = f.image;
      }),
    );
  try {
    const image = await imageCache.get(f.frameId);
    if (generation !== drawGeneration) return;
    if (
      image.naturalWidth !== run.metadata.frameSize.width ||
      image.naturalHeight !== run.metadata.frameSize.height
    )
      throw Error('Photo dimensions do not match recorded detector coordinates.');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    ctx.drawImage(image, 0, 0);
    const scale = canvas.width / 640;
    const mode = $('predictionOverlay').value;
    if (f.reference?.reviewed && mode !== 'none') {
      const output = replay.find((row) => row.frameId === f.frameId)?.variants[mode];
      for (const hand of output?.hands || [])
        for (const p of hand.points) {
          if (!p) continue;
          ctx.fillStyle = p.state === 'held' ? '#ff9d53' : '#70f9db';
          ctx.beginPath();
          ctx.arc(p.x * canvas.width, p.y * canvas.height, 4 * scale, 0, 2 * Math.PI);
          ctx.fill();
        }
    }
    (f.reference?.hands || []).forEach((hand, h) =>
      hand.points.forEach((p, i) => {
        if (!p?.visible) return;
        ctx.strokeStyle = '#ffd18a';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.arc(p.x * canvas.width, p.y * canvas.height, 7 * scale, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = '#ffd18a';
        ctx.font = `${11 * scale}px sans-serif`;
        ctx.fillText(
          `${h ? 'B' : 'A'}${i}`,
          p.x * canvas.width + 9 * scale,
          p.y * canvas.height - 5 * scale,
        );
      }),
    );
    loadedPhoto = f.frameId;
    canvas.dataset.ready = 'true';
  } catch (error) {
    $('referenceStatus').textContent = error.message;
  }
}
function updateAnnotationState() {
  const f = photos[photoIndex],
    ref = photoReference();
  const enabled = !!f;
  for (const id of [
    'referenceHandCount',
    'referenceHand',
    'referencePoint',
    'markInvisible',
    'undoPoint',
    'saveReference',
  ])
    $(id).disabled = !enabled;
  if (!enabled) {
    $('predictionOverlay').value = 'none';
    $('predictionOverlay').disabled = true;
    $('pointInstruction').textContent =
      'This check has no source photos. Record another check to measure accuracy.';
    return;
  }
  $('referenceHandCount').value = String(ref.handCount);
  if (Number($('referenceHand').value) >= ref.handCount) $('referenceHand').value = '0';
  $('referenceHand').options[1].disabled = ref.handCount < 2;
  for (const id of ['referenceHand', 'referencePoint', 'markInvisible'])
    $(id).disabled = !ref.handCount;
  const visible = ref.hands.reduce((sum, h) => sum + h.points.filter((p) => p?.visible).length, 0);
  $('annotationCount').textContent =
    `${visible} visible reference points · ${ref.handCount} declared hands`;
  $('pointInstruction').textContent = ref.handCount
    ? `Click ${POINT_NAMES[Number($('referencePoint').value)]} on Hand ${Number($('referenceHand').value) ? 'B' : 'A'}.`
    : 'Check the photo contains no hands, then save it as an empty-image reference.';
  $('predictionOverlay').disabled = !ref.reviewed;
  $('saveReference').disabled = !referenceReady(ref) || !$('independentReference').checked;
  $('previousPhoto').disabled = photoIndex === 0;
  $('nextPhoto').disabled = photoIndex === photos.length - 1;
}
function updatePhotoChoices() {
  $('sourcePhoto').replaceChildren(
    ...photos.map((f, i) => {
      const option = element(
        'option',
        `${i + 1} · ${((f.timestampMs - run.frames[0].timestampMs) / 1000).toFixed(2)}s${f.reference?.reviewed ? ' · reviewed' : ''}`,
      );
      option.value = String(i);
      return option;
    }),
  );
  $('sourcePhoto').value = String(photoIndex);
}
function showPhoto(index) {
  if (!photos.length) {
    $('sourcePhoto').replaceChildren();
    updateAnnotationState();
    void paintPhoto();
    return;
  }
  photoIndex = Math.max(0, Math.min(index, photos.length - 1));
  $('referenceHand').value = '0';
  $('referencePoint').value = '0';
  $('predictionOverlay').value = 'none';
  updatePhotoChoices();
  updateAnnotationState();
  void paintPhoto();
  $('referenceStatus').textContent = photos[photoIndex].reference?.reviewed
    ? 'Reviewed photo. You may reveal a prediction overlay to inspect the comparison.'
    : 'Place reference points from the photo. Predictions are hidden.';
}
function advancePoint() {
  const quick = [0, 5, 9, 8, 12],
    at = quick.indexOf(Number($('referencePoint').value));
  if (at >= 0 && at < quick.length - 1) $('referencePoint').value = String(quick[at + 1]);
  else if (at === quick.length - 1) {
    $('referencePoint').value = '0';
    if (photoReference().handCount === 2)
      $('referenceHand').value = String(1 - Number($('referenceHand').value));
  }
  updateAnnotationState();
  void paintPhoto();
}
$('reviewPhoto').addEventListener('pointerdown', (event) => {
  if (
    !run ||
    !photos[photoIndex] ||
    loadedPhoto !== photos[photoIndex].frameId ||
    !photoReference().handCount
  )
    return;
  const rect = $('reviewPhoto').getBoundingClientRect(),
    x = (event.clientX - rect.left) / rect.width,
    y = (event.clientY - rect.top) / rect.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return;
  beforeEdit();
  photoReference().hands[Number($('referenceHand').value)].points[
    Number($('referencePoint').value)
  ] = { x, y, visible: true };
  advancePoint();
});
$('markInvisible').onclick = () => {
  if (!photoReference()?.handCount) return;
  beforeEdit();
  photoReference().hands[Number($('referenceHand').value)].points[
    Number($('referencePoint').value)
  ] = { visible: false };
  advancePoint();
};
$('undoPoint').onclick = () => {
  const f = photos[photoIndex],
    old = history.get(f?.frameId)?.pop();
  if (!old) return;
  f.reference = { ...old, reviewed: false };
  $('predictionOverlay').value = 'none';
  renderResults();
  updatePhotoChoices();
  updateAnnotationState();
  void paintPhoto();
  $('referenceStatus').textContent = 'Last reference edit undone. Save this photo when ready.';
};
$('referenceHandCount').onchange = () => {
  const n = Number($('referenceHandCount').value);
  beforeEdit();
  const ref = photoReference();
  ref.handCount = n;
  ref.hands = Array.from({ length: n }, (_, i) => ref.hands[i] || { points: Array(21).fill(null) });
  updateAnnotationState();
  void paintPhoto();
};
for (const id of ['referenceHand', 'referencePoint']) $(id).onchange = updateAnnotationState;
$('sourcePhoto').onchange = () => showPhoto(Number($('sourcePhoto').value));
$('previousPhoto').onclick = () => showPhoto(photoIndex - 1);
$('nextPhoto').onclick = () => showPhoto(photoIndex + 1);
$('predictionOverlay').onchange = () => void paintPhoto();
async function persistRun() {
  await store.put(run);
  const index = checks.findIndex((check) => check.id === run.id);
  if (index >= 0) checks[index] = structuredClone(run);
}
$('runCapabilityControl').onclick = async () => {
  if (!run || capabilityComparisonBusy || !supportsCapabilityComparison()) return;
  const sourcePhotos = run.frames.filter((frame) => frame.image);
  if (!sourcePhotos.length) {
    $('capabilityControlStatus').textContent = 'No saved source photos are available to pair.';
    return;
  }
  capabilityComparisonBusy = true;
  renderCapabilityComparison();
  $('capabilityControlStatus').textContent = 'Checking the local pretrained YOLOv26 control…';
  try {
    const statusResponse = await fetch('http://127.0.0.1:8000/status', {
      signal: AbortSignal.timeout(10000),
    });
    if (!statusResponse.ok) throw Error('Could not check the local YOLOv26 helper.');
    const helperStatus = await statusResponse.json();
    if (!helperStatus.vanillaReady || !helperStatus.vanillaModel)
      throw Error(
        helperStatus.vanillaError ||
          'The pretrained YOLOv26 control is not loaded. Restart the helper and retry.',
      );
    if (
      helperStatus.vanillaModel.backend !== 'Vanilla YOLOv26' ||
      helperStatus.vanillaModel.keypoints !== 0 ||
      helperStatus.vanillaModel.task !== 'detect' ||
      typeof helperStatus.vanillaModel.modelSha256 !== 'string'
    )
      throw Error('The local control is not the expected person-box-only YOLOv26 detector.');
    const outputs = [];
    for (let index = 0; index < sourcePhotos.length; index++) {
      $('capabilityControlStatus').textContent =
        `Comparing the same saved photos: ${index + 1}/${sourcePhotos.length}…`;
      const photoResponse = await fetch(sourcePhotos[index].image);
      if (!photoResponse.ok) throw Error('Could not read a saved source photo.');
      const photo = await photoResponse.blob(),
        response = await fetch('http://127.0.0.1:8000/infer-vanilla', {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: photo,
          signal: AbortSignal.timeout(30000),
        });
      if (!response.ok)
        throw Error(
          'Control inference failed on photo ' + (index + 1) + ': ' + (await response.text()),
        );
      const result = await response.json();
      if (
        result.backend !== helperStatus.vanillaModel.backend ||
        !Array.isArray(result.personBoxes) ||
        !Number.isFinite(result.fullFrameMs) ||
        result.fullFrameMs < 0
      )
        throw Error(
          'The control returned an invalid person-box result on photo ' + (index + 1) + '.',
        );
      outputs.push({
        frameId: sourcePhotos[index].frameId,
        personBoxCount: result.personBoxes.length,
        inferenceMs: result.fullFrameMs,
        modelSha256: helperStatus.vanillaModel.modelSha256,
      });
    }
    const oldComparison = run.metadata.modelComparison,
      oldFrameResults = sourcePhotos.map((frame) => frame.modelControl);
    for (let index = 0; index < outputs.length; index++)
      sourcePhotos[index].modelControl = outputs[index];
    run.metadata.modelComparison = {
      status: 'complete',
      controlModel: structuredClone(helperStatus.vanillaModel),
      pairedSourcePhotos: outputs.length,
      method:
        'The exact saved source JPEGs were evaluated by both the hand checkpoint and the person-box-only control.',
      completedAt: new Date().toISOString(),
    };
    try {
      await persistRun();
    } catch (error) {
      run.metadata.modelComparison = oldComparison;
      sourcePhotos.forEach((frame, index) => {
        if (oldFrameResults[index]) frame.modelControl = oldFrameResults[index];
        else delete frame.modelControl;
      });
      throw error;
    }
    renderResults();
    updatePhotoChoices();
    $('capabilityControlStatus').textContent =
      `Paired comparison saved: ${outputs.length}/${sourcePhotos.length} exact source photos. The control has no hand-keypoint head; its hand PCK is not applicable.`;
  } catch (error) {
    $('capabilityControlStatus').textContent =
      'Control comparison failed; no new paired results were saved: ' + error.message;
  } finally {
    capabilityComparisonBusy = false;
    renderCapabilityComparison();
  }
};
$('saveReference').onclick = async () => {
  const ref = photoReference();
  if (!ref || !referenceReady(ref) || !$('independentReference').checked) return;
  ref.reviewed = true;
  ref.reviewedAt = new Date().toISOString();
  run.review.independentReferenceConfirmed = true;
  run.review.stationaryConfirmed =
    run.metadata.scenario === 'stationary' && $('stationaryConfirmed').checked;
  try {
    await persistRun();
    renderResults();
    updatePhotoChoices();
    updateAnnotationState();
    $('referenceStatus').textContent =
      'Reference saved. Accuracy results now use these marked points. You may inspect the prediction overlay.';
  } catch (error) {
    ref.reviewed = false;
    $('referenceStatus').textContent = 'Save failed: ' + error.message;
    updateAnnotationState();
  }
};
for (const id of ['independentReference', 'stationaryConfirmed'])
  $(id).onchange = async () => {
    if (!run) return;
    run.review.independentReferenceConfirmed = $('independentReference').checked;
    run.review.stationaryConfirmed =
      run.metadata.scenario === 'stationary' && $('stationaryConfirmed').checked;
    if (!$('independentReference').checked)
      for (const f of run.frames) if (f.reference) f.reference.reviewed = false;
    try {
      await persistRun();
      renderResults();
      updatePhotoChoices();
      updateAnnotationState();
      void paintPhoto();
    } catch (error) {
      status('Could not save review setting: ' + error.message);
    }
  };
function openRun(value) {
  run = validateEvidence(structuredClone(value));
  run.review ||= { independentReferenceConfirmed: false, stationaryConfirmed: false };
  photos = run.frames.filter((f) => f.image);
  replay = compareEvidence(run);
  history.clear();
  imageCache.clear();
  $('emptyState').hidden = true;
  $('evidenceWorkspace').hidden = false;
  for (const id of ['exportCheck', 'exportReport', 'exportCsv']) $(id).disabled = false;
  $('savedCheck').value = run.id;
  $('independentReference').checked = run.review.independentReferenceConfirmed === true;
  $('stationaryConfirmed').checked = run.review.stationaryConfirmed === true;
  $('stationaryOption').hidden = run.metadata.scenario !== 'stationary';
  renderResults();
  showPhoto(0);
  publishEmbeddedRunState(true, run.id);
  status(
    `${run.metadata.trialId} · ${run.metadata.participantId} · ${run.metadata.scenario} scenario. These are measurements on this check; no SOP is automatically declared resolved.`,
  );
}
async function refreshChecks(selectedId) {
  checks = await store.list();
  $('savedCheck').replaceChildren(element('option', 'Choose a recording'));
  $('savedCheck').firstElementChild.value = '';
  for (const check of checks) {
    const option = element(
      'option',
      `${check.metadata.trialId} · ${check.metadata.scenario} · ${new Date(check.metadata.startedAt).toLocaleString()}`,
    );
    option.value = check.id;
    $('savedCheck').append(option);
  }
  const selected = checks.find((c) => c.id === selectedId) || (!selectedId ? checks[0] : null);
  if (selected) openRun(selected);
  else {
    publishEmbeddedRunState(false);
    status(
      selectedId
        ? 'Requested check was not found in this browser. Import its downloaded JSON.'
        : 'Record a check in the game camera panel, then return here.',
    );
  }
}
$('savedCheck').onchange = () => {
  const selected = checks.find((c) => c.id === $('savedCheck').value);
  if (selected) openRun(selected);
};
$('importCheck').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 40 * 1024 * 1024) throw Error('Choose a check smaller than 40 MB.');
    const imported = validateEvidence(JSON.parse(await file.text()));
    await store.put(imported);
    await refreshChecks(imported.id);
  } catch (error) {
    status('Could not import check: ' + error.message);
  } finally {
    event.target.value = '';
  }
};
$('exportCheck').onclick = () => download(run, fileName() + '_sop_check_reviewed.json');
$('exportReport').onclick = () => download(analyzeEvidence(run), fileName() + '_sop_report.json');
$('exportCsv').onclick = () =>
  download(toCsv(evidenceRows(analyzeEvidence(run))), fileName() + '_sop_results.csv', 'text/csv');
$('clearReferences').onclick = async () => {
  if (
    !run ||
    !confirm(
      'Clear the manual reference points for this check? Download a copy first if you need to keep them.',
    )
  )
    return;
  for (const f of run.frames) delete f.reference;
  run.review = { independentReferenceConfirmed: false, stationaryConfirmed: false };
  try {
    await persistRun();
    openRun(run);
  } catch (error) {
    status(error.message);
  }
};
$('deleteCheck').onclick = async () => {
  if (
    !run ||
    !confirm(
      'Delete this saved check and its source photos from this browser? Download it first if needed.',
    )
  )
    return;
  await store.remove(run.id);
  run = null;
  report = null;
  evidenceWorkspace?.update(null, null);
  $('evidenceWorkspace').hidden = true;
  $('emptyState').hidden = false;
  for (const id of ['exportCheck', 'exportReport', 'exportCsv']) $(id).disabled = true;
  await refreshChecks();
};
POINT_NAMES.forEach((name, i) => {
  const option = element('option', `${i} · ${name}`);
  option.value = String(i);
  $('referencePoint').append(option);
});
evidenceWorkspace = initEvidenceWorkspace({
  getRun: () => run,
  report: () => analyzeEvidence(run),
  replay: () => replay,
  photo: () => photos[photoIndex],
  showPhoto: (frameId) => showPhoto(photos.findIndex((f) => f.frameId === frameId)),
  checks: () => checks,
  open: (id) => refreshChecks(id),
  refresh: () => refreshChecks(run?.id),
});
void refreshChecks(new URLSearchParams(location.search).get('trial')).catch((error) =>
  status('Evidence storage could not be opened: ' + error.message),
);
