import {
  labelsFromFrame,
  boxFor,
  validateLabels,
  poseText,
  datasetReadiness,
  checkImageSplits,
  POINT_NAMES,
} from './data.js';
import { makeZip } from '../zip.js';
import { $, el, saveBlob, shortDate } from './ui.js';

export class DatasetPanel {
  constructor(root, api, db, onUpdate) {
    Object.assign(this, {
      root,
      api,
      db,
      onUpdate,
      sessions: [],
      frames: [],
      reviews: [],
      assignments: {},
      page: 0,
      urls: [],
      editorGeneration: 0,
    });
    root.innerHTML = `<div class="datasetSummary"><span class="statusPill" id="datasetCount">No photos yet</span><span id="datasetApprovedCount" class="statusPill">0 approved</span><button id="refreshDataset" class="textButton">Refresh photos</button></div><div class="panelToolbar"><label>Race session<select id="datasetSession"></select></label><label class="smallField">Show<select id="datasetFilter"><option value="unreviewed">Needs review</option><option value="all">All photos</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="missing">No hands predicted</option></select></label></div><p id="datasetMessage" class="panelNotice">Play a race to collect photos.</p><div id="datasetGrid" class="photoGrid"></div><div class="galleryPagination"><button id="datasetPrevious">← Previous</button><span id="datasetPageLabel"></span><button id="datasetNext">Next →</button></div><details class="workspaceDetails"><summary>Prepare a training dataset</summary><div class="panelToolbar"><label>Use this participant’s sessions for<select id="participantSplit"><option value="">Choose a split</option><option value="train">Training</option><option value="val">Validation</option><option value="test">Reserved test data</option></select></label><button id="exportReviewedDataset" class="primary" disabled>Download training dataset</button><button id="exportReviewBackup" disabled>Back up reviewed labels</button></div><p id="datasetReadiness" class="panelNotice">Approve photos, then assign different participants to training and validation.</p></details>`;
    this.dialog = el('dialog', null, 'workspaceDialog labelEditor');
    this.dialog.id = 'datasetEditor';
    this.dialog.innerHTML = `<div class="dialogHeading"><div><span class="statusPill">TRAINING PHOTO</span><h2 id="editorTitle">Check the labels</h2></div><button id="closeDatasetEditor" aria-label="Close photo editor">×</button></div><div class="editorLayout"><div><div class="editorStage"><canvas id="labelCanvas" width="640" height="480" aria-label="Edit training hand landmarks and boxes"></canvas></div><p class="editorHint">Drag a point to correct it. Choose Box to draw the hand boundary.</p><label>Zoom<select id="labelZoom"><option value="1">Whole photo</option><option value="2">2× around selected point</option><option value="3">3× around selected point</option></select></label></div><div class="editorControls"><div class="rowFields"><label>Hands in photo<select id="labelHandCount"><option value="0">No hands</option><option value="1">One hand</option><option value="2">Two hands</option></select></label><label>Edit<select id="labelTool"><option value="point">Hand points</option><option value="box">Hand box</option></select></label></div><div class="rowFields"><label>Hand<select id="labelHand"><option value="0">Hand A</option><option value="1">Hand B</option></select></label><label>Landmark<select id="labelPoint"></select></label></div><label>Selected point is<select id="labelVisibility"><option value="2">Visible</option><option value="1">Hidden · position annotated</option><option value="0">Not labelled</option></select></label><button id="allPointsVisible">This hand’s labelled points are all visible</button><p id="editorPointStatus">Check the predicted points before approval.</p><label class="checkRow"><input id="confirmPhotoLabels" type="checkbox"/>I checked the hand count, points, visibility and boxes in this photo.</label><div class="actions"><button id="approvePhoto" class="primary" disabled>Approve & next</button><button id="rejectPhoto">Reject photo</button><button id="savePhotoDraft">Save edits for later</button></div><p id="editorStatus" role="status" aria-live="polite">Amber points need visibility review. Green points are marked visible.</p></div></div>`;
    document.body.append(this.dialog);
    POINT_NAMES.forEach((name, i) => {
      const o = el('option', name);
      o.value = String(i);
      $('labelPoint').append(o);
    });
    $('refreshDataset').onclick = () => void this.refresh();
    $('datasetSession').onchange = () => void this.loadSession();
    $('datasetFilter').onchange = () => {
      this.page = 0;
      this.renderGrid();
    };
    $('datasetPrevious').onclick = () => {
      this.page--;
      this.renderGrid();
    };
    $('datasetNext').onclick = () => {
      this.page++;
      this.renderGrid();
    };
    $('closeDatasetEditor').onclick = () => this.dialog.close();
    this.dialog.addEventListener('close', () => {
      if (this.dirty && this.savingGeneration !== this.editorGeneration)
        void this.saveReview('unreviewed', false).catch(() => {});
      this.bitmap?.close();
      this.bitmap = null;
      this.editorGeneration++;
    });
    $('confirmPhotoLabels').onchange = () => {
      $('approvePhoto').disabled = !$('confirmPhotoLabels').checked;
    };
    $('labelHandCount').onchange = () => {
      this.edit();
      const n = Number($('labelHandCount').value);
      this.draft.hands = Array.from(
        { length: n },
        (_, i) =>
          this.draft.hands[i] || {
            points: Array.from({ length: 21 }, () => ({ x: 0, y: 0, v: 0 })),
            box: null,
            manualBox: false,
          },
      );
      this.updateEditor();
      this.drawEditor();
    };
    for (const id of ['labelHand', 'labelPoint'])
      $(id).onchange = () => {
        this.updateEditor();
        this.zoom();
        this.drawEditor();
      };
    $('labelVisibility').onchange = () => {
      const h = this.currentHand();
      if (!h) return;
      this.edit();
      h.points[Number($('labelPoint').value)].v = Number($('labelVisibility').value);
      if (!h.manualBox) h.box = boxFor(h.points);
      this.updateEditor();
      this.drawEditor();
    };
    $('allPointsVisible').onclick = () => {
      const h = this.currentHand();
      if (!h) return;
      this.edit();
      h.points.forEach((p) => {
        if (p.v > 0) p.v = 2;
      });
      this.updateEditor();
      this.drawEditor();
    };
    $('labelZoom').onchange = () => this.zoom();
    $('approvePhoto').onclick = () => void this.saveReview('approved', true);
    $('rejectPhoto').onclick = () => void this.saveReview('rejected', true);
    $('savePhotoDraft').onclick = () => void this.saveReview('unreviewed', false);
    $('participantSplit').onchange = async () => {
      const session = this.sessions.find((s) => s.id === $('datasetSession').value);
      if (!session) return;
      this.assignments[session.participantId] = $('participantSplit').value;
      await this.db.saveSetting('participant-splits', this.assignments);
      this.renderReadiness();
    };
    $('exportReviewedDataset').onclick = () => void this.exportDataset(false);
    $('exportReviewBackup').onclick = () => void this.exportDataset(true);
    const canvas = $('labelCanvas');
    let drag = null;
    const point = (event) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (event.clientY - r.top) / r.height)),
      };
    };
    const apply = (p) => {
      const h = this.currentHand();
      if (!h || !drag) return;
      this.edit();
      if (drag.tool === 'box') {
        const x0 = Math.min(drag.start.x, p.x),
          y0 = Math.min(drag.start.y, p.y),
          x1 = Math.max(drag.start.x, p.x),
          y1 = Math.max(drag.start.y, p.y);
        h.box = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
        h.manualBox = true;
      } else {
        h.points[drag.index] = { ...p, v: Number($('labelVisibility').value) || 2 };
        if (!h.manualBox) h.box = boxFor(h.points);
      }
      this.drawEditor();
    };
    canvas.onpointerdown = (e) => {
      if (!this.bitmap || !this.currentHand()) return;
      canvas.setPointerCapture(e.pointerId);
      const p = point(e),
        h = this.currentHand();
      let index = Number($('labelPoint').value),
        nearest = 0.035;
      h.points.forEach((q, i) => {
        const d = q.v > 0 ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity;
        if (d < nearest) {
          index = i;
          nearest = d;
        }
      });
      $('labelPoint').value = String(index);
      drag = { tool: $('labelTool').value, start: p, index };
      apply(p);
    };
    canvas.onpointermove = (e) => {
      if (drag) apply(point(e));
    };
    canvas.onpointerup = (e) => {
      if (!drag) return;
      apply(point(e));
      drag = null;
      this.updateEditor();
    };
    canvas.onpointercancel = () => {
      drag = null;
    };
  }
  key(sessionId, index) {
    return sessionId + ':' + index;
  }
  reviewFor(frame) {
    return this.reviews.find((r) => r.sessionId === frame.sessionId && r.index === frame.index);
  }
  async refresh() {
    try {
      await this.api.collector.ready;
      await this.api.collector.queue;
      this.sessions = (await this.api.collector.store.list()).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      );
      this.reviews = await this.db.all('reviews');
      this.assignments = await this.db.setting('participant-splits', {});
      const old = $('datasetSession').value;
      $('datasetSession').replaceChildren();
      for (const s of this.sessions) {
        const o = el(
          'option',
          `${s.participantId} · ${shortDate(s.createdAt)} · ${s.frameCount} photos`,
        );
        o.value = s.id;
        $('datasetSession').append(o);
      }
      if (this.sessions.some((s) => s.id === old)) $('datasetSession').value = old;
      await this.loadSession();
    } catch (error) {
      $('datasetMessage').textContent = 'Could not open photos: ' + error.message;
    }
  }
  async loadSession() {
    const id = $('datasetSession').value;
    this.frames = id ? await this.api.collector.store.frames(id) : [];
    this.page = 0;
    const session = this.sessions.find((s) => s.id === id);
    $('participantSplit').value = this.assignments[session?.participantId] || '';
    this.renderGrid();
    this.renderReadiness();
  }
  filtered() {
    const filter = $('datasetFilter').value;
    return this.frames.filter(
      (f) =>
        filter === 'all' ||
        (filter === 'missing' && !(f.rawHands || []).length) ||
        (this.reviewFor(f)?.status || 'unreviewed') === filter,
    );
  }
  renderGrid() {
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
    const selected = this.filtered(),
      pages = Math.max(1, Math.ceil(selected.length / 24));
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    $('datasetGrid').replaceChildren();
    selected.slice(this.page * 24, this.page * 24 + 24).forEach((frame) => {
      const card = el('button', null, 'photoCard'),
        img = document.createElement('img'),
        url = URL.createObjectURL(frame.image);
      this.urls.push(url);
      img.src = url;
      img.alt = `Race photo ${frame.index + 1}`;
      img.loading = 'lazy';
      const footer = el('div', null, 'photoCardFooter'),
        state = this.reviewFor(frame)?.status || 'unreviewed',
        pill = el(
          'span',
          state === 'unreviewed' ? 'Needs review' : state === 'approved' ? 'Approved' : 'Rejected',
          'statusPill',
        );
      pill.dataset.state = state;
      footer.append(el('span', 'Photo ' + (frame.index + 1)), pill);
      card.append(img, footer);
      card.onclick = () => void this.openEditor(frame);
      $('datasetGrid').append(card);
    });
    const total = this.sessions.reduce((n, s) => n + s.frameCount, 0),
      approved = this.reviews.filter(
        (r) => r.status === 'approved' && this.sessions.some((s) => s.id === r.sessionId),
      ).length;
    $('datasetCount').textContent = `${total} collected photos`;
    $('datasetApprovedCount').textContent = `${approved} approved`;
    $('datasetMessage').hidden = selected.length > 0;
    $('datasetMessage').textContent = !total
      ? 'Play a race to collect your first photos.'
      : !this.frames.length
        ? 'Choose a saved race session.'
        : 'No photos match this filter. Try All photos.';
    $('datasetPageLabel').textContent =
      `Page ${this.page + 1} of ${pages} · ${selected.length} photos`;
    $('datasetPrevious').disabled = this.page === 0;
    $('datasetNext').disabled = this.page >= pages - 1;
  }
  async openEditor(frame) {
    const generation = ++this.editorGeneration;
    this.frame = frame;
    const saved = this.reviewFor(frame),
      session = this.sessions.find((s) => s.id === frame.sessionId);
    this.draft = saved
      ? structuredClone(saved)
      : {
          sessionId: frame.sessionId,
          index: frame.index,
          participantId: session?.participantId || 'unknown',
          status: 'unreviewed',
          hands: labelsFromFrame(frame),
        };
    this.dirty = false;
    $('confirmPhotoLabels').checked = false;
    $('approvePhoto').disabled = true;
    $('labelHand').value = '0';
    $('labelPoint').value = '0';
    $('labelZoom').value = '1';
    $('labelTool').value = 'point';
    $('labelCanvas').style.transform = 'none';
    $('labelCanvas').dataset.ready = 'false';
    $('editorTitle').textContent = `Photo ${frame.index + 1} · check the hand labels`;
    $('editorStatus').textContent =
      'Amber = annotated hidden / provisional. Green = visible. Check visibility before approval.';
    if (!this.dialog.open) this.dialog.showModal();
    this.bitmap?.close();
    this.bitmap = null;
    try {
      const bitmap = await createImageBitmap(frame.image);
      if (generation !== this.editorGeneration) {
        bitmap.close();
        return;
      }
      this.bitmap = bitmap;
      this.updateEditor();
      this.drawEditor();
    } catch (error) {
      $('editorStatus').textContent = 'Could not display this photo: ' + error.message;
    }
  }
  currentHand() {
    return this.draft?.hands[Number($('labelHand').value)];
  }
  edit() {
    this.dirty = true;
    $('confirmPhotoLabels').checked = false;
    $('approvePhoto').disabled = true;
  }
  updateEditor() {
    const hands = this.draft.hands;
    $('labelHandCount').value = String(hands.length);
    if (Number($('labelHand').value) >= hands.length) $('labelHand').value = '0';
    $('labelHand').options[1].disabled = hands.length < 2;
    for (const id of [
      'labelHand',
      'labelPoint',
      'labelVisibility',
      'allPointsVisible',
      'labelTool',
    ])
      $(id).disabled = !hands.length;
    const h = this.currentHand(),
      p = h?.points[Number($('labelPoint').value)];
    if (p) $('labelVisibility').value = String(p.v);
    $('editorPointStatus').textContent = h
      ? `${h.points.filter((p) => p.v > 0).length} / 21 points labelled · ${h.points.filter((p) => p.v === 2).length} marked visible.`
      : 'This will be a verified no-hand training photo.';
  }
  zoom() {
    const p = this.currentHand()?.points[Number($('labelPoint').value)],
      canvas = $('labelCanvas');
    canvas.style.transformOrigin = p?.v ? `${p.x * 100}% ${p.y * 100}%` : '50% 50%';
    canvas.style.transform = `scale(${$('labelZoom').value})`;
  }
  drawEditor() {
    if (!this.bitmap) return;
    const canvas = $('labelCanvas'),
      ctx = canvas.getContext('2d');
    canvas.width = this.bitmap.width;
    canvas.height = this.bitmap.height;
    ctx.drawImage(this.bitmap, 0, 0);
    const scale = canvas.width / 640;
    this.draft.hands.forEach((h, j) => {
      ctx.strokeStyle = j === Number($('labelHand').value) ? '#8ce9ff' : '#61859e';
      ctx.lineWidth = 2 * scale;
      if (h.box) {
        const [x, y, w, height] = h.box;
        ctx.strokeRect(
          (x - w / 2) * canvas.width,
          (y - height / 2) * canvas.height,
          w * canvas.width,
          height * canvas.height,
        );
      }
      h.points.forEach((p, i) => {
        if (!p.v) return;
        ctx.fillStyle = p.v === 2 ? '#89eac1' : '#ffc583';
        ctx.beginPath();
        ctx.arc(
          p.x * canvas.width,
          p.y * canvas.height,
          (j === Number($('labelHand').value) && i === Number($('labelPoint').value) ? 7 : 4) *
            scale,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      });
    });
    canvas.dataset.ready = 'true';
  }
  async saveReview(status, advance) {
    const generation = this.editorGeneration;
    if (this.savingGeneration === generation) return;
    this.savingGeneration = generation;
    try {
      if (status === 'approved') {
        if (!$('confirmPhotoLabels').checked)
          throw Error('Check the labels, then tick the confirmation.');
        validateLabels(this.draft.hands);
      }
      const record = {
        ...structuredClone(this.draft),
        status,
        reviewedAt: new Date().toISOString(),
        groundTruth: status === 'approved',
        purpose: 'training labels; never SOP reference annotations',
      };
      await this.db.put('reviews', record);
      const i = this.reviews.findIndex(
        (r) => r.sessionId === record.sessionId && r.index === record.index,
      );
      if (i < 0) this.reviews.push(record);
      else this.reviews[i] = record;
      this.renderGrid();
      this.renderReadiness();
      this.onUpdate();
      if (generation !== this.editorGeneration) return;
      this.draft = record;
      this.dirty = false;
      $('editorStatus').textContent =
        status === 'approved'
          ? 'Approved. Labels saved.'
          : status === 'rejected'
            ? 'Photo rejected.'
            : 'Edits saved. This photo still needs approval.';
      const prior = record.index;
      if (advance) {
        const next =
          this.filtered().find((f) => f.index > prior) ||
          this.filtered().find((f) => f.index !== prior);
        if (next) await this.openEditor(next);
        else this.dialog.close();
      }
    } catch (error) {
      if (generation === this.editorGeneration) $('editorStatus').textContent = error.message;
    } finally {
      if (this.savingGeneration === generation) this.savingGeneration = null;
    }
  }
  records() {
    return this.reviews.filter((r) => this.sessions.some((s) => s.id === r.sessionId));
  }
  renderReadiness() {
    try {
      const state = datasetReadiness(this.records(), this.assignments);
      $('exportReviewedDataset').disabled = !state.ready;
      $('exportReviewBackup').disabled = !state.approved;
      $('datasetReadiness').textContent = state.ready
        ? `Ready to export · ${state.counts.train} training, ${state.counts.val} validation, ${state.counts.test} reserved test photos.`
        : !state.approved
          ? 'Next: approve your usable photos.'
          : state.counts.unassigned
            ? 'Next: assign the approved photos’ participants to a split.'
            : 'Next: add approved training and validation photos from different participants. All sessions from one participant stay together.';
    } catch (error) {
      $('datasetReadiness').textContent = error.message;
      $('exportReviewedDataset').disabled = true;
    }
  }
  async exportDataset(backup) {
    const button = $(backup ? 'exportReviewBackup' : 'exportReviewedDataset');
    button.disabled = true;
    try {
      const records = this.records().filter((r) => r.status === 'approved'),
        readiness = datasetReadiness(records, this.assignments);
      if (!backup && !readiness.ready)
        throw Error('Training and validation need approved photos from different participants.');
      const entries = [],
        manifest = [],
        imageSplits = [];
      let sessionNumber = 0;
      for (const session of this.sessions) {
        const approved = records.filter((r) => r.sessionId === session.id);
        if (!approved.length) continue;
        const frames = await this.api.collector.store.frames(session.id);
        sessionNumber++;
        for (const r of approved) {
          const frame = frames.find((f) => f.index === r.index);
          if (!frame) throw Error('A reviewed source photo is missing. Refresh the gallery.');
          const split = this.assignments[r.participantId] || 'unassigned',
            stem = `session${sessionNumber}_${String(r.index).padStart(6, '0')}`,
            image = backup ? `reviewed/images/${stem}.jpg` : `images/${split}/${stem}.jpg`,
            label = backup ? `reviewed/labels/${stem}.txt` : `labels/${split}/${stem}.txt`;
          entries.push(
            { name: image, content: frame.image },
            { name: label, content: poseText(r.hands) },
          );
          imageSplits.push({ image: frame.image, split });
          manifest.push({
            image,
            label,
            participantId: r.participantId,
            sessionId: r.sessionId,
            sourceIndex: r.index,
            split,
            status: 'manually approved training labels',
            negative: r.hands.length === 0,
            reviewedAt: r.reviewedAt,
          });
        }
      }
      if (!backup) {
        const hashes = await checkImageSplits(imageSplits);
        manifest.forEach((record, i) => {
          record.imageSha256 = hashes[i];
        });
      }
      entries.push(
        {
          name: 'session-context.json',
          content: JSON.stringify(
            this.sessions.filter((s) => records.some((r) => r.sessionId === s.id)),
            null,
            2,
          ),
        },
        { name: 'review-manifest.json', content: JSON.stringify(manifest, null, 2) },
        { name: 'reviews.json', content: JSON.stringify(records, null, 2) },
        {
          name: 'README.txt',
          content:
            'Manually approved Hoverline training labels. Evaluation checks and their independent reference photos are excluded. One participant stays in one split. Landmark order: wrist, then thumb, index, middle, ring, little finger (four landmarks each). Review visibility and hand boxes before training. This export does not train a model.',
        },
      );
      if (!backup)
        entries.push({
          name: 'data.yaml',
          content: `train: images/train\nval: images/val\n${readiness.counts.test ? 'test: images/test\n' : ''}kpt_shape: [21, 3]\nflip_idx: [${Array.from({ length: 21 }, (_, i) => i).join(', ')}]\nnames:\n  0: hand\n`,
        });
      saveBlob(
        await makeZip(entries),
        backup ? 'Hoverline_Reviewed_Labels.zip' : 'Hoverline_Ready_Training_Dataset.zip',
        'application/zip',
      );
      $('datasetReadiness').textContent =
        'Download ready. Keep a copy of the review manifest with your training run.';
    } catch (error) {
      $('datasetReadiness').textContent = error.message;
    } finally {
      const message = $('datasetReadiness').textContent;
      this.renderReadiness();
      $('datasetReadiness').textContent = message;
    }
  }
}
