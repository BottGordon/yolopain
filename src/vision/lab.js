import '../styles/research.css';
import { DualComponentTracker, HandControls, HandPointer, calibrationHands } from './core.js';
import { summarizeFrames, toCsv } from './metrics.js';
import { GameplayCollector } from './training-data.js';
import { EvidenceCapture, EvidenceStore } from './evidence-capture.js';
import { initResearchDashboard } from './dashboard/main.js';
let dashboard = null;
const $ = (id) => document.getElementById(id),
  channel = new BroadcastChannel('hoverline-gesture-v1');
const baseline = new DualComponentTracker({ smoothing: false, continuity: false }),
  controls = new HandControls(),
  handPointer = new HandPointer();
const evidence = new EvidenceCapture(),
  evidenceStore = new EvidenceStore();
let evidenceTimer = null,
  evidenceSaving = false,
  latestEvidence = null,
  pendingEvidence = null;
let enhanced = new DualComponentTracker(),
  stream,
  running = false,
  busy = false,
  armed = false,
  calibrated = false,
  soloStart = null,
  soloTimer = null,
  starting = false,
  pendingRace = null,
  pendingSample = null,
  calibrationRevision = 0,
  calibrationMetadata = null,
  visionTimer = null,
  cameraGeneration = 0;
let lastResult = { hands: [] },
  lastVideo = -1,
  frameId = 0,
  comparisonEnabled = false,
  comparisonBusy = false,
  comparisonLastRequest = 0,
  comparisonSequence = 0,
  recent = [],
  rows = [],
  coordinates = [],
  recording = false,
  metadata = null,
  detectorMetadata = {};
