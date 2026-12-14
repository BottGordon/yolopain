import { parseTrainingCsv } from './data.js';
import { $, el, shortDate } from './ui.js';
const endpoint = 'http://127.0.0.1:8000';
export class TrainingPanel {
  constructor(root, api, db) {
    Object.assign(this, { root, api, db, connected: false, model: null, log: null });
    root.innerHTML = `<section class="modelCard"><span id="modelConnection" class="statusPill">Checking local helper…</span><h2 id="modelTitle">Trained YOLOv26 Model · checkpoint needed</h2><p id="modelHelp">The active 21-keypoint checkpoint supplies the hand landmarks that drive gameplay. Select another verified hand-pose checkpoint here to replace it.</p><div class="modelActions"><button id="checkModelConnection">Check connection</button><label class="filePick">Choose best.pt<input id="chooseModelFile" type="file" accept=".pt" disabled/></label><button id="useConnectedModel" class="primary" disabled>Use this model</button></div><p id="modelActionStatus" role="status" aria-live="polite"></p><details id="helperInstructions" class="workspaceDetails"><summary>How to start the local helper</summary><ol class="helperSteps"><li>In your extracted Hoverline folder, open <strong>Start-YOLO.cmd</strong> on Windows.</li><li>Let setup finish and leave that terminal open.</li><li>Return here and select <strong>Check connection</strong>. If the bundled checkpoint appears, select <strong>Use this model</strong>. Choose a file only to switch to another checkpoint.</li></ol><p>On macOS or Linux, run <code>npm run yolo</code> from the project folder. The first setup installs the Python dependencies.</p></details><details class="workspaceDetails"><summary>Model details</summary><p id="connectedModelDetails">No model connected.</p></details></section><section class="trainingLog"><div class="sectionHeading"><div><p class="eyebrow">TRAINED YOLOv26 MODEL · TRAINING RECORD</p><h2>Training progress</h2></div><label class="filePick">Import results.csv<input id="importTrainingLog" type="file" accept=".csv,text/csv"/></label></div><p id="trainingLogStatus" class="panelNotice">Import the actual results.csv from the Trained YOLOv26 Model run. No training metrics are assumed or generated here.</p><div class="modelActions"><button id="refreshTrainingLog">Read local training log</button><label class="checkRow"><input id="autoRefreshTrainingLog" type="checkbox"/>Refresh every five seconds while this dialog is open</label></div><div id="trainingLogView" hidden><div class="trainingFacts"><article><span>Last recorded epoch</span><strong id="lastTrainingEpoch">—</strong></article><article><span>Completed rows in this log</span><strong id="trainingEpochRows">—</strong></article><article><span>Latest selected metric</span><strong id="lastTrainingMetric">—</strong></article></div><label>Metric to view<select id="trainingMetric"></select></label><svg id="trainingChart" class="trainingChart" viewBox="0 0 800 285" role="img" aria-label="Actual imported training metric by epoch"></svg><p id="trainingMetricCaption" class="editorHint"></p></div></section>`;
    $('checkModelConnection').onclick = () => void this.checkConnection();
    $('chooseModelFile').onchange = (e) => void this.upload(e.target.files[0]);
    $('useConnectedModel').onclick = async () => {
      if (!this.model) return;
      $('useConnectedModel').disabled = true;
      $('modelActionStatus').textContent = 'Starting the camera with this model…';
      try {
        await api.useYolo();
        $('modelActionStatus').textContent = api.state().running
          ? 'Model selected. Open SOP Tests to run a real check.'
          : 'Camera did not start. Check Camera setup for the error.';
      } finally {
        $('useConnectedModel').disabled = !this.model;
      }
    };
    $('importTrainingLog').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        if (f.size > 10 * 1024 * 1024) throw Error('Choose a CSV smaller than 10 MB.');
        await this.loadLog(await f.text(), f.name, 'Imported training log');
      } catch (error) {
        $('trainingLogStatus').textContent = error.message;
      } finally {
        e.target.value = '';
      }
    };
    $('refreshTrainingLog').onclick = () => void this.readLiveLog();
    $('trainingMetric').onchange = () => this.chart();
    this.timer = setInterval(() => {
      if ($('autoRefreshTrainingLog').checked && root.closest('dialog').open)
        void this.readLiveLog();
    }, 5000);
    addEventListener('beforeunload', () => clearInterval(this.timer));
  }
  async refresh() {
    if (!this.log) {
      const saved = await this.db.setting('last-training-log');
      if (saved) {
        this.log = saved;
        this.showLog();
      }
    }
    await this.checkConnection();
  }
  async checkConnection() {
    $('checkModelConnection').disabled = true;
    try {
      const response = await fetch(endpoint + '/status', { signal: AbortSignal.timeout(2500) });
      if (!response.ok) throw Error('Helper did not respond.');
      const value = await response.json();
      this.connected = true;
      this.model = value.model || null;
      $('modelConnection').textContent = this.model
        ? 'Trained YOLOv26 Model checkpoint · 21 landmarks'
        : 'Trained YOLOv26 Model · helper connected, checkpoint needed';
      $('modelConnection').dataset.state = this.model ? 'ready' : 'pending';
      $('modelTitle').textContent = this.model
        ? 'Trained YOLOv26 Model · ' + this.model.checkpoint
        : 'Trained YOLOv26 Model · choose a compatible checkpoint.';
      $('modelHelp').textContent = this.model
        ? 'Compatible checkpoint detected for the Trained YOLOv26 Model. Select Use this model to activate it.'
        : 'Choose the trained YOLOv26-Pose best.pt or last.pt checkpoint. The helper checks whether it outputs 21 hand points.';
      $('connectedModelDetails').textContent = this.model
        ? `Architecture recorded: ${this.model.architectureConfig || 'unknown'} · device: ${this.model.device} · SHA-256: ${this.model.modelSha256}. Verify architecture against the original training configuration.`
        : value.error || 'No model is loaded.';
    } catch {
      this.connected = false;
      this.model = null;
      $('modelConnection').textContent = 'Local helper is off';
      $('modelConnection').dataset.state = 'pending';
      $('modelTitle').textContent = 'Trained YOLOv26 Model · connect local helper.';
      $('modelHelp').textContent =
        'Start the local helper to connect the trained YOLOv26 hand-pose checkpoint.';
    } finally {
      $('chooseModelFile').disabled = !this.connected;
      $('useConnectedModel').disabled = !this.model;
      $('checkModelConnection').disabled = false;
    }
  }
  async upload(file) {
    if (!file) return;
    $('chooseModelFile').disabled = true;
    $('useConnectedModel').disabled = true;
    try {
      if (!file.name.toLowerCase().endsWith('.pt'))
        throw Error('Choose a model file ending in .pt.');
      if (file.size > 300 * 1024 * 1024) throw Error('Choose a checkpoint smaller than 300 MB.');
      $('modelActionStatus').textContent = 'Loading and checking your model…';
      const response = await fetch(endpoint + '/model?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
          signal: AbortSignal.timeout(120000),
        }),
        value = await response.json();
      if (!response.ok) throw Error(value.detail || 'This model could not be loaded.');
      $('modelActionStatus').textContent =
        'Trained YOLOv26 Model checkpoint loaded. Select Use this model to continue.';
      await this.checkConnection();
    } catch (error) {
      $('modelActionStatus').textContent = error.message;
    } finally {
      $('chooseModelFile').disabled = !this.connected;
      $('useConnectedModel').disabled = !this.model;
      $('chooseModelFile').value = '';
    }
  }
  async loadLog(text, name, source) {
    const parsed = parseTrainingCsv(text);
    this.log = { ...parsed, name, source, loadedAt: new Date().toISOString() };
    await this.db.saveSetting('last-training-log', this.log);
    this.showLog();
  }
  showLog() {
    const data = this.log;
    $('trainingLogView').hidden = false;
    $('trainingLogStatus').textContent =
      `${data.source} · ${data.name} · read ${shortDate(data.loadedAt)}. A saved log is not a claim that training is still running.`;
    const previous = $('trainingMetric').value;
    $('trainingMetric').replaceChildren();
    data.columns.forEach((key) => {
      const o = el('option', key);
      o.value = key;
      $('trainingMetric').append(o);
    });
    if (data.columns.includes(previous)) $('trainingMetric').value = previous;
    else
      $('trainingMetric').value =
        data.columns.find((k) => /train\/.*loss/.test(k)) || data.columns[0];
    $('lastTrainingEpoch').textContent = String(data.rows.at(-1)[data.epochColumn]);
    $('trainingEpochRows').textContent = String(data.rows.length);
    this.chart();
  }
  chart() {
    if (!this.log) return;
    const metric = $('trainingMetric').value,
      data = this.log.rows,
      key = this.log.epochColumn,
      svg = $('trainingChart'),
      ns = 'http://www.w3.org/2000/svg';
    svg.replaceChildren();
    const valid = data.filter((r) => Number.isFinite(r[metric]));
    if (!valid.length) return;
    const x0 = Math.min(...data.map((r) => r[key])),
      x1 = Math.max(...data.map((r) => r[key])),
      y0 = Math.min(0, ...valid.map((r) => r[metric])),
      y1 = Math.max(...valid.map((r) => r[metric])),
      xs = (v) => 64 + ((v - x0) / (x1 - x0 || 1)) * 710,
      ys = (v) => 235 - ((v - y0) / (y1 - y0 || 1)) * 205;
    const add = (tag, attrs, text) => {
      const node = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
      if (text != null) node.textContent = text;
      svg.append(node);
    };
    for (let i = 0; i < 5; i++) {
      const value = y0 + ((y1 - y0) * i) / 4,
        y = ys(value);
      add('line', { x1: 64, x2: 774, y1: y, y2: y, stroke: '#243f54' });
      add(
        'text',
        { x: 54, y: y + 4, fill: '#8da9c3', 'text-anchor': 'end', 'font-size': 11 },
        value.toFixed(3),
      );
    }
    let path = '',
      open = false;
    for (const row of data) {
      if (!Number.isFinite(row[metric])) {
        open = false;
        continue;
      }
      path += `${open ? 'L' : 'M'}${xs(row[key]).toFixed(2)},${ys(row[metric]).toFixed(2)} `;
      open = true;
    }
    add('path', { d: path, stroke: '#7de8f5', 'stroke-width': 2.5, fill: 'none' });
    add('text', { x: 64, y: 259, fill: '#8da9c3', 'font-size': 11 }, 'Epoch ' + x0);
    add(
      'text',
      { x: 774, y: 259, fill: '#8da9c3', 'font-size': 11, 'text-anchor': 'end' },
      'Epoch ' + x1,
    );
    $('lastTrainingMetric').textContent = valid.at(-1)[metric].toFixed(4);
    $('trainingMetricCaption').textContent =
      `${metric} · values from the actual CSV. Training metrics are separate from manually reviewed SOP measurements.`;
  }
  async readLiveLog() {
    try {
      const response = await fetch(endpoint + '/training/status', {
          signal: AbortSignal.timeout(3000),
        }),
        value = await response.json();
      if (!response.ok || !value.available)
        throw Error(
          value.message ||
            'No local training log found. Import results.csv from your training run.',
        );
      await this.loadLog(value.csv, value.name, 'Local training log');
    } catch (error) {
      $('trainingLogStatus').textContent = error.message;
    }
  }
}
