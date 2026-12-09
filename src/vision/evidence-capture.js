import { EVIDENCE_SCHEMA, validateEvidence } from './evidence-core.js';

export class EvidenceStore {
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const request = indexedDB.open('hoverline-sop-evidence-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('checks', { keyPath: 'id' });
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error('Close other evidence tabs, then retry.'));
    });
    this.db.catch(() => {});
  }
  async list() {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const request = db.transaction('checks').objectStore('checks').getAll();
      request.onsuccess = () =>
        resolve(
          request.result.sort((a, b) => b.metadata.startedAt.localeCompare(a.metadata.startedAt)),
        );
      request.onerror = () => reject(request.error);
    });
  }
  async put(run) {
    validateEvidence(run);
    const db = await this.db;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('checks', 'readwrite');
      tx.objectStore('checks').put(run);
      tx.oncomplete = resolve;
      tx.onabort = () =>
        reject(tx.error || Error('Evidence could not be saved. Download a JSON copy.'));
      tx.onerror = () => {};
    });
  }
  async remove(id) {
    const db = await this.db;
    await new Promise((resolve, reject) => {
      const tx = db.transaction('checks', 'readwrite');
      tx.objectStore('checks').delete(id);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  }
}

function dataUrl(blob) {
  if (!(blob instanceof Blob)) throw Error('Camera snapshot was not available.');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export class EvidenceCapture {
  constructor() {
    this.active = false;
    this.run = null;
    this.queue = [];
  }
  start(metadata, now = performance.now()) {
    if (this.active) throw Error('Finish the current check first.');
    this.run = {
      schema: EVIDENCE_SCHEMA,
      id: crypto.randomUUID(),
      metadata: {
        ...structuredClone(metadata),
        startedAt: new Date().toISOString(),
        protocol: { pckThreshold: 0.05, smallPalmWidthRatio: 0.125, holdMs: 300 },
        captureNote:
          'Paired detector outputs from the same source frames. Extra crop computation is requested during this check. No landmarks are prefilled as reference truth.',
      },
      review: { independentReferenceConfirmed: false, stationaryConfirmed: false },
      frames: [],
    };
    this.active = true;
    this.startedAt = now;
    this.nextPhotoAt = now;
    this.photoCount = 0;
    this.queue = [];
    return this.run;
  }
  reserve(timestampMs) {
    if (!this.active || timestampMs < this.nextPhotoAt || this.photoCount >= 12) return null;
    this.nextPhotoAt = timestampMs + 800;
    this.photoCount++;
    return { id: this.run.id, timestampMs };
  }
  record(result, pipelineMs, ticket, image) {
    if (!this.active || result.timestampMs < this.startedAt || this.run.frames.length >= 600)
      return;
    const sampled = ticket?.id === this.run.id && ticket.timestampMs === result.timestampMs;
    if (this.run.metadata.detector?.backend === 'YOLOv26 hand-box-assisted MediaPipe' &&
        (!sampled || !Array.isArray(result.assistedBoxes))) return;
    const frame = {
      frameId: this.run.frames.length,
      timestampMs: result.timestampMs,
      rawHands: structuredClone(result.raw),
      refinedHands: structuredClone(result.enhanced),
      fullFrameMs: result.fullFrameMs,
      detectorMs: result.detectorMs,
      pipelineMs,
      cropPasses: result.crops?.length || 0,
      boxProposals: result.assistedBoxes?.length,
      boxInferenceMs: result.boxInferenceMs,
      personBoxCount: result.personBoxes?.length,
    };
    this.run.frames.push(frame);
    if (sampled)
      this.queue.push(
        Promise.resolve(image)
          .then(dataUrl)
          .then((url) => {
            frame.image = url;
          })
          .catch(() => {
            frame.imageError = 'Snapshot unavailable; this frame cannot be manually annotated.';
          }),
      );
  }
  async finish(reason = 'completed') {
    if (!this.run) throw Error('No evidence check has been recorded.');
    this.active = false;
    const run = this.run;
    await Promise.all(this.queue);
    run.metadata.finishedAt = new Date().toISOString();
    run.metadata.finishReason = reason;
    validateEvidence(run);
    return run;
  }
}
