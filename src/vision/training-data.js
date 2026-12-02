import { makeZip } from './zip.js';

const MAX_FRAMES = 1200,
  MAX_SESSION_BYTES = 60 * 1024 * 1024,
  MAX_TOTAL_BYTES = 150 * 1024 * 1024;
export function pseudoPoseLabels(hands, threshold = 0.5) {
  const rows = [];
  for (const hand of hands) {
    if (hand.points?.length !== 21 || (hand.confidence != null && hand.confidence < threshold))
      continue;
    const points = hand.points.map((p) =>
      p &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1 &&
      (p.confidence == null || p.confidence >= threshold)
        ? p
        : null,
    );
    const good = points.filter(Boolean);
    if (good.length < 3) continue;
    const xs = good.map((p) => p.x),
      ys = good.map((p) => p.y);
    const padX = Math.max(0.01, (Math.max(...xs) - Math.min(...xs)) * 0.1);
    const padY = Math.max(0.01, (Math.max(...ys) - Math.min(...ys)) * 0.1);
    const x0 = Math.max(0, Math.min(...xs) - padX),
      x1 = Math.min(1, Math.max(...xs) + padX);
    const y0 = Math.max(0, Math.min(...ys) - padY),
      y1 = Math.min(1, Math.max(...ys) + padY);
    // Provisional 1 placeholders require human visibility review before training.
    const values = [
      0,
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      x1 - x0,
      y1 - y0,
      ...points.flatMap((p) => (p ? [p.x, p.y, 1] : [0, 0, 0])),
    ];
    rows.push(
      values
        .map((v, i) => (i === 0 || (i >= 7 && (i - 7) % 3 === 0) ? String(v) : v.toFixed(6)))
        .join(' '),
    );
  }
  return rows.join('\n') + (rows.length ? '\n' : '');
}

export class TrainingStore {
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const request = indexedDB.open('hoverline-gameplay-training-v1', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('frames', { keyPath: ['sessionId', 'index'] }).createIndex(
          'sessionId',
          'sessionId',
        );
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(Error('Close other Hoverline tabs to open training storage.'));
    });
  }
  async list() {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const r = db.transaction('sessions').objectStore('sessions').getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async frames(id) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const r = db.transaction('frames').objectStore('frames').index('sessionId').getAll(id);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async put(session, frame) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['sessions', 'frames'], 'readwrite'),
        sessions = tx.objectStore('sessions');
      let next, problem;
      const request = sessions.get(session.id);
      request.onsuccess = () => {
        const old = request.result || { ...session, frameCount: 0, bytes: 0 };
        if (old.frameCount >= MAX_FRAMES || old.bytes + frame.image.size > MAX_SESSION_BYTES) {
          problem = Error(
            'This race reached its capture limit. Export the data; the next race creates a new session.',
          );
          tx.abort();
          return;
        }
        next = {
          ...old,
          frameCount: old.frameCount + 1,
          bytes: old.bytes + frame.image.size,
          lastSavedAt: new Date().toISOString(),
        };
        sessions.put(next);
        tx.objectStore('frames').add(frame);
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = () => reject(problem || tx.error || Error('Could not save training data.'));
      tx.onerror = () => {};
    });
  }
  async clear() {
    const db = await this.db;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['sessions', 'frames'], 'readwrite');
      tx.objectStore('sessions').clear();
      tx.objectStore('frames').clear();
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  }
}

