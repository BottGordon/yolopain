/* Classic worker is required by this MediaPipe WASM loader. */
let detector, cropDetector, makeCropDetector;
async function createDetector(HandLandmarker, files, options, runningMode) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const instance = await HandLandmarker.createFromOptions(files, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: 'GPU' },
        runningMode,
        canvas: new OffscreenCanvas(1, 1),
      });
      console.info('MediaPipe detector is using the GPU delegate.');
      return instance;
    } catch (error) {
      console.warn('MediaPipe GPU delegate unavailable; falling back to CPU.', error);
    }
  } else console.warn('OffscreenCanvas unavailable; using the CPU delegate.');
  return HandLandmarker.createFromOptions(files, {
    ...options,
    baseOptions: { ...options.baseOptions, delegate: 'CPU' },
    runningMode,
  });
}
const center = (ps) => {
  const a = [0, 5, 9, 13, 17].map((i) => ps[i]);
  return { x: a.reduce((s, p) => s + p.x, 0) / 5, y: a.reduce((s, p) => s + p.y, 0) / 5 };
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function convert(r) {
  return r.landmarks.map((points, i) => ({
    source: 'mediapipe',
    confidence: null,
    handedness: r.handedness[i]?.[0]?.categoryName || null,
    points: points.map((p) => ({ x: p.x, y: p.y, confidence: null })),
  }));
}
self.onmessage = async ({ data: d }) => {
  try {
    if (d.type === 'init') {
      importScripts(d.bundleUrl);
      const { FilesetResolver, HandLandmarker } = self.Vision;
      const files = await FilesetResolver.forVisionTasks(d.wasmUrl),
        options = {
          baseOptions: { modelAssetPath: d.modelUrl, delegate: 'CPU' },
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        };
      detector = await createDetector(HandLandmarker, files, options, 'VIDEO');
      makeCropDetector = () => createDetector(HandLandmarker, files, options, 'IMAGE');
      self.postMessage({ type: 'ready' });
    } else if (d.type === 'frame') {
      const start = performance.now(),
        raw = convert(detector.detectForVideo(d.bitmap, d.timestampMs)),
        fullFrameMs = performance.now() - start;
      const enhanced = raw.map((h) => ({ ...h, points: h.points.map((p) => ({ ...p })) })),
        crops = [];
      if (d.roi && raw.length && !cropDetector) cropDetector = await makeCropDetector();
      if (d.roi)
        for (let i = 0; i < raw.length; i++) {
          const xs = raw[i].points.map((p) => p.x),
            ys = raw[i].points.map((p) => p.y),
            x0 = Math.min(...xs),
            x1 = Math.max(...xs),
            y0 = Math.min(...ys),
            y1 = Math.max(...ys);
          if ((x1 - x0) * (y1 - y0) > 0.08) continue;
          const w = d.bitmap.width,
            h = d.bitmap.height,
            side = Math.max(
              1,
              Math.min(Math.ceil(Math.max((x1 - x0) * w, (y1 - y0) * h) * 1.6), w, h),
            );
          const c = {
            x: Math.round(Math.max(0, Math.min(w - side, ((x0 + x1) * w) / 2 - side / 2))),
            y: Math.round(Math.max(0, Math.min(h - side, ((y0 + y1) * h) / 2 - side / 2))),
            width: side,
            height: side,
          };
          const canvas = new OffscreenCanvas(640, 640);
          canvas.getContext('2d').drawImage(d.bitmap, c.x, c.y, side, side, 0, 0, 640, 640);
          const candidates = convert(cropDetector.detect(canvas)).map((hand) => ({
            ...hand,
            source: 'mediapipe-roi',
            points: hand.points.map((p) => ({
              ...p,
              x: (c.x + p.x * side) / w,
              y: (c.y + p.y * side) / h,
            })),
          }));
          const target = center(raw[i].points);
          candidates.sort(
            (a, b) => distance(center(a.points), target) - distance(center(b.points), target),
          );
          if (candidates[0] && distance(center(candidates[0].points), target) < 0.12)
            enhanced[i] = candidates[0];
          crops.push(c);
        }
      d.bitmap.close();
      self.postMessage({
        type: 'result',
        raw,
        enhanced,
        crops,
        timestampMs: d.timestampMs,
        fullFrameMs,
        detectorMs: performance.now() - start,
        backend: 'MediaPipe temporary demo provider',
      });
    }
  } catch (e) {
    d.bitmap?.close();
    self.postMessage({ type: 'error', message: e.message || String(e) });
  }
};