document.addEventListener('hoverline:model-comparison', (event) => {
  comparisonEnabled = event.detail?.enabled === true;
  if (!comparisonEnabled) comparisonLastRequest = 0;
});
const edges = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];
const notice = (s) => ($('notice').textContent = s);
const collector = new GameplayCollector((data) => {
  const sessions = [...data.sessions.values()];
  const frames = sessions.reduce((n, s) => n + s.frameCount, 0);
  const size = sessions.reduce((n, s) => n + s.bytes, 0) / 1024 / 1024;
  const state =
    data.error ||
    (!data.enabled
      ? 'Collection OFF'
      : evidence.active
        ? 'Evidence check · training capture suspended'
        : !running
          ? 'Camera off'
          : data.phase === 'racing'
            ? '● Collecting gameplay'
            : 'Waiting for racing');
  $('dataStatus').textContent =
    `${state} · ${frames} images saved · ${sessions.length} race sessions · ${size.toFixed(1)} MB`;
  $('collectionBadge').textContent = `${state} · ${frames} images saved`;
  $('exportDataset').disabled = $('clearDataset').disabled = !frames || data.exporting;
  $('participant').disabled =
    !!pendingRace || (!!data.current && !['menu', 'results', 'replay'].includes(data.phase));
  dashboard?.sync();
});
try {
  $('participant').value =
    localStorage.getItem('hoverline:participant') || 'P-' + crypto.randomUUID().slice(0, 8);
} catch {
  $('participant').value = 'P-' + crypto.randomUUID().slice(0, 8);
}
$('participant').onchange = () => {
  $('participant').value =
    $('participant')
      .value.replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 40) || 'P-' + crypto.randomUUID().slice(0, 8);
  try {
    localStorage.setItem('hoverline:participant', $('participant').value);
  } catch {}
};
$('participant').onchange();
const calibrationProgress = (text) => {
  if (pendingRace) $('calibrationProgress').textContent = text;
};
const config = () => ({
  smoothing: $('smooth').checked,
  roi: $('roi').checked,
  continuity: $('continuity').checked,
  holdMs: 300,
  palmTauMs: 70,
  fingerTauMs: 40,
  confidence: 0.5,
});
function updateSopIndicators(out, result) {
  const c = config(),
    crops = result?.crops?.length || 0,
    p2PoseActive = running && /p2/i.test(String(detectorMetadata.architectureConfig || '')),
    cropActive = c.roi || evidence.active;
  $('sop1State').textContent = !running
    ? 'Camera off'
    : c.smoothing
      ? 'ON'
      : 'OFF';
  $('sop2State').textContent = cropActive
    ? running
      ? `ON - ${crops} crop passes`
      : 'ON - camera off'
    : 'OFF for live controls';
  $('sop2Detail').textContent = evidence.active
    ? `Paired full-frame and 640x640 crop-refined outputs: ${crops} pass(es) on this frame. The crop comparison is separate from ${p2PoseActive ? 'the active P2 model' : 'a P2 model'}.`
    : c.roi
      ? `Upscaled crops refine already-detected small hands. This adds inference time and is separate from ${p2PoseActive ? 'the active P2 model' : 'a P2 model'}.`
      : 'Enable the optional small-hand ROI upscaling comparison for live controls.';
  $('sop3State').textContent = !running
    ? 'Camera off'
    : !c.continuity
      ? 'OFF'
      : out?.heldPoints
        ? `${out.heldPoints} HELD`
        : 'ON - 0 held';
  $('sop3State').dataset.held = String(!!out?.heldPoints);
  $('evidenceBackend').textContent = running
    ? p2PoseActive
      ? 'Trained YOLOv26-Pose with P2'
      : 'Trained YOLOv26-Pose'
    : '';
  $('evidenceBackend').hidden = !$('evidenceBackend').textContent;
}
const evidenceInstructions = {
  stationary:
    'Keep both hands visible and steady so visible palm and finger reference points can be reviewed. Measurements describe the selected runtime provider.',
  small:
    'Keep your fingertips visible and slowly move both hands farther away. Small-hand measurements use the hand size in the reviewed photo, not an assumed distance.',
  overlap:
    'Briefly overlap fingers, then return them to view for review. Hidden landmarks are not inferred; score occluded points only when reliable reference coordinates are available.',
};
function showEvidenceDownload(run) {
  latestEvidence = run;
  $('evidenceDownload').disabled = false;
  $('evidenceOpen').href = './evidence.html?trial=' + encodeURIComponent(run.id);
}
async function finishEvidence(reason = 'completed') {
  if (!evidence.active || evidenceSaving) return;
  evidenceSaving = true;
  clearInterval(evidenceTimer);
  evidenceTimer = null;
  $('evidenceFinish').disabled = $('evidenceStart').disabled = true;
  $('evidenceStatus').textContent = 'Preparing source photos and paired measurements…';
  try {
    const run = await evidence.finish(reason);
    showEvidenceDownload(run);
    await evidenceStore.put(run);
    dashboard?.evidenceSaved(run);
    $('evidenceStatus').textContent =
      `Check saved · ${run.frames.length} frames · ${run.frames.filter((f) => f.image).length} source photos. Open SOP evidence to review accuracy. No SOP verdict yet.`;
  } catch (error) {
    $('evidenceStatus').textContent =
      'Could not save check: ' +
      error.message +
      (latestEvidence ? ' Download the check JSON to keep a copy.' : '');
  } finally {
    evidenceSaving = false;
    $('evidenceStart').disabled = !running;
    $('evidenceScenario').disabled = false;
    collector.notify();
    updateSopIndicators();
  }
}
$('evidenceStart').onclick = async () => {
  if (!running || evidence.active || evidenceSaving) return;
  $('evidenceStart').disabled = true;
  try {
    if ((await evidenceStore.list()).length >= 20)
      throw Error(
        'Twenty checks are saved. Export and delete an older check in SOP evidence before recording more.',
      );
    if (!running) return;
    evidence.start({
      trialId: $('trial').value || 'sop_check',
      participantId: $('participant').value,
      scenario: $('evidenceScenario').value,
      detector: structuredClone(detectorMetadata),
      liveConfig: config(),
      frameSize: { width: $('video').videoWidth, height: $('video').videoHeight },
      userAgent: navigator.userAgent,
      gamePhase: collector.phase,
    });
    collector.notify();
    $('evidenceScenario').disabled = true;
    $('evidenceFinish').disabled = false;
    const update = () => {
      const seconds = Math.max(
        0,
        Math.ceil((10000 - performance.now() + evidence.startedAt) / 1000),
      );
      const sampleLabel = 'paired frames';
      $('evidenceStatus').textContent =
        `Recording · ${seconds}s remaining · ${evidence.run.frames.length} ${sampleLabel}`;
      if (!seconds) void finishEvidence();
    };
    update();
    evidenceTimer = setInterval(update, 250);
  } catch (error) {
    $('evidenceStatus').textContent = 'Could not start check: ' + error.message;
    $('evidenceStart').disabled = !running;
  }
};
$('evidenceFinish').onclick = () => void finishEvidence('finished early');
$('evidenceScenario').onchange = () => {
  $('evidenceInstruction').textContent = evidenceInstructions[$('evidenceScenario').value];
};
$('evidenceDownload').onclick = () => {
  if (latestEvidence)
    save(
      JSON.stringify(latestEvidence),
      `${latestEvidence.metadata.trialId.replace(/[^A-Za-z0-9_-]/g, '_')}_sop_check.json`,
      'application/json',
    );
};
evidenceStore
  .list()
  .then((checks) => {
    if (checks[0] && !latestEvidence) {
      showEvidenceDownload(checks[0]);
      $('evidenceStatus').textContent =
        'A saved check is available. Open SOP evidence to review it.';
    }
  })
  .catch((error) => {
    $('evidenceStatus').textContent = 'Evidence storage unavailable: ' + error.message;
  });
