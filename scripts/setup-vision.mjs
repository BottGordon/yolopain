import { mkdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(join(root, 'public/vendor/mediapipe'), { recursive: true });
await cp(
  join(root, 'node_modules/@mediapipe/tasks-vision/wasm'),
  join(root, 'public/vendor/mediapipe/wasm'),
  { recursive: true },
);
await cp(
  join(root, 'node_modules/@mediapipe/tasks-vision/vision_bundle.js'),
  join(root, 'public/vendor/mediapipe/vision_bundle.js'),
);
console.log('Local MediaPipe runtime ready.');