export class GameplayCollector {
  constructor(onUpdate = () => {}) {
    this.store = new TrainingStore();
    this.onUpdate = onUpdate;
    this.sessions = new Map();
    this.current = null;
    this.enabled = true;
    this.phase = 'menu';
    this.lastTelemetry = 0;
    this.lastSample = -Infinity;
    this.sequence = 0;
    this.queue = Promise.resolve();
    this.error = null;
    this.pending = 0;
    this.exporting = false;
    this.ready = this.store
      .list()
      .then((sessions) => {
        sessions.forEach((s) => this.sessions.set(s.id, s));
        this.notify();
      })
      .catch((e) => {
        this.error = e.message;
        this.notify();
      });
  }
  notify() {
    this.onUpdate(this);
  }
  begin(metadata) {
    this.current = {
      ...metadata,
      schema: 'hoverline.gameplay-training.v1',
      samplingHz: 2,
      createdAt: new Date().toISOString(),
      labelStatus: 'unreviewed model predictions',
      coordinateSystem: 'unmirrored normalized source image',
      groundTruth: false,
    };
    this.phase = 'intro';
    this.lastSample = -Infinity;
    this.sequence = 0;
    this.error = null;
    this.notify();
  }
  telemetry(data) {
    if (!this.current || data.raceId !== this.current.id) return;
    this.phase = data.phase;
    this.lastTelemetry = Date.now();
    this.telemetryData = structuredClone(data);
    this.notify();
  }
  end() {
    this.current = null;
    this.phase = 'menu';
    this.notify();
  }
  reserve(timestampMs) {
    if (
      !this.enabled ||
      this.exporting ||
      !this.current ||
      this.error ||
      this.phase !== 'racing' ||
      document.hidden ||
      Date.now() - this.lastTelemetry > 1500 ||
      timestampMs - this.lastSample < 500 ||
      this.pending >= 3
    )
      return null;
    const bytes = [...this.sessions.values()].reduce((sum, s) => sum + s.bytes, 0);
    if (bytes >= MAX_TOTAL_BYTES) {
      this.error =
        'Training storage reached 150 MB. Export and clear saved data to continue collecting.';
      this.notify();
      return null;
    }
    this.lastSample = timestampMs;
    return {
      session: structuredClone(this.current),
      index: this.sequence++,
      timestampMs,
      capturedAt: new Date().toISOString(),
      game: structuredClone(this.telemetryData),
    };
  }
  complete(token, image, payload) {
    if (!token || !image || !this.enabled || this.exporting) return;
    this.pending++;
    this.queue = this.queue
      .then(async () => {
        await this.ready;
        const blob = await image;
        if (!blob?.size) throw Error('Could not encode a training image.');
        const frame = {
          sessionId: token.session.id,
          index: token.index,
          timestampMs: token.timestampMs,
          capturedAt: token.capturedAt,
          game: token.game,
          ...payload,
          image: blob,
          labelStatus: 'unreviewed model predictions',
          groundTruth: false,
        };
        const session = await this.store.put(token.session, frame);
        this.sessions.set(session.id, session);
      })
      .catch((e) => {
        this.error = e.message || 'Training storage is unavailable.';
      })
      .finally(() => {
        this.pending--;
        this.notify();
      });
  }
  async export() {
    this.exporting = true;
    try {
      await this.ready;
      await this.queue;
      const sessions = await this.store.list(),
        entries = [],
        manifest = [];
      for (const session of sessions) {
        const frames = await this.store.frames(session.id);
        for (const frame of frames) {
          const stem = `${session.id}_${String(frame.index).padStart(6, '0')}`;
          const imagePath = `${session.id}/images/${stem}.jpg`;
          const labelPath = `${session.id}/labels_pseudo/${stem}.txt`;
          const { image, ...metadata } = frame;
          entries.push(
            { name: imagePath, content: image },
            { name: labelPath, content: pseudoPoseLabels(frame.rawHands) },
            { name: `${session.id}/predictions/${stem}.json`, content: JSON.stringify(metadata) },
          );
          manifest.push({
            image: imagePath,
            label: labelPath,
            sessionId: session.id,
            participantId: session.participantId,
            labelStatus: 'unreviewed',
            groundTruth: false,
          });
        }
      }
      if (!manifest.length) throw Error('No gameplay images saved yet. Start a race first.');
      entries.push(
        { name: 'sessions.json', content: JSON.stringify(sessions, null, 2) },
        { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
        {
          name: 'review_template.json',
          content: JSON.stringify(
            manifest.map((f) => ({
              image: f.image,
              approved: false,
              split: null,
              negative: false,
            })),
            null,
            2,
          ),
        },
        {
          name: 'README.txt',
          content: `Hoverline gameplay collection\n\nImages and predictions are paired from the same captured frame, before mirroring.\nSampling: at most 2 frames/second, only while racing. Sessions are separate races.\nLabels in labels_pseudo use YOLO hand pose format: class 0, box, then 21 x/y/visibility triples.\nThey are MODEL PREDICTIONS, not ground truth. Visibility 1 is a provisional placeholder here; review occlusion/visibility before training.\nAn empty prediction does NOT prove the frame is a negative example. Correct missed hands and false detections.\nReview and correct every image/label before approving it for training. Do not use held or smoothed outputs as truth.\nUse the project's research/prepare_gameplay_dataset.py after review. Split by participant/session, never adjacent frames.\nHeld/enhanced coordinates, controls, model identity and race context are in predictions/*.json and sessions.json.\nThis collection does not train or improve a model automatically. Keep independent, manually annotated evaluation data.\n`,
        },
      );
      return await makeZip(entries);
    } finally {
      this.exporting = false;
    }
  }
  async clear() {
    await this.queue;
    await this.store.clear();
    this.sessions.clear();
    this.error = null;
    this.notify();
  }
}
