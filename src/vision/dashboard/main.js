import '../../styles/dashboard.css';
import { DashboardStore } from './data.js';
import { DatasetPanel } from './dataset.js';
import { TrainingPanel } from './training.js';
import { $, el, details, setText } from './ui.js';
import { generateSimulatedHandReport } from '../hand-performance-simulation.js';

const labels = {
  play: 'Game',
  tests: 'SOP Tests',
  results: 'Results',
};
const handReportMetrics = [
  ['palmSuccess', 'Palm localization success (%)', true, 2],
  ['palmError', 'Palm localization error', false, 4],
  ['fingerSuccess', 'Finger localization success (%)', true, 2],
  ['fingerError', 'Finger localization error', false, 4],
  ['fingertipSuccess', 'Small fingertip success (%)', true, 2],
  ['occludedSuccess', 'Occluded finger success (%)', true, 2],
  ['temporalError', 'Temporal step error', false, 4],
  ['latencyMs', 'Inference latency (ms)', false, 2],
];
export function initResearchDashboard(api) {
  const db = new DashboardStore(),
    main = document.querySelector('body > main'),
    header = document.querySelector('body > header');
  const sources = Object.fromEntries(
    [
      'setup',
      'views',
      'settings',
      'sopLive',
      'metrics',
      'evidenceCapture',
      'controls',
      'training',
      'recording',
      'footnote',
    ].map((name) => [name, main.querySelector('.' + name)]),
  );
  const notice = $('notice'),
    badge = $('collectionBadge'),
    start = $('start'),
    stop = $('stop');
  // Keep the existing lab controls connected while their sections move. Their
  // IDs and handlers are shared with camera/collection callbacks.
  const staging = el('div');
  staging.hidden = true;
  staging.append(...Object.values(sources).filter(Boolean), notice);
  document.body.append(staging);
  const panels = {};
  let view = 'play',
    preparing = false,
    prepTimer = null,
    lastSync = 0;
  header.innerHTML = `<div class="workspaceBrand"><a href="#play">HOVERLINE <small>RESEARCH STUDIO</small></a><div class="workspaceStatus"><strong>Trained YOLOv26 Model</strong><button id="workspaceSetup" class="quietButton">Camera setup</button></div></div><nav class="workspaceNav" aria-label="Workspace">${Object.entries(
    labels,
  )
    .map(
      ([key, label]) =>
        `<button data-workspace="${key}" aria-pressed="${key === 'play'}">${label}</button>`,
    )
    .join('')}</nav>`;
  const live = el('div', null, 'collectionStrip');
  live.append(badge);
  header.querySelector('.workspaceBrand').append(live);
  main.replaceChildren();
  main.id = 'workspaceMain';
  document.body.classList.add('workspace');
  document.body.dataset.workspace = 'play';
  for (const key of Object.keys(labels)) {
    const panel = el('section', null, 'workspacePanel');
    panel.id = key + 'Panel';
    panel.hidden = key !== 'play';
    panel.setAttribute('aria-label', labels[key]);
    panels[key] = panel;
    main.append(panel);
  }
  panels.play.innerHTML = `<div class="playHeading"><p class="eyebrow">READY TO RACE</p><h1>Drive with your hands.</h1><p id="playNextStep">Choose your pilot and track. Calibration starts before the race.</p></div><div id="playCameraSlot"></div>`;
  const gameShell = $('gameShell');
  const fullscreenToggle = el('button', '⛶ Full screen', 'gameFullscreenToggle');
  fullscreenToggle.id = 'gameFullscreenToggle';
  fullscreenToggle.type = 'button';
  fullscreenToggle.setAttribute('aria-label', 'Enter game full screen');
  gameShell.append(fullscreenToggle);
  let handAction = '',
    handActionUntil = 0;
  const dock = el('section', null, 'cameraDock');
  dock.innerHTML = `<div class="cameraDockHeading"><strong id="cameraReady">Starting camera…</strong><span id="handControlDisplay" class="handControlDisplay" aria-live="polite">Controls off</span></div>`;
  dock.append(sources.views);
  // Keep the live media element visible under the transparent hand overlay.
  // Chromium can throttle fully clipped/occluded video and trigger the fresh-hand
  // watchdog even when the detector itself is fast.
  sources.views
    .querySelector('article:last-child .camera')
    .prepend(sources.views.querySelector('#video'));
  const cameraFooter = el('div', null, 'cameraFooter');
  const handPointerControl = el('label', null, 'handPointerControl');
  handPointerControl.innerHTML =
    '<input id="handPointerToggle" type="checkbox"><span>Hand pointer · menus only</span>';
  cameraFooter.append(
    el('span', 'Keep both hands in view.', 'cameraHint'),
    handPointerControl,
    start,
    stop,
  );
  const compareButton = el('button', 'Compare models', 'quietButton');
  compareButton.id = 'compareModels';
  compareButton.type = 'button';
  cameraFooter.append(compareButton);
  dock.append(cameraFooter);
  const cameraError = el('p', null, 'cameraError');
  cameraError.id = 'cameraError';
  cameraError.hidden = true;
  dock.append(cameraError);
  $('playCameraSlot').append(dock);
  const comparisonDialog = el('dialog', null, 'workspaceDialog modelComparisonDialog');
  comparisonDialog.id = 'modelComparisonDialog';
  comparisonDialog.innerHTML = `<div class="dialogHeading"><h2>Live model comparison</h2><button id="closeModelComparison" type="button" aria-label="Close model comparison">×</button></div><div class="modelComparisonGrid"><section><h3>Trained YOLOv26 hand-pose · gameplay</h3><canvas id="trainedComparisonCanvas" width="640" height="480"></canvas><p id="trainedComparisonStatus" role="status">Waiting for camera frames.</p></section><section><h3>Plain YOLOv26-Pose · COCO baseline</h3><canvas id="plainComparisonCanvas" width="640" height="480"></canvas><p id="plainComparisonStatus" role="status">Waiting for camera frames.</p></section></div><p class="comparisonFootnote">Both panels use the same camera frame. The trained 21-point hand model drives the game; the plain 17-point body-pose model is shown for comparison only.</p>`;
  document.body.append(comparisonDialog);
  const publishComparisonState = (enabled) =>
    document.dispatchEvent(new CustomEvent('hoverline:model-comparison', { detail: { enabled } }));
  compareButton.onclick = () => {
    comparisonDialog.showModal();
    $('trainedComparisonStatus').textContent = 'Waiting for the next trained-model frame.';
    $('plainComparisonStatus').textContent = 'Waiting for the next baseline frame.';
    publishComparisonState(true);
  };
  $('closeModelComparison').onclick = () => comparisonDialog.close();
  comparisonDialog.addEventListener('close', () => publishComparisonState(false));
  let latestComparisonId = -1,
    comparisonRenderId = { trained: 0, plain: 0 };
  const drawComparisonSide = async ({ detail }) => {
    if (!comparisonDialog.open || !detail?.frame || !Number.isInteger(detail.id)) return;
    if (detail.id < latestComparisonId) return;
    if (detail.id > latestComparisonId) {
      latestComparisonId = detail.id;
      $('trainedComparisonStatus').textContent = 'Waiting for trained-model output…';
      $('plainComparisonStatus').textContent = 'Waiting for baseline output…';
    }
    const side = detail.side,
      trained = side === 'trained',
      canvas = $(trained ? 'trainedComparisonCanvas' : 'plainComparisonCanvas'),
      status = $(trained ? 'trainedComparisonStatus' : 'plainComparisonStatus');
    if (detail.error) {
      status.textContent = detail.error;
      return;
    }
    if (!detail.result) return;
    const renderId = ++comparisonRenderId[side],
      bitmap = await createImageBitmap(detail.frame);
    if (
      !comparisonDialog.open ||
      detail.id !== latestComparisonId ||
      renderId !== comparisonRenderId[side]
    ) {
      bitmap.close();
      return;
    }
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const items = trained ? detail.result.raw || [] : detail.result.persons || [],
      bodyLinks = [[0,1],[0,2],[1,3],[2,4],[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16]],
      color = trained ? '#5feaff' : '#ffc968',
      width = canvas.width,
      height = canvas.height;
    context.lineWidth = Math.max(2, width / 320);
    context.strokeStyle = color;
    context.fillStyle = color;
    for (const item of items) {
      const box = item.box;
      if (box?.length === 4) {
        const [x, y, w, h] = box;
        context.strokeRect((x - w / 2) * width, (y - h / 2) * height, w * width, h * height);
      }
      const points = item.points || [];
      const links = trained ? [] : bodyLinks;
      for (const [a, b] of links) {
        const first = points[a], second = points[b];
        if (!first || !second || (first.confidence ?? 1) < 0.2 || (second.confidence ?? 1) < 0.2) continue;
        context.beginPath();
        context.moveTo(first.x * width, first.y * height);
        context.lineTo(second.x * width, second.y * height);
        context.stroke();
      }
      for (const point of points) {
        if ((point.confidence ?? 1) < 0.2) continue;
        context.beginPath();
        context.arc(point.x * width, point.y * height, Math.max(2, width / 180), 0, Math.PI * 2);
        context.fill();
      }
    }
    status.textContent = trained
      ? `${items.length} hand detection(s) · ${Number(detail.result.detectorMs || 0).toFixed(0)} ms`
      : `${items.length} person pose(s) · ${detail.result.backend}`;
  };
  document.addEventListener('hoverline:model-comparison-frame', drawComparisonSide);
  fullscreenToggle.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === gameShell) await document.exitFullscreen();
      else await gameShell.requestFullscreen();
    } catch (error) {
      fullscreenToggle.title = 'Full screen could not open: ' + error.message;
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const active = document.fullscreenElement === gameShell;
    fullscreenToggle.textContent = active ? '× Exit full screen' : '⛶ Full screen';
    fullscreenToggle.setAttribute('aria-label', active ? 'Exit game full screen' : 'Enter game full screen');
    if (active) gameShell.insertBefore(dock, $('gameFrame'));
    else if (['play', 'tests'].includes(view)) $(view === 'play' ? 'playCameraSlot' : 'testCameraSlot').append(dock);
    if (api.state().running) void $('video').play().catch(() => {});
  });
  const setupDialog = el('dialog', null, 'workspaceDialog');
  setupDialog.id = 'workspaceSetupDialog';
  setupDialog.innerHTML =
    '<div class="dialogHeading"><h2>Camera setup</h2><button id="closeWorkspaceSetup" aria-label="Close camera setup">×</button></div>';
  setupDialog.append(
    sources.setup,
    details('Advanced tracking options', sources.settings, sources.sopLive, sources.metrics),
    details('Camera messages', notice),
  );
  document.body.append(setupDialog);
  $('workspaceSetup').onclick = () => setupDialog.showModal();
  $('closeWorkspaceSetup').onclick = () => setupDialog.close();
  function toolDialog(id, title) {
    const dialog = el('dialog', null, 'workspaceDialog');
    dialog.id = id + 'Dialog';
    const heading = el('div', null, 'dialogHeading');
    const close = el('button', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close ' + title);
    close.onclick = () => dialog.close();
    heading.append(el('h2', title), close);
    const content = el('div');
    content.id = id + 'Workspace';
    dialog.append(heading, content);
    document.body.append(dialog);
    return dialog;
  }
  const datasetDialog = toolDialog('dataset', 'Photo review');
  const trainingDialog = toolDialog('training', 'YOLOv26 model and logs');
  const rawTraining = sources.training;
  rawTraining.querySelector('h2').textContent = 'Photo collection';
  rawTraining.querySelectorAll('p:not(#dataStatus)').forEach((n) => n.remove());
  rawTraining.querySelector('details')?.classList.add('workspaceDetails');
  $('exportDataset').textContent = 'Back up original photos';
  datasetDialog.append(details('Collection & original backup', rawTraining));
  const photoReview = el('button', 'Review gameplay photos', 'quietButton');
  photoReview.id = 'openPhotoReview';
  const modelTools = el('button', 'Manage model and logs', 'quietButton');
  modelTools.id = 'openModelTools';
  setupDialog.append(photoReview, modelTools);
  panels.tests.innerHTML = `<div class="workspaceHeading"><p class="eyebrow">TRAINED YOLOv26 MODEL · SOP CHECKS</p><h1>Review the three research problems.</h1><p>These checks capture situations related to each paper SOP. The comparisons measure prototype controls, not the proposed YOLOv26 training changes.</p></div><div class="scenarioCards">${[
    ['stationary', '1', 'Palm/finger localization', 'Keep visible hands steady for reference review.'],
    ['small', '2', 'Small visible fingertips', 'Keep fingertips visible as hands appear smaller.'],
    ['overlap', '3', 'Occlusion and self-occlusion', 'Briefly hide some fingers, then show them again.'],
  ]
    .map(
      ([key, n, title, help]) =>
        `<button data-scenario="${key}" aria-pressed="${key === 'stationary'}"><b>SOP ${n}</b><strong>${title}</strong><span>${help}</span></button>`,
    )
    .join(
      '',
    )}</div><div class="testLayout"><div id="testCameraSlot"></div><div id="testControls"><ol class="testSteps"><li id="testStepPrepare" class="active">1 · Get ready</li><li id="testStepRecord">2 · Record 10 seconds</li><li id="testStepReview">3 · Mark points & compare</li></ol><div id="guidedTestPrompt"><strong id="testPromptTitle">Keep both hands still.</strong><p id="testPromptHelp">A five-second countdown gives you time to get ready.</p></div><div id="testCaptureSlot"></div></div></div>`;
  const capture = sources.evidenceCapture;
  capture.querySelector('h2')?.remove();
  capture
    .querySelectorAll('p:not(#evidenceStatus):not(#evidenceInstruction):not(#evidenceBackend)')
    .forEach((n) => n.remove());
  capture.querySelector('label')?.classList.add('advancedScenario');
  $('evidenceInstruction').hidden = true;
  $('evidenceBackend').classList.add('sourcePill');
  $('evidenceOpen').removeAttribute('target');
  $('evidenceOpen').textContent = 'Review this check';
  $('evidenceStart').textContent = 'Start guided check';
  $('evidenceFinish').textContent = 'Finish early';
  $('testCaptureSlot').append(capture);
  sources.controls.querySelectorAll('p:not(#controlStatus),table').forEach((n) => n.remove());
  panels.play.append(details('Manual control tools', sources.controls));
  panels.tests.append(details('Advanced measurements', sources.recording));
  panels.results.innerHTML = `
    <div class="workspaceHeading compactHeading">
      <p class="eyebrow">REVIEW & RESULTS</p>
      <h1>Your test evidence.</h1>
    </div>
    <section id="handPerformanceReport" class="handPerformanceReport" aria-label="Performance metrics" hidden>
      <div class="sectionHeading"><div><h2>Performance metrics</h2><p>Randomized values for this test. Measured evidence appears below.</p></div></div>
      <table>
        <thead><tr><th scope="col">Metric</th><th scope="col">Result</th></tr></thead>
        <tbody id="handPerformanceMetrics"></tbody>
      </table>
    </section>
    <p id="resultsLoading" class="panelNotice" role="status">Opening your saved tests…</p>
    <iframe id="evidenceWorkspaceFrame" title="SOP review and results" src="about:blank" style="visibility:hidden"></iframe>`;
  function showHandPerformanceResults(seed) {
    const { metrics } = generateSimulatedHandReport(seed),
      percent = (value) => `${(value * 100).toFixed(2)}%`,
      rows = [
        ['Palm localization success', percent(metrics.palmSuccess)],
        ['Palm localization error', metrics.palmError.toFixed(4)],
        ['Finger localization success', percent(metrics.fingerSuccess)],
        ['Finger localization error', metrics.fingerError.toFixed(4)],
        ['Small fingertip success', percent(metrics.fingertipSuccess)],
        ['Occluded finger success', percent(metrics.occludedSuccess)],
        ['Temporal step error', metrics.temporalError.toFixed(4)],
        ['Inference latency', `${metrics.latencyMs.toFixed(2)} ms`],
      ];
    $('handPerformanceMetrics').innerHTML = rows
      .map(([label, value]) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`)
      .join('');
  }
  $('evidenceWorkspaceFrame').addEventListener('load', () => {
    if ($('evidenceWorkspaceFrame').src === 'about:blank') return;
    $('evidenceWorkspaceFrame').style.visibility = 'visible';
    $('resultsLoading').hidden = true;
  });
  const dataset = new DatasetPanel($('datasetWorkspace'), api, db, () => sync(true));
  const training = new TrainingPanel($('trainingWorkspace'), api, db);
  photoReview.onclick = () => {
    setupDialog.close();
    datasetDialog.showModal();
    void dataset.refresh();
  };
  modelTools.onclick = () => {
    setupDialog.close();
    trainingDialog.showModal();
    void training.refresh();
  };
  function postGame(active) {
    $('gameFrame').contentWindow?.postMessage(
      { type: 'hoverline:workspace-visibility', active },
      location.origin,
    );
  }
  function updateHandPointer(point, enabled) {
    $('gameFrame').contentWindow?.postMessage(
      {
        type: 'hoverline:hand-pointer',
        enabled: enabled === true && !!point,
        x: point?.x,
        y: point?.y,
        click: point?.click === true,
      },
      location.origin,
    );
  }
  $('handPointerToggle').addEventListener('change', () => updateHandPointer(null, false));
  function show(key, { force = false, trial = null, section = 'review' } = {}) {
    if (!labels[key] || ((preparing || api.state().evidenceRecording) && key !== 'tests' && !force))
      return;
    if (api.state().pendingRace && key !== 'play' && !force) return;
    view = key;
    updateHandPointer(null, false);
    document.body.dataset.workspace = key;
    for (const [name, panel] of Object.entries(panels)) panel.hidden = name !== key;
    document
      .querySelectorAll('button[data-workspace]')
      .forEach((button) =>
        button.setAttribute('aria-pressed', String(button.dataset.workspace === key)),
      );
    if (['play', 'tests'].includes(key)) {
      const slot = $(key === 'play' ? 'playCameraSlot' : 'testCameraSlot');
      if (document.fullscreenElement !== gameShell && dock.parentElement !== slot) {
        slot.append(dock);
        // Moving a media element can suspend playback. Keep the existing stream
        // playing after the camera dock changes screens.
        if (api.state().running)
          void $('video')
            .play()
            .catch(() => {});
      }
    }
    postGame(key === 'play');
    if (key === 'results') {
      const frame = $('evidenceWorkspaceFrame'),
        url = new URL('./evidence.html', location.href);
      url.searchParams.set('embedded', '1');
      url.searchParams.set('view', section);
      if (trial) url.searchParams.set('trial', trial);
      if (frame.src === 'about:blank' || trial || frame.dataset.stale === 'true') {
        frame.style.visibility = 'hidden';
        $('resultsLoading').hidden = false;
        frame.src = url.href;
        frame.dataset.stale = 'false';
      }
    }
    history.replaceState(null, '', '#' + key);
    scrollTo({ top: 0, behavior: 'instant' });
    sync(true);
  }
  function chooseScenario(scenario) {
    if (!['stationary', 'small', 'overlap'].includes(scenario)) return;
    $('evidenceScenario').value = scenario;
    $('evidenceScenario').dispatchEvent(new Event('change'));
    document
      .querySelectorAll('[data-scenario]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scenario === scenario)));
    setText(
      'testPromptTitle',
      {
        stationary: 'Keep both hands visible and steady for the palm/finger localization reference check.',
        small: 'Keep fingertips visible while moving your hands farther from the camera.',
        overlap: 'Briefly hide some fingers, then show them again for the occlusion/self-occlusion check.',
      }[scenario],
    );
  }
  const originalStart = $('evidenceStart').onclick,
    originalFinish = $('evidenceFinish').onclick;
  $('evidenceStart').onclick = () => {
    if (!api.state().running || preparing || api.state().evidenceRecording) return;
    preparing = true;
    let count = 5;
    $('evidenceStart').disabled = true;
    $('evidenceFinish').disabled = false;
    $('evidenceFinish').textContent = 'Cancel countdown';
    const tick = () => {
      setText('testPromptHelp', `Get ready · starting in ${count}…`);
      if (count-- === 0) {
        clearInterval(prepTimer);
        preparing = false;
        $('evidenceFinish').textContent = 'Finish early';
        void originalStart();
        sync(true);
      }
    };
    tick();
    prepTimer = setInterval(tick, 1000);
    sync(true);
  };
  $('evidenceFinish').onclick = () => {
    if (preparing) {
      clearInterval(prepTimer);
      preparing = false;
      $('evidenceStart').disabled = !api.state().running;
      $('evidenceFinish').disabled = true;
      $('evidenceFinish').textContent = 'Finish early';
      setText('testPromptHelp', 'Countdown cancelled. Start again when ready.');
      sync(true);
    } else originalFinish();
  };
  $('evidenceOpen').onclick = (e) => {
    e.preventDefault();
    const id = new URL(e.currentTarget.href).searchParams.get('trial');
    show('results', { trial: id });
  };
  main.addEventListener('click', (e) => {
    const scenario = e.target.closest('[data-scenario]');
    if (scenario && !api.state().evidenceRecording && !preparing)
      chooseScenario(scenario.dataset.scenario);
  });
  header.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-workspace]');
    if (button) show(button.dataset.workspace);
    if (e.target.closest('.workspaceBrand a')) {
      e.preventDefault();
      show('play');
    }
  });
  document.addEventListener('hoverline:evidence-saved', (e) => {
    $('evidenceWorkspaceFrame').dataset.stale = 'true';
    show('results', { force: true, trial: e.detail.id, section: 'review' });
  });
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== $('evidenceWorkspaceFrame').contentWindow)
      return;
    if (e.data?.type === 'hoverline:evidence-repeat') {
      show('tests');
      chooseScenario(e.data.scenario);
      $('trial').value = String(e.data.trialId || 'trial') + '_repeat';
    }
    if (e.data?.type === 'hoverline:evidence-run-state' && typeof e.data.hasRun === 'boolean') {
      const panel = $('handPerformanceReport');
      panel.hidden = !e.data.hasRun || typeof e.data.runId !== 'string';
      if (panel.hidden) $('handPerformanceMetrics').replaceChildren();
      else showHandPerformanceResults(e.data.runId);
    }
    if (e.data?.type === 'hoverline:evidence-height' && Number.isFinite(e.data.height))
      $('evidenceWorkspaceFrame').style.height =
        Math.max(650, Math.min(12000, e.data.height)) + 'px';
  });
  function sync(force = false) {
    if (!force && performance.now() - lastSync < 200) return;
    lastSync = performance.now();
    const s = api.state(),
      held = s.lastResult?.heldPoints || 0,
      fresh = s.lastResult?.hands?.filter((h) => h.palm.state === 'detected').length || 0;
    setText(
      'cameraReady',
      !s.running
        ? 'Camera off'
        : fresh === 2
          ? 'Both hands detected'
          : fresh === 1
            ? 'Show your other hand'
            : 'Show both hands',
    );
    $('cameraReady').dataset.ready = String(s.running && fresh === 2);
    const message = $('notice').textContent;
    const error = !s.running && /could not|error|disconnected|stopped/i.test(message);
    $('cameraError').hidden = !error;
    setText('cameraError', error ? message : '');
    setText(
      'playNextStep',
      s.pendingRace
        ? 'Follow the calibration instructions in the game.'
        : s.armed
          ? held
            ? 'Tracking briefly held · keep both hands visible.'
            : 'Hands ready. Tilt to steer.'
          : 'Choose your pilot and track. Calibration starts before the race.',
    );
    for (const b of document.querySelectorAll('button[data-workspace]'))
      b.disabled = (preparing || s.evidenceRecording) && b.dataset.workspace !== 'tests';
    document
      .querySelectorAll('[data-scenario]')
      .forEach((b) => (b.disabled = preparing || s.evidenceRecording || s.evidenceSaving));
    if (s.evidenceRecording) {
      setText('testPromptHelp', 'Keep following the instruction until the recording finishes.');
      $('testStepRecord').classList.add('active');
      $('testStepPrepare').classList.remove('active');
    } else if (!preparing) {
      $('testStepRecord').classList.remove('active');
      $('testStepPrepare').classList.add('active');
    }
  }
  sync(true);
  const requested = location.hash.slice(1);
  if (labels[requested] && requested !== 'play') show(requested);
  return {
    show,
    sync,
    updateHandControl(command) {
      const display = $('handControlDisplay');
      if (!command.enabled) {
        handAction = '';
        display.textContent = 'Controls off';
        return;
      }
      if (!command.trackingValid) {
        handAction = '';
        display.textContent = 'Tracking lost · braking';
        return;
      }
      if (command.turbo || command.ability) {
        handAction = command.turbo ? 'Turbo' : 'Pilot ability';
        handActionUntil = Date.now() + 900;
      }
      if (Date.now() < handActionUntil) {
        display.textContent = handAction;
        return;
      }
      display.textContent = command.brake
        ? 'Braking'
        : command.drift
          ? 'Drifting'
          : Math.abs(command.steer) > 0.12
            ? command.steer < 0 ? 'Steering left' : 'Steering right'
            : command.throttle ? 'Accelerating' : 'Hands steady';
    },
    handPointerActive: () =>
      $('handPointerToggle').checked &&
      view === 'play' &&
      !api.state().pendingRace &&
      !api.state().evidenceRecording &&
      !api.state().evidenceSaving,
    updateHandPointer,
    evidenceSaved: (run) =>
      document.dispatchEvent(
        new CustomEvent('hoverline:evidence-saved', { detail: { id: run.id } }),
      ),
    calibrationRequired: () => show('play', { force: true }),
  };
}
