import '../../styles/dashboard.css';
import { DashboardStore } from './data.js';
import { DatasetPanel } from './dataset.js';
import { TrainingPanel } from './training.js';
import { $, el, details, setText, shortDate } from './ui.js';

const labels = {
  play: 'Game',
  overview: 'Overview',
  dataset: 'Dataset',
  training: 'Training',
  tests: 'SOP Tests',
  results: 'Results',
};
const navLabels = { play: labels.play, tests: labels.tests, results: labels.results };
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
    lastSync = 0,
    knownChecks = [],
    knownReviews = [],
    nextAction = () => show('play');
  header.innerHTML = `<div class="workspaceBrand"><a href="#play">HOVERLINE <small>RESEARCH STUDIO</small></a><div class="workspaceStatus"><strong>Trained YOLOv26 Model</strong><button id="workspaceSetup" class="quietButton">Camera setup</button></div></div><nav class="workspaceNav" aria-label="Workspace">${Object.entries(
    navLabels,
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
  panels.play.innerHTML = `<div class="playHeading"><p class="eyebrow">READY TO RACE</p><h1>Drive with your hands.</h1><p id="playNextStep">Choose your pilot and track. Calibration starts before the race.</p></div><div id="playCameraSlot"></div><button class="textButton" data-go="overview">Open research dashboard →</button>`;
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
  dock.append(cameraFooter);
  const cameraError = el('p', null, 'cameraError');
  cameraError.id = 'cameraError';
  cameraError.hidden = true;
  dock.append(cameraError);
  $('playCameraSlot').append(dock);
  fullscreenToggle.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === gameShell) await document.exitFullscreen();
      else await gameShell.requestFullscreen();
    } catch (error) {
      setText('playNextStep', 'Full screen could not open: ' + error.message);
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
  panels.overview.innerHTML = `<div class="workspaceHeading"><p class="eyebrow">YOUR RESEARCH, ONE STEP AT A TIME</p><h1>What’s next?</h1></div><section class="nextStepCard"><span class="stepNumber">NEXT STEP</span><h2 id="nextStepTitle">Collect your first photos.</h2><p id="nextStepHelp">Play a race. Your camera photos will appear in Dataset.</p><button id="nextStepButton" class="primary">Play & collect</button></section><div class="overviewStats"><article><strong id="overviewPhotos">0</strong><span>Collected photos</span></article><article><strong id="overviewReviewed">0</strong><span>Approved photos</span></article><article><strong id="overviewChecks">0</strong><span>Saved SOP checks</span></article></div><div class="taskCards"><button data-go="play"><b>01 · Collect</b><strong>Play a race</strong><span>Photos save as you drive.</span></button><button data-go="dataset"><b>02 · Prepare</b><strong>Review your photos</strong><span>Check and correct the training labels.</span></button><button data-go="tests"><b>03 · Measure</b><strong>Test an SOP</strong><span>Record, review, and compare.</span></button></div><section class="recentChecks"><div class="sectionHeading"><h2>Recent checks</h2><button data-go="results" class="textButton">See all results →</button></div><div id="recentChecksList"></div></section>`;
  panels.dataset.innerHTML =
    '<div class="workspaceHeading"><p class="eyebrow">TRAINING DATA</p><h1>Your photo library.</h1><p>Open a photo, check the hand labels, then approve or reject it.</p></div><div id="datasetWorkspace"></div>';
  const rawTraining = sources.training;
  rawTraining.querySelector('h2').textContent = 'Photo collection';
  rawTraining.querySelectorAll('p:not(#dataStatus)').forEach((n) => n.remove());
  rawTraining.querySelector('details')?.classList.add('workspaceDetails');
  $('exportDataset').textContent = 'Back up original photos';
  panels.dataset.append(details('Collection & original backup', rawTraining));
  panels.training.innerHTML =
    '<div class="workspaceHeading"><p class="eyebrow">TRAINED YOLOv26 MODEL</p><h1>Trained YOLOv26 Model</h1><p>This is the target model for the game. A temporary provider supplies preview landmarks until a compatible trained YOLOv26-Pose checkpoint is connected.</p></div><div id="trainingWorkspace"></div>';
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
  panels.results.innerHTML =
    '<div class="workspaceHeading compactHeading"><p class="eyebrow">REVIEW & RESULTS</p><h1>Your test evidence.</h1></div><p id="resultsLoading" class="panelNotice" role="status">Opening your saved tests…</p><iframe id="evidenceWorkspaceFrame" title="SOP review and results" src="about:blank" style="visibility:hidden"></iframe>';
  $('evidenceWorkspaceFrame').addEventListener('load', () => {
    if ($('evidenceWorkspaceFrame').src === 'about:blank') return;
    $('evidenceWorkspaceFrame').style.visibility = 'visible';
    $('resultsLoading').hidden = true;
  });
  const dataset = new DatasetPanel($('datasetWorkspace'), api, db, () => void refresh());
  const training = new TrainingPanel($('trainingWorkspace'), api, db);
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
      if (dock.parentElement !== slot) {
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
    if (key === 'dataset') void dataset.refresh();
    if (key === 'training') void training.refresh();
    if (key === 'overview') void refresh();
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
  $('nextStepButton').onclick = () => nextAction();
  main.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) show(go.dataset.go);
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
    void refresh();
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
    if (e.data?.type === 'hoverline:evidence-height' && Number.isFinite(e.data.height))
      $('evidenceWorkspaceFrame').style.height =
        Math.max(650, Math.min(12000, e.data.height)) + 'px';
    if (e.data?.type === 'hoverline:evidence-reviewed') void refresh();
  });
  async function refresh() {
    try {
      const [reviews, checks] = await Promise.all([db.all('reviews'), api.evidenceStore.list()]);
      knownReviews = reviews.filter((r) => api.collector.sessions.has(r.sessionId));
      knownChecks = checks;
      sync(true);
      $('recentChecksList').replaceChildren();
      if (!checks.length)
        $('recentChecksList').append(
          el('p', 'Your first saved check will appear here.', 'emptyHint'),
        );
      checks.slice(0, 3).forEach((check) => {
        const b = el('button', null, 'recentCheck');
        b.append(
          el('strong', check.metadata.trialId),
          el(
            'span',
            `SOP ${{ stationary: 1, small: 2, overlap: 3 }[check.metadata.scenario]} · ${shortDate(check.metadata.startedAt)} · ${check.frames.filter((f) => f.reference?.reviewed).length} photos reviewed`,
          ),
        );
        b.onclick = () => show('results', { trial: check.id });
        $('recentChecksList').append(b);
      });
    } catch (error) {
      setText('nextStepHelp', 'Could not read saved research data: ' + error.message);
    }
  }
  function sync(force = false) {
    if (!force && performance.now() - lastSync < 200) return;
    lastSync = performance.now();
    const s = api.state(),
      photos = [...api.collector.sessions.values()].reduce((n, row) => n + row.frameCount, 0),
      approved = knownReviews.filter((r) => r.status === 'approved').length,
      rejected = knownReviews.filter((r) => r.status === 'rejected').length,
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
    setText('overviewPhotos', photos);
    setText('overviewReviewed', approved);
    setText('overviewChecks', knownChecks.length);
    let title = 'Collect your first photos.',
      help = 'Play one race. Your photos will appear in Dataset.',
      button = 'Play & collect',
      action = () => show('play');
    const awaiting = knownChecks.find((c) =>
      c.frames.some((f) => f.image && !f.reference?.reviewed),
    );
    if (awaiting) {
      title = 'Review your latest check.';
      help = 'Mark the hand points on its source photos to measure position accuracy.';
      button = 'Review check';
      action = () => show('results', { trial: awaiting.id });
    } else if (photos > approved + rejected) {
      title = 'Check your collected photos.';
      help = 'Open Dataset to correct labels and approve usable photos.';
      button = 'Review photos';
      action = () => show('dataset');
    } else if (photos) {
      title = 'Measure an SOP.';
      help = 'Choose a guided check to compare the same frames with each feature on and off.';
      button = 'Run a check';
      action = () => show('tests');
    }
    setText('nextStepTitle', title);
    setText('nextStepHelp', help);
    setText('nextStepButton', button);
    nextAction = action;
  }
  void refresh();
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
