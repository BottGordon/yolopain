export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function percentile(xs, p) {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.max(0, Math.min(a.length - 1, Math.ceil(a.length * p) - 1))];
}
export function summarizeFrames(rows) {
  const eligible = rows.filter((r) => r.expectedHands > 0),
    expected = eligible.reduce((s, r) => s + r.expectedHands * 21, 0);
  const observed = eligible.reduce(
    (s, r) => s + Math.min(r.observedPoints, r.expectedHands * 21),
    0,
  );
  const held = eligible.reduce(
    (s, r) =>
      s +
      Math.min(
        r.heldPoints,
        r.expectedHands * 21 - Math.min(r.observedPoints, r.expectedHands * 21),
      ),
    0,
  );
  return {
    frames: rows.length,
    eligibleFrames: eligible.length,
    detectedCoordinateCoverage: expected ? observed / expected : null,
    heldCoordinateCoverage: expected ? held / expected : null,
    outputCoordinateCoverage: expected ? (observed + held) / expected : null,
    meanPipelineMs: mean(rows.map((r) => r.pipelineMs)),
    p95PipelineMs: percentile(
      rows.map((r) => r.pipelineMs),
      0.95,
    ),
    measuredInferenceFps:
      rows.length > 1
        ? ((rows.length - 1) * 1000) / (rows.at(-1).timestampMs - rows[0].timestampMs)
        : null,
  };
}
export function toCsv(rows) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]),
    cell = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  return [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n');
}