function cancelSoloStart() {
  clearInterval(soloTimer);
  soloTimer = null;
  soloStart = null;
  $('soloStart').disabled = !running;
  $('soloStart').textContent = 'Start hand driving (5s)';
  $('retryCalibration').disabled = false;
}
function disarm() {
  cancelSoloStart();
  armed = false;
  channel.postMessage({ type: 'control', enabled: false, timestamp: Date.now() });
  $('arm').disabled = !calibrated;
  $('controlStatus').textContent = 'Disarmed';
}
function finishCalibration() {
  calibrated = true;
  armed = true;
  calibrationMetadata = {
    completedAt: new Date().toISOString(),
    neutralAngle: controls.neutralAngle,
    revision: ++calibrationRevision,
    mode: pendingRace?.mode || 'manual',
  };
  controls.rightActionReady = false;
  cancelSoloStart();
  $('arm').disabled = true;
  $('controlStatus').textContent = 'Armed · hand controls ON';
  notice(
    'Hand controls ON. Tilt to steer; left-hand pinch to drift and right-hand pinch for the pilot ability.',
  );
  if (!pendingRace) return;
  const request = pendingRace;
  pendingRace = null;
  $('raceCalibration').hidden = true;
  if (request.mode !== 'resume')
    collector.begin({
      id: request.raceId || request.requestId,
      participantId: $('participant').value,
      race: request.context,
      detector: structuredClone(detectorMetadata),
      settings: config(),
      frameSize: { width: $('video').videoWidth, height: $('video').videoHeight },
      calibration: structuredClone(calibrationMetadata),
    });
  $('gameFrame').contentWindow.postMessage(
    { type: 'hoverline:calibration-complete', requestId: request.requestId },
    location.origin,
  );
}
function updateRecovery(now) {
  const state = soloStart;
  const fresh =
    !document.hidden &&
    Number.isFinite(lastResult.timestampMs) &&
    lastResult.timestampMs >= state.startedAt &&
    now - lastResult.timestampMs <= 350;
  const hands = fresh ? calibrationHands(lastResult) : null;
  if (!hands || (state.resumeAt && !controls.isTrackingFresh(lastResult))) {
    state.stableSince = state.signature = state.resumeAt = null;
    calibrated = armed = false;
    controls.reset();
    $('calibrationTitle').textContent = 'Tracking lost · race paused';
    calibrationProgress('Show BOTH hands, apart and level, to recalibrate');
    $('controlStatus').textContent = 'Paused · waiting for two fresh hands';
    return;
  }
  if (!state.resumeAt) {
    const signature = hands.map((h) => h.id).join(',');
    if (signature !== state.signature) {
      state.signature = signature;
      state.stableSince = now;
    }
    calibrationProgress('Both hands detected · hold them level');
    if (now - state.stableSince < 500 || !controls.calibrate(lastResult)) return;
    calibrated = armed = true;
    state.resumeAt = now + 5000;
    $('calibrationTitle').textContent = 'Calibration complete';
    $('calibrationHelp').textContent =
      'Keep both hands visible. Your race will resume after the countdown.';
  }
  const seconds = Math.max(0, Math.ceil((state.resumeAt - now) / 1000));
  calibrationProgress(`Resuming in ${seconds}…`);
  $('controlStatus').textContent = `Calibrated · race resumes in ${seconds}s`;
  $('soloStart').textContent = `Resuming in ${seconds}s…`;
  if (seconds === 0) finishCalibration();
}
function updateSoloStart() {
  if (!soloStart) return;
  const now = performance.now();
  if (soloStart.mode === 'resume') {
    if (now >= soloStart.expiresAt) {
      disarm();
      calibrationProgress('Still paused. Click Try calibration again when both hands are ready.');
    } else updateRecovery(now);
    return;
  }
  if (now < soloStart.readyAt) {
    const seconds = Math.ceil((soloStart.readyAt - now) / 1000);
    $('soloStart').textContent = `Starting in ${seconds}s…`;
    $('controlStatus').textContent = `Raise BOTH hands, apart and level. Starting in ${seconds}s…`;
    calibrationProgress(`Raise both hands · ${seconds}`);
    return;
  }
  if (now >= soloStart.expiresAt) {
    disarm();
    notice('Setup timed out. Click Start hand driving again and show both hands clearly.');
    calibrationProgress('Both hands were not detected. Click Try calibration again.');
    return;
  }
  $('soloStart').textContent = 'Looking for both hands…';
  $('controlStatus').textContent =
    'Waiting for TWO hands. Keep your palms facing the camera, apart and level.';
  calibrationProgress('Waiting for TWO hands · palms apart and level');
  // Never calibrate from a held, old, pre-countdown or background frame.
  if (
    document.hidden ||
    !Number.isFinite(lastResult.timestampMs) ||
    lastResult.timestampMs < soloStart.readyAt ||
    now - lastResult.timestampMs > 350 ||
    !controls.calibrate(lastResult)
  )
    return;
  finishCalibration();
}
function beginSoloStart() {
  if (!running) return;
  disarm();
  controls.reset();
  calibrated = false;
  $('arm').disabled = true;
  const now = performance.now();
  soloStart = {
    mode: pendingRace?.mode || 'start',
    startedAt: now,
    readyAt: now + 5000,
    expiresAt: now + (pendingRace?.mode === 'resume' ? 60000 : 20000),
    stableSince: null,
    signature: null,
    resumeAt: null,
  };
  $('soloStart').disabled = true;
  $('retryCalibration').disabled = true;
  notice(
    pendingRace?.mode === 'resume'
      ? 'Race paused. Show both hands to recalibrate, then keep them visible through the five-second resume countdown.'
      : 'Raise both hands now. After the countdown, calibration and hand controls start automatically.',
  );
  updateSoloStart();
  soloTimer = setInterval(updateSoloStart, 100);
}
function reset() {
  if (evidence.active) void finishEvidence('settings changed');
  baseline.reset();
  enhanced = new DualComponentTracker(config());
  disarm();
  controls.reset();
  calibrated = false;
  $('arm').disabled = true;
}
function draw(canvas, hands, background, pointColor, boxes = []) {
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (background) ctx.drawImage($('video'), 0, 0, w, h);
  ctx.strokeStyle = '#61ddf3';
  ctx.lineWidth = 2;
  for (const [cx, cy, bw, bh] of boxes)
    ctx.strokeRect((cx - bw / 2) * w, (cy - bh / 2) * h, bw * w, bh * h);
  for (const hand of hands) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#829dbb';
    for (const [a, b] of edges) {
      const p = hand.points[a],
        q = hand.points[b];
      if (!p || !q) continue;
      ctx.beginPath();
      ctx.moveTo(p.x * w, p.y * h);
      ctx.lineTo(q.x * w, q.y * h);
      ctx.stroke();
    }
    for (const p of hand.points) {
      if (!p) continue;
      ctx.fillStyle = p.state === 'held' ? '#ffbf64' : pointColor;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = hand.palm.state === 'held' ? '#ffbf64' : '#7ef1c4';
    ctx.beginPath();
    ctx.arc(hand.palm.x * w, hand.palm.y * h, 10, 0, Math.PI * 2);
    ctx.stroke();
  }
}
function accept(result) {
  if (!running) {
    busy = false;
    return;
  }
  const useRefined = $('roi').checked;
  const raw = baseline.update(result.raw, result.timestampMs),
    out = enhanced.update(useRefined ? result.enhanced : result.raw, result.timestampMs);
  lastResult = out;
  const pointerActive = dashboard?.handPointerActive() === true;
  dashboard?.updateHandPointer(handPointer.update(out, pointerActive), pointerActive);
  const pipelineMs = performance.now() - result.timestampMs;
  const evidenceTicket =
    pendingEvidence?.timestampMs === result.timestampMs ? pendingEvidence.ticket : null;
  evidence.record(result, pipelineMs, evidenceTicket, pendingEvidence?.image);
  pendingEvidence = null;
  let command = controls.read(out, armed);
  if (armed && pipelineMs > 350)
    command = {
      ...command,
      steer: 0,
      throttle: 0,
      brake: 1,
      drift: false,
      turbo: false,
      ability: false,
      trackingValid: false,
      status: 'processing too slow · braking',
    };
  channel.postMessage({ type: 'control', ...command, timestamp: Date.now(), frameId });
  dashboard?.updateHandControl(command);
  if (!soloStart)
    $('controlStatus').textContent =
      `${armed ? 'Armed · ' + command.status : 'Disarmed'} · steering ${command.steer.toFixed(2)} · throttle ${command.throttle} · brake ${command.brake}`;
  draw(
    $('enhCanvas'),
    out.hands,
    true,
    '#75e8f8',
    result.assistedBoxes || result.personBoxes || [],
  );
  updateSopIndicators(out, result);
  dashboard?.sync();
  $('rawCount').textContent = `${raw.observedPoints} raw landmarks`;
  $('enhCount').textContent = `${out.observedPoints} control landmarks`;
  const row = {
    frameId: frameId++,
    timestampMs: result.timestampMs,
    backend: result.backend,
    expectedHands: Number($('expected').value),
    rawObservedPoints: raw.observedPoints,
    observedPoints: out.observedPoints,
    heldPoints: out.heldPoints,
    fullFrameMs: result.fullFrameMs,
    detectorMs: result.detectorMs,
    pipelineMs,
    ...config(),
    steer: command.steer,
    throttle: command.throttle,
    brake: command.brake,
    controlState: command.status,
    drift: command.drift,
    ability: command.ability,
    turbo: command.turbo,
    calibrationRevision,
  };
  if (pendingSample?.timestampMs === result.timestampMs) {
    const sample = pendingSample;
    pendingSample = null;
    collector.complete(sample.token, sample.image, {
      sensorFrameId: row.frameId,
      rawHands: structuredClone(result.raw),
      refinedHands: structuredClone(result.enhanced),
      enhancedHands: structuredClone(out.hands),
      controls: { ...command },
      calibration: calibrationMetadata ? structuredClone(calibrationMetadata) : null,
      measurements: row,
      imageSize: { width: $('video').videoWidth, height: $('video').videoHeight },
    });
  }
  recent.push(row);
  if (recent.length > 150) recent.shift();
  const s = summarizeFrames(recent);
  $('fps').textContent = s.measuredInferenceFps?.toFixed(1) || '—';
  $('latency').textContent = s.p95PipelineMs?.toFixed(1) + ' ms';
  $('coverage').textContent =
    s.detectedCoordinateCoverage == null
      ? '—'
      : (s.detectedCoordinateCoverage * 100).toFixed(1) + '%';
  $('held').textContent =
    s.heldCoordinateCoverage == null ? '—' : (s.heldCoordinateCoverage * 100).toFixed(1) + '%';
  if (recording) {
    rows.push(row);
    coordinates.push({
      frameId: row.frameId,
      timestampMs: row.timestampMs,
      raw: raw.hands,
      enhanced: out.hands,
    });
    $('record').textContent = `Finish trial · ${rows.length} frames`;
    if (rows.length >= 18000) finish();
  }
  busy = false;
}
const capture = document.createElement('canvas');
async function tick(now) {
  if (!running) return;
  const generation = cameraGeneration;
  // Tracking must continue independently of game rendering and iframe focus.
  visionTimer = setTimeout(() => void tick(performance.now()), 33);
  if (busy || $('video').readyState < 2 || $('video').currentTime === lastVideo) return;
  busy = true;
  lastVideo = $('video').currentTime;
  const timestampMs = performance.now();
  try {
    // Evaluation photos must not also enter the automatic training collection.
    const token = evidence.active ? null : collector.reserve(timestampMs);
    const evidenceTicket = evidence.reserve(timestampMs);
    const cropRequested = $('roi').checked || evidence.active;
    pendingSample = null;
    pendingEvidence = null;
    capture.width = $('video').videoWidth;
    capture.height = $('video').videoHeight;
    capture.getContext('2d').drawImage($('video'), 0, 0);
    const blob = await new Promise((resolve) => capture.toBlob(resolve, 'image/jpeg', 0.8));
    if (token) pendingSample = { token, timestampMs, image: blob };
    if (evidenceTicket) pendingEvidence = { ticket: evidenceTicket, timestampMs, image: blob };
      const compareId =
        comparisonEnabled && !comparisonBusy && timestampMs - comparisonLastRequest >= 500
          ? ++comparisonSequence
          : null;
      if (compareId !== null) {
        comparisonBusy = true;
        comparisonLastRequest = timestampMs;
        void requestYolo('/infer-vanilla', {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body: blob,
          signal: AbortSignal.timeout(6000),
        })
          .then(async (response) => {
            if (!response.ok) throw Error(await response.text());
            return response.json();
          })
          .then((result) => {
            if (!comparisonEnabled || generation !== cameraGeneration) return;
            document.dispatchEvent(
              new CustomEvent('hoverline:model-comparison-frame', {
                detail: { id: compareId, side: 'plain', frame: blob, result },
              }),
            );
          })
          .catch((error) => {
            if (!comparisonEnabled || generation !== cameraGeneration) return;
            document.dispatchEvent(
              new CustomEvent('hoverline:model-comparison-frame', {
                detail: {
                  id: compareId,
                  side: 'plain',
                  frame: blob,
                  error: 'Plain YOLOv26-Pose comparison unavailable: ' + error.message,
                },
              }),
            );
          })
          .finally(() => {
            comparisonBusy = false;
          });
      }
    const response = await requestYolo('/infer?roi=' + cropRequested, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error(await response.text());
    if (generation !== cameraGeneration || !running) return;
    const result = await response.json();
    await accept({ ...result, timestampMs });
    if (compareId !== null && comparisonEnabled) {
      document.dispatchEvent(
        new CustomEvent('hoverline:model-comparison-frame', {
          detail: { id: compareId, side: 'trained', frame: blob, result },
        }),
      );
      }
  } catch (e) {
    if (generation !== cameraGeneration) return;
    notice('Inference stopped: ' + e.message);
    stop();
  }
}
async function requestYolo(path, options) {
  try {
    return await fetch(new URL(path, 'http://127.0.0.1:8000'), options);
  } catch (error) {
    if (error.name === 'TimeoutError') {
      throw new Error('The local YOLOv26 helper timed out. Check its terminal and retry.');
    }
    throw new Error(
      'Cannot reach the local trained YOLOv26 helper. Run Start-YOLO.cmd or npm run yolo, then retry.',
      { cause: error },
    );
  }
}
async function start() {
  if (running || starting) return;
  starting = true;
  $('start').disabled = true;
  notice('Preparing detector and camera…');
  try {
    reset();
    lastVideo = -1;
    frameId = 0;
    recent = [];
    const r = await requestYolo('/health', { signal: AbortSignal.timeout(5000) });
    if (!r.ok) {
      const error = await r.json().catch(() => ({}));
      throw Error(
        error.detail ||
          'Trained YOLOv26 Model backend is not ready. Open Camera setup → Manage model and logs.',
      );
    }
    detectorMetadata = await r.json();
    if (detectorMetadata.keypoints !== 21) throw Error('Expected 21 hand landmarks.');
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires HTTPS or localhost in a browser with camera support.');
    }
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    $('video').srcObject = stream;
    for (const track of stream.getVideoTracks())
      track.onended = () => {
        notice('Camera disconnected. Reconnect it and retry calibration.');
        stop();
      };
    await $('video').play();
    for (const id of ['rawCanvas', 'enhCanvas']) {
      $(id).width = $('video').videoWidth;
      $(id).height = $('video').videoHeight;
    }
    running = true;
    $('evidenceStart').disabled = evidenceSaving;
    updateSopIndicators();
    $('soloStart').disabled = false;
    $('backend').disabled = true;
    $('stop').disabled = $('calibrate').disabled = $('record').disabled = false;
    notice('Trained YOLOv26 hand-pose checkpoint connected. Gameplay controls use this model.');
    void tick(performance.now());
    if (pendingRace) beginSoloStart();
  } catch (e) {
    notice('Could not start: ' + e.message);
    stop();
    calibrationProgress(
      'Camera is needed before racing. Allow access, then try calibration again.',
    );
  } finally {
    starting = false;
    collector.notify();
    dashboard?.sync(true);
  }
}
function finish() {
  recording = false;
  $('record').textContent = 'Start new trial';
  $('csv').disabled = $('json').disabled = !rows.length;
  notice('Trial finished. Export the measurements and coordinates.');
}
function stop() {
  if (evidence.active) void finishEvidence('camera stopped');
  cameraGeneration++;
  clearTimeout(visionTimer);
  visionTimer = null;
  running = false;
  handPointer.update(lastResult, false);
  dashboard?.updateHandPointer(null, false);
  $('evidenceStart').disabled = true;
  updateSopIndicators();
  busy = false;
  pendingSample = null;
  pendingEvidence = null;
  disarm();
  calibrated = false;
  controls.reset();
  $('arm').disabled = true;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  $('start').disabled = $('backend').disabled = false;
  $('stop').disabled = $('calibrate').disabled = $('record').disabled = true;
  if (recording) finish();
  calibrationProgress('Camera stopped. Click Try calibration again to continue.');
  collector.notify();
}
function save(content, name, type) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const filename = () => String(metadata?.trialId || 'gesture_trial').replace(/[^A-Za-z0-9_-]/g, '_');
$('start').onclick = start;
$('stop').onclick = () => {
  stop();
  notice('Camera stopped. Controls disarmed.');
};
$('disarm').onclick = disarm;
$('soloStart').onclick = beginSoloStart;
$('calibrate').onclick = () => {
  disarm();
  calibrated = controls.calibrate(lastResult);
  $('arm').disabled = !calibrated;
  notice(
    calibrated
      ? 'Neutral calibrated. Show the game beside this lab, then arm controls.'
      : 'Show two separated hands and calibrate again.',
  );
};
$('arm').onclick = () => {
  if (running && calibrated) {
    cancelSoloStart();
    armed = true;
    $('arm').disabled = true;
  }
};
addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== $('gameFrame').contentWindow) return;
  const data = event.data;
  if (
    data?.type === 'hoverline:calibration-required' &&
    typeof data.requestId === 'string' &&
    /^[A-Za-z0-9_-]{8,80}$/.test(data.requestId)
  ) {
    if (data.mode !== 'resume') collector.end();
    else {
      collector.phase = 'paused';
      collector.notify();
    }
    disarm();
    controls.reset();
    calibrated = false;
    pendingRace = {
      requestId: data.requestId,
      raceId: data.raceId,
      mode: data.mode === 'resume' ? 'resume' : 'start',
      context: structuredClone(data.context || {}),
    };
    $('calibrationTitle').textContent =
      pendingRace.mode === 'resume' ? 'Tracking lost · race paused' : 'Show both hands';
    $('calibrationHelp').textContent =
      pendingRace.mode === 'resume'
        ? 'Show both palms, apart and level, to recalibrate. A five-second countdown follows before your race resumes.'
        : 'Keep your palms facing the camera, apart and level. The race will start after calibration.';
    $('raceCalibration').hidden = false;
    dashboard?.calibrationRequired();
    $('video').scrollIntoView({ block: 'center', behavior: 'smooth' });
    calibrationProgress('Preparing camera…');
    collector.notify();
    if (running) beginSoloStart();
    else if (!starting && pendingRace.mode !== 'resume') void start();
    else if (pendingRace.mode === 'resume')
      calibrationProgress('Camera is off. Click Try calibration again to enable it.');
  } else if (data?.type === 'hoverline:race-telemetry' && data.data) {
    collector.telemetry(data.data);
  } else if (data?.type === 'hoverline:race-ended') {
    pendingRace = null;
    $('raceCalibration').hidden = true;
    disarm();
    collector.end();
  }
});
$('retryCalibration').onclick = () => {
  if (running) beginSoloStart();
  else void start();
};
$('cancelCalibration').onclick = () => {
  if (!pendingRace) return;
  $('gameFrame').contentWindow.postMessage(
    { type: 'hoverline:calibration-cancelled', requestId: pendingRace.requestId },
    location.origin,
  );
  pendingRace = null;
  $('raceCalibration').hidden = true;
  disarm();
  collector.end();
};
$('collectData').onchange = () => {
  collector.enabled = $('collectData').checked;
  collector.notify();
};
$('exportDataset').onclick = async () => {
  const button = $('exportDataset');
  button.disabled = true;
  button.textContent = 'Preparing dataset…';
  try {
    save(await collector.export(), 'Hoverline_Gameplay_Training_Data.zip', 'application/zip');
  } catch (e) {
    notice('Dataset export: ' + e.message);
  } finally {
    button.textContent = 'Export training data ZIP';
    collector.notify();
  }
};
$('clearDataset').onclick = async () => {
  if (
    !confirm(
      'Delete all saved gameplay images and predictions from this browser? Export them first if you need a copy.',
    )
  )
    return;
  const enabled = collector.enabled;
  collector.enabled = false;
  try {
    await collector.clear();
  } catch (e) {
    notice('Could not clear training data: ' + e.message);
  } finally {
    collector.enabled = enabled;
    collector.notify();
  }
};
for (const id of ['smooth', 'roi', 'continuity', 'expected'])
  $(id).onchange = () => {
    if (recording) finish();
    reset();
    updateSopIndicators();
    recent = [];
    notice('Settings changed. Calibrate again before driving.');
  };
