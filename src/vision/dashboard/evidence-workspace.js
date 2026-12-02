import '../../styles/evidence-simplified.css';
import { buildEvidencePdf, buildDefensePack } from './report.js';
import { $, el, saveBlob, shortDate } from './ui.js';

const scenarioNumber = { stationary: 1, small: 2, overlap: 3 };
const diagram = [
  [0.5, 0.9],
  [0.3, 0.75],
  [0.2, 0.6],
  [0.15, 0.47],
  [0.12, 0.35],
  [0.34, 0.6],
  [0.34, 0.4],
  [0.34, 0.25],
  [0.34, 0.13],
  [0.5, 0.57],
  [0.5, 0.34],
  [0.5, 0.18],
  [0.5, 0.05],
  [0.66, 0.6],
  [0.66, 0.4],
  [0.66, 0.25],
  [0.66, 0.14],
  [0.8, 0.68],
  [0.82, 0.52],
  [0.82, 0.4],
  [0.82, 0.3],
];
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
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];
export function initEvidenceWorkspace(api) {
  const embedded = new URLSearchParams(location.search).get('embedded') === '1';
  document.body.classList.add('simpleEvidence');
  document.body.dataset.embedded = String(embedded);
  let tab = 'review',
    run = null,
    report = null,
    photos = [],
    photoIndex = 0,
    playing = false,
    timer = null,
    paintGeneration = 0,
    cache = new Map();
  const main = document.querySelector('main'),
    workspace = $('evidenceWorkspace'),
    toolbar = document.querySelector('.toolbar');
  const nav = el('nav', null, 'evidenceTabs');
  nav.setAttribute('aria-label', 'Evidence steps');
  nav.innerHTML =
    '<div class="evidenceTabChoices"><button data-evidence-tab="review" aria-pressed="true">1 · Mark photos</button><button data-evidence-tab="compare" aria-pressed="false">2 · Compare results</button><button data-evidence-tab="history" aria-pressed="false">Saved tests</button></div><div class="reportActions"><button id="downloadEvidencePdf" disabled>PDF report</button><button id="downloadDefensePack" class="primary" disabled>Defense pack</button></div>';
  main.prepend(nav);
  nav.append($('modelBadge'));
  document.querySelector('.intro').hidden = true;
  document.querySelector('.steps').hidden = true;
  const researchNotes = el('details', null, 'evidenceMore');
  researchNotes.append(
    el('summary', 'Methods, model & limits'),
    document.querySelector('.scope'),
    document.querySelector('.notesSection'),
  );
  workspace.append(researchNotes);
  const modelDetail = $('modelFact').parentElement;
  researchNotes.append(modelDetail);
  const allMeasurements = el('details', null, 'evidenceMore');
  allMeasurements.append(
    el('summary', 'All measurements & export files'),
    document.querySelector('.detailsSection'),
    toolbar,
  );
  workspace.append(allMeasurements);
  document.querySelector('.reviewSection > p').textContent =
    'Click the named point on each hand. The next point is selected for you. Save the photo when its visible points are marked.';
  $('independentReference').parentElement.lastChild.textContent =
    'I mark points from the photo without copying predictions, and keep these photos out of training.';
  $('stationaryConfirmed').parentElement.lastChild.textContent =
    'My hands stayed still throughout this test.';
  $('reviewTitle').textContent = 'Mark the correct hand points.';
  $('saveReference').textContent = 'Save photo & continue';
  const tip = el('div', null, 'landmarkTip');
  tip.innerHTML =
    '<svg id="landmarkDiagram" viewBox="0 0 180 145" role="img" aria-label="Example hand diagram showing the selected landmark"></svg><div><strong id="landmarkName">Wrist</strong><p>Example hand · find this point in your photo.</p></div>';
  $('pointInstruction').before(tip);
  const compare = el('section', null, 'photoReplay');
  compare.innerHTML = `<div class="sectionHeading"><div><p class="eyebrow">MATCHED SOURCE PHOTOS</p><h2>See the same moment twice.</h2></div><button id="reviewReplayPhoto">Mark this photo</button></div><div class="replayControls"><button id="playReplay">Play</button><label>Speed<select id="replaySpeed"><option value="1">1×</option><option value="0.5">0.5×</option><option value="0.25">0.25×</option></select></label><label>Enhanced condition<select id="replayMethod"><option value="combined">All three features</option><option value="smoothing">Smoothing only</option><option value="crop">Crop only</option><option value="continuity">Holding only</option></select></label><label>Zoom<select id="replayZoom"><option value="1">Whole photo</option><option value="2">2×</option><option value="3">3×</option></select></label></div><div class="replayPair"><article><h3>Baseline</h3><div class="replayViewport"><canvas id="replayBaseline" width="640" height="480"></canvas></div></article><article><h3>Enhanced</h3><div class="replayViewport"><canvas id="replayEnhanced" width="640" height="480"></canvas></div></article></div><div class="replayTimeline"><input id="replaySlider" type="range" min="0" max="0" value="0" aria-label="Matched source photo timeline"/><span id="replayPosition">No photos</span></div><p id="replayNote" class="replayNote">Mark a photo first to reveal its predictions. This preserves independent reference marking.</p>`;
  document.querySelector('.resultCards').before(compare);
  const allComparisons = el('label', null, 'allComparisons');
  allComparisons.innerHTML = '<input id="showAllSops" type="checkbox"/>Show all SOP comparisons';
  document.querySelector('.resultCards').before(allComparisons);
  $('showAllSops').onchange = () => {
    document.querySelector('.resultCards').dataset.all = String($('showAllSops').checked);
  };
  const history = el('section', null, 'evidenceHistory');
  history.innerHTML =
    '<div class="sectionHeading"><h2>Find a saved test.</h2><button id="refreshCheckHistory">Refresh</button></div><div class="historyFilters"><label>Search<input id="checkHistorySearch" placeholder="Participant or test name"/></label><label>SOP<select id="checkHistoryScenario"><option value="">All SOPs</option><option value="stationary">SOP 1 · Steady hands</option><option value="small">SOP 2 · Small fingers</option><option value="overlap">SOP 3 · Overlap</option></select></label></div><div id="checkHistoryList"></div><div id="historyImportSlot"></div>';
  main.append(history);
  // The original import input/handler remains available in the history screen.
  $('historyImportSlot').append($('importCheck').parentElement);
  const resultFooter = el('div', null, 'evidenceContinue');
  resultFooter.innerHTML =
    '<button id="seeComparison" class="primary">See comparison →</button><button id="repeatEvidenceTest">Repeat this test</button>';
  document.querySelector('.reviewSection').append(resultFooter);
  const sourceEmpty = $('emptyState');
  sourceEmpty.querySelector('h2').textContent = 'Your checks will appear here.';
  sourceEmpty.querySelector('p').textContent =
    'Open SOP Tests, choose a check and start recording. When it finishes, you can mark photos here.';
  if (embedded) {
    const link = sourceEmpty.querySelector('a');
    link.textContent = 'Choose an SOP test';
    link.onclick = (e) => {
      e.preventDefault();
      parent.postMessage(
        { type: 'hoverline:evidence-repeat', scenario: 'stationary' },
        location.origin,
      );
    };
  }
  function resize() {
    if (embedded)
      parent.postMessage(
        {
          type: 'hoverline:evidence-height',
          height: Math.ceil(main.getBoundingClientRect().bottom + scrollY + 20),
        },
        location.origin,
      );
  }
  new ResizeObserver(resize).observe(main);
  function show(next) {
    tab = next;
    document.body.dataset.evidenceTab = next;
    nav
      .querySelectorAll('[data-evidence-tab]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.evidenceTab === next)));
    if (next === 'history') renderHistory();
    if (next === 'compare') void paint();
    if (next !== 'compare') pause();
    resize();
  }
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-evidence-tab]');
    if (b) show(b.dataset.evidenceTab);
  });
  $('seeComparison').onclick = () => show('compare');
  function repeat(check = run) {
    if (!check) return;
    if (embedded)
      parent.postMessage(
        {
          type: 'hoverline:evidence-repeat',
          scenario: check.metadata.scenario,
          trialId: check.metadata.trialId,
        },
        location.origin,
      );
    else location.href = './research.html#tests';
  }
  $('repeatEvidenceTest').onclick = () => repeat();
  const originalSave = $('saveReference').onclick;
  $('saveReference').onclick = async () => {
    const frame = api.photo();
    await originalSave();
    if (!frame?.reference?.reviewed) return;
    const next = api.getRun().frames.find((f) => f.image && !f.reference?.reviewed);
    if (next) api.showPhoto(next.frameId);
    else show('compare');
    if (embedded) parent.postMessage({ type: 'hoverline:evidence-reviewed' }, location.origin);
    drawDiagram();
  };
  function drawDiagram() {
    const i = Number($('referencePoint').value),
      svg = $('landmarkDiagram'),
      ns = 'http://www.w3.org/2000/svg';
    svg.replaceChildren();
    for (const [a, b] of edges) {
      const line = document.createElementNS(ns, 'line');
      for (const [key, value] of Object.entries({
        x1: diagram[a][0] * 160 + 10,
        y1: diagram[a][1] * 130 + 4,
        x2: diagram[b][0] * 160 + 10,
        y2: diagram[b][1] * 130 + 4,
        stroke: '#4a6b82',
        'stroke-width': 3,
      }))
        line.setAttribute(key, String(value));
      svg.append(line);
    }
    diagram.forEach(([x, y], index) => {
      const circle = document.createElementNS(ns, 'circle');
      for (const [key, value] of Object.entries({
        cx: x * 160 + 10,
        cy: y * 130 + 4,
        r: index === i ? 7 : 3,
        fill: index === i ? '#ffd085' : '#66849b',
      }))
        circle.setAttribute(key, String(value));
      svg.append(circle);
    });
    $('landmarkName').textContent =
      $('referencePoint').selectedOptions[0]?.textContent.replace(/^\d+ · /, '') ||
      'Choose a point';
  }
  for (const id of ['referencePoint', 'referenceHand', 'sourcePhoto'])
    $(id).addEventListener('change', () => queueMicrotask(drawDiagram));
  $('reviewPhoto').addEventListener('pointerdown', () => queueMicrotask(drawDiagram));
  $('refreshCheckHistory').onclick = async () => {
    await api.refresh();
    renderHistory();
  };
  $('checkHistorySearch').oninput = renderHistory;
  $('checkHistoryScenario').onchange = renderHistory;
  function renderHistory() {
    const search = $('checkHistorySearch').value.toLowerCase(),
      scenario = $('checkHistoryScenario').value,
      checks = api
        .checks()
        .filter(
          (c) =>
            (!scenario || c.metadata.scenario === scenario) &&
            (!search ||
              (c.metadata.trialId + ' ' + c.metadata.participantId).toLowerCase().includes(search)),
        );
    $('checkHistoryList').replaceChildren();
    if (!checks.length)
      $('checkHistoryList').append(el('p', 'No matching saved tests.', 'historyEmpty'));
    checks.forEach((check) => {
      const card = el('article', null, 'checkHistoryCard'),
        info = el('div');
      info.append(
        el('strong', check.metadata.trialId),
        el(
          'span',
          `${check.metadata.participantId} · SOP ${scenarioNumber[check.metadata.scenario]} · ${shortDate(check.metadata.startedAt)}`,
        ),
        el(
          'small',
          `${check.frames.filter((f) => f.reference?.reviewed).length} / ${check.frames.filter((f) => f.image).length} photos reviewed · ${check.metadata.detector?.backend || 'Unknown backend'}`,
        ),
      );
      const actions = el('div', null, 'historyActions');
      const open = el('button', 'Open'),
        again = el('button', 'Repeat');
      open.onclick = async () => {
        await api.open(check.id);
        show(check.frames.some((f) => f.reference?.reviewed) ? 'compare' : 'review');
      };
      again.onclick = () => repeat(check);
      actions.append(open, again);
      card.append(info, actions);
      $('checkHistoryList').append(card);
    });
  }
  function pause() {
    playing = false;
    clearTimeout(timer);
    $('playReplay').textContent = 'Play';
  }
  function schedule() {
    if (!playing || photos.length < 2) return;
    if (photoIndex >= photos.length - 1) {
      pause();
      return;
    }
    const delay =
      (photos[photoIndex + 1].timestampMs - photos[photoIndex].timestampMs) /
      Number($('replaySpeed').value);
    timer = setTimeout(
      async () => {
        photoIndex++;
        $('replaySlider').value = String(photoIndex);
        await paint();
        schedule();
      },
      Math.max(25, delay),
    );
  }
  $('playReplay').onclick = () => {
    if (playing) {
      pause();
      return;
    }
    if (!photos.length) return;
    if (photoIndex >= photos.length - 1) photoIndex = 0;
    playing = true;
    $('playReplay').textContent = 'Pause';
    void paint();
    schedule();
  };
  $('replaySlider').oninput = () => {
    pause();
    photoIndex = Number($('replaySlider').value);
    void paint();
  };
  for (const id of ['replayMethod', 'replaySpeed'])
    $(id).onchange = () => {
      pause();
      void paint();
    };
  $('replayZoom').onchange = () => {
    for (const id of ['replayBaseline', 'replayEnhanced'])
      $(id).style.transform = `scale(${$('replayZoom').value})`;
  };
  compare.querySelectorAll('.replayViewport').forEach(
    (viewport) =>
      (viewport.onpointermove = (e) => {
        if ($('replayZoom').value === '1') return;
        const box = viewport.getBoundingClientRect(),
          origin = `${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`;
        for (const id of ['replayBaseline', 'replayEnhanced']) $(id).style.transformOrigin = origin;
      }),
  );
  $('reviewReplayPhoto').onclick = () => {
    if (photos[photoIndex]) api.showPhoto(photos[photoIndex].frameId);
    show('review');
  };
  async function paint() {
    const f = photos[photoIndex],
      generation = ++paintGeneration;
    if (!f) return;
    if (!cache.has(f.frameId))
      cache.set(
        f.frameId,
        new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(Error('Photo could not be opened.'));
          image.src = f.image;
        }),
      );
    try {
      const image = await cache.get(f.frameId);
      if (generation !== paintGeneration) return;
      const paired = api.replay().find((row) => row.frameId === f.frameId),
        method = $('replayMethod').value;
      for (const [id, variant] of [
        ['replayBaseline', 'raw'],
        ['replayEnhanced', method],
      ]) {
        const canvas = $(id),
          ctx = canvas.getContext('2d');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        ctx.drawImage(image, 0, 0);
        const scale = canvas.width / 640;
        if (f.reference?.reviewed) {
          for (const h of paired?.variants[variant]?.hands || [])
            for (const p of h.points) {
              if (!p) continue;
              ctx.fillStyle =
                p.state === 'held' ? '#ffb975' : variant === 'raw' ? '#8bb7ff' : '#7ef1c4';
              ctx.beginPath();
              ctx.arc(p.x * canvas.width, p.y * canvas.height, 4 * scale, 0, Math.PI * 2);
              ctx.fill();
            }
          for (const h of f.reference.hands)
            for (const p of h.points) {
              if (!p?.visible) continue;
              ctx.strokeStyle = '#ffd085';
              ctx.lineWidth = 2 * scale;
              ctx.beginPath();
              ctx.arc(p.x * canvas.width, p.y * canvas.height, 7 * scale, 0, Math.PI * 2);
              ctx.stroke();
            }
        }
      }
      $('replayPosition').textContent =
        `Photo ${photoIndex + 1} / ${photos.length} · ${((f.timestampMs - run.frames[0].timestampMs) / 1000).toFixed(2)}s`;
      $('replayNote').textContent = f.reference?.reviewed
        ? 'Blue = baseline · green = enhanced detection · orange = held estimate · gold rings = your reference marks.'
        : 'Predictions stay hidden until this photo is reviewed. Select Mark this photo to continue.';
      $('replaySlider').value = String(photoIndex);
    } catch (error) {
      $('replayNote').textContent = error.message;
      pause();
    }
  }
  $('downloadEvidencePdf').onclick = () => {
    if (run) saveBlob(buildEvidencePdf(api.report()), 'Hoverline_SOP_Report.pdf');
  };
  $('downloadDefensePack').onclick = async () => {
    if (!run) return;
    const b = $('downloadDefensePack');
    b.disabled = true;
    b.textContent = 'Preparing…';
    try {
      saveBlob(
        await buildDefensePack(run, api.report()),
        'Hoverline_Defense_Evidence.zip',
        'application/zip',
      );
    } catch (error) {
      $('pageStatus').textContent = 'Could not export: ' + error.message;
    } finally {
      b.disabled = false;
      b.textContent = 'Defense pack';
    }
  };
  const observer = new MutationObserver(() => drawDiagram());
  observer.observe($('pointInstruction'), { childList: true, characterData: true, subtree: true });
  show(
    new URLSearchParams(location.search).get('view') === 'history'
      ? 'history'
      : new URLSearchParams(location.search).get('view') === 'compare'
        ? 'compare'
        : 'review',
  );
  return {
    update(value, analysis) {
      if (!value) {
        pause();
        run = null;
        photos = [];
        cache = new Map();
        $('downloadEvidencePdf').disabled = $('downloadDefensePack').disabled = true;
        if (tab === 'history') renderHistory();
        return;
      }
      if (value !== run) {
        pause();
        photos = value.frames.filter((f) => f.image);
        photoIndex = 0;
        cache = new Map();
        $('replayMethod').value = { stationary: 'smoothing', small: 'crop', overlap: 'continuity' }[
          value.metadata.scenario
        ];
      }
      run = value;
      report = analysis;
      document.querySelector('.resultCards').dataset.scenario = value.metadata.scenario;
      if (tab === 'history') renderHistory();
      photos = value.frames.filter((f) => f.image);
      $('downloadEvidencePdf').disabled = $('downloadDefensePack').disabled = false;
      $('replaySlider').max = String(Math.max(0, photos.length - 1));
      $('playReplay').disabled = !photos.length;
      $('seeComparison').disabled = !analysis.reviewedFrames;
      document
        .querySelectorAll('.pairLabel')
        .forEach((p) => (p.textContent = p.textContent.replace(/PCK/g, 'reviewed-point accuracy')));
      document
        .querySelectorAll('.resultCards .explain')
        .forEach((p) => p.classList.add('advancedExplanation'));
      queueMicrotask(() => {
        drawDiagram();
        if (tab === 'compare') void paint();
        resize();
      });
    },
    show,
  };
}
