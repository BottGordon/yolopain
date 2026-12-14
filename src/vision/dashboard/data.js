import { POINT_NAMES } from '../evidence-core.js';
export { POINT_NAMES };
// Keep horizontal-flip augmentation aligned with the hand-pose checkpoint's training YAML.
export const HAND_FLIP_IDX = [0, 1, 2, 4, 3, 10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 20];

export function boxFor(points) {
  const visible = points.filter((p) => p.v > 0);
  if (!visible.length) return null;
  const xs = visible.map((p) => p.x),
    ys = visible.map((p) => p.y),
    x0 = Math.max(0, Math.min(...xs) - 0.025),
    x1 = Math.min(1, Math.max(...xs) + 0.025),
    y0 = Math.max(0, Math.min(...ys) - 0.025),
    y1 = Math.min(1, Math.max(...ys) + 0.025);
  return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
}
export function labelsFromFrame(frame) {
  return (frame.rawHands || []).slice(0, 2).map((h) => {
    const points = Array.from({ length: 21 }, (_, i) => {
      const p = h.points?.[i];
      return p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.x <= 1 &&
        p.y >= 0 &&
        p.y <= 1 &&
        (p.confidence == null || p.confidence >= 0.5)
        ? { x: p.x, y: p.y, v: 1 }
        : { x: 0, y: 0, v: 0 };
    });
    return { points, box: boxFor(points), manualBox: false };
  });
}
export function validateLabels(hands) {
  if (!Array.isArray(hands) || hands.length > 2) throw Error('Choose zero, one or two hands.');
  for (const h of hands) {
    if (!Array.isArray(h.points) || h.points.length !== 21)
      throw Error('Each hand needs 21 landmark slots.');
    for (const p of h.points)
      if (
        !p ||
        ![0, 1, 2].includes(p.v) ||
        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||
        p.x < 0 ||
        p.x > 1 ||
        p.y < 0 ||
        p.y > 1
      )
        throw Error('A landmark is outside the photo or has an invalid visibility.');
    if (!h.points.some((p) => p.v > 0))
      throw Error('Mark at least one landmark for each hand, or remove the absent hand.');
    const b = h.box;
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every(Number.isFinite) ||
      b[2] <= 0 ||
      b[3] <= 0 ||
      b[0] - b[2] / 2 < -0.000001 ||
      b[1] - b[3] / 2 < -0.000001 ||
      b[0] + b[2] / 2 > 1.000001 ||
      b[1] + b[3] / 2 > 1.000001
    )
      throw Error('Draw a hand box inside the photo.');
  }
  return hands;
}
export function poseText(hands) {
  validateLabels(hands);
  return (
    hands
      .map((h) =>
        [0, ...h.box, ...h.points.flatMap((p) => [p.x, p.y, p.v])]
          .map((v, i) => (i === 0 || (i >= 7 && (i - 7) % 3 === 0) ? String(v) : v.toFixed(6)))
          .join(' '),
      )
      .join('\n') + (hands.length ? '\n' : '')
  );
}
export function datasetReadiness(records, assignments) {
  const approved = records.filter((r) => r.status === 'approved'),
    counts = { train: 0, val: 0, test: 0, unassigned: 0 },
    people = { train: new Set(), val: new Set(), test: new Set() },
    seen = new Map();
  for (const r of approved) {
    validateLabels(r.hands);
    const split = assignments[r.participantId];
    if (!['train', 'val', 'test'].includes(split)) {
      counts.unassigned++;
      continue;
    }
    if (seen.has(r.participantId) && seen.get(r.participantId) !== split)
      throw Error('One participant must stay in one split.');
    seen.set(r.participantId, split);
    people[split].add(r.participantId);
    counts[split]++;
  }
  return {
    approved: approved.length,
    counts,
    participants: Object.fromEntries(Object.entries(people).map(([k, v]) => [k, v.size])),
    ready: counts.train > 0 && counts.val > 0 && counts.unassigned === 0,
  };
}
export async function checkImageSplits(rows) {
  const seen = new Map(),
    hashes = [];
  for (const row of rows) {
    const digest = await crypto.subtle.digest('SHA-256', await row.image.arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    if (seen.has(hash) && seen.get(hash) !== row.split)
      throw Error(
        'The same photo appears in different splits. Remove the duplicate before exporting.',
      );
    seen.set(hash, row.split);
    hashes.push(hash);
  }
  return hashes;
}
export function parseTrainingCsv(text) {
  if (typeof text !== 'string' || text.length > 10 * 1024 * 1024)
    throw Error('Choose a training CSV smaller than 10 MB.');
  const rows = [];
  let row = [],
    field = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      row.push(field.trim());
      field = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (quoted) throw Error('The CSV contains an unfinished quoted field.');
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw Error('The CSV needs a header and at least one completed epoch.');
  const headers = rows.shift().map((s) => s.replace(/^\uFEFF/, '').trim()),
    epoch = headers.findIndex((s) => s.toLowerCase() === 'epoch');
  if (epoch < 0)
    throw Error('Choose the results.csv produced by training; its epoch column is missing.');
  const data = rows
    .map((values) =>
      Object.fromEntries(
        headers.map((key, i) => [
          key,
          values[i] === '' || values[i] == null ? null : Number(values[i]),
        ]),
      ),
    )
    .filter((r) => Number.isFinite(r[headers[epoch]]) && r[headers[epoch]] >= 0);
  if (!data.length) throw Error('No completed epochs found.');
  const columns = headers.filter(
    (key) => key !== headers[epoch] && data.some((r) => Number.isFinite(r[key])),
  );
  return { headers, epochColumn: headers[epoch], columns, rows: data };
}

export class DashboardStore {
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const r = indexedDB.open('hoverline-research-dashboard-v1', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('reviews', { keyPath: ['sessionId', 'index'] });
        r.result.createObjectStore('settings', { keyPath: 'key' });
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        resolve(r.result);
      };
      r.onerror = () => reject(r.error);
    });
    this.db.catch(() => {});
  }
  async all(name) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const r = db.transaction(name).objectStore(name).getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async put(name, value) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, 'readwrite');
      tx.objectStore(name).put(value);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  }
  async setting(key, fallback = null) {
    return (await this.all('settings')).find((r) => r.key === key)?.value ?? fallback;
  }
  async saveSetting(key, value) {
    return this.put('settings', { key, value });
  }
}