$('record').onclick = () => {
  if (recording) return finish();
  rows = [];
  coordinates = [];
  recording = true;
  metadata = {
    schema: 'hoverline.gesture-trial.v1',
    trialId: $('trial').value,
    startedAt: new Date().toISOString(),
    detector: detectorMetadata,
    config: config(),
    expectedHands: Number($('expected').value),
    frameSize: { width: $('video').videoWidth, height: $('video').videoHeight },
    userAgent: navigator.userAgent,
    note: 'No independent ground truth. Coverage is not accuracy. Held coordinates are estimates.',
  };
  $('record').textContent = 'Finish trial · 0 frames';
  $('csv').disabled = $('json').disabled = true;
  notice('Recording coordinates and timing. Camera images are not recorded.');
};
$('csv').onclick = () => save(toCsv(rows), filename() + '_measurements.csv', 'text/csv');
$('json').onclick = () =>
  save(
    JSON.stringify(
      { metadata, summary: summarizeFrames(rows), measurements: rows, coordinates },
      null,
      2,
    ),
    filename() + '_coordinates.json',
    'application/json',
  );
addEventListener('beforeunload', () => {
  stop();
  channel.close();
});
if (import.meta.env.DEV)
  window.HoverlineVisionLab = {
    collector,
    baseline,
    get enhanced() {
      return enhanced;
    },
    controls,
    accept,
    get lastResult() {
      return lastResult;
    },
    get recordedFrames() {
      return rows.length;
    },
  };
dashboard = initResearchDashboard({
  collector,
  evidenceStore,
  state: () => ({
    running,
    starting,
    armed,
    pendingRace,
    evidenceRecording: evidence.active,
    evidenceSaving,
    lastResult,
    detector: detectorMetadata,
  }),
  useYolo: async () => {
    stop();
    $('backend').value = 'yolo';
    await start();
    dashboard?.sync(true);
  },
  startCamera: start,
});
$('backend').addEventListener('change', () => {
  updateSopIndicators();
  dashboard?.sync(true);
});
void start();
