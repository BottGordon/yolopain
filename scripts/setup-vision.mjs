import { mkdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
await mkdir(join(root, 'public/vendor/v26'), { recursive: true });
await cp(
  join(root, 'node_modules/@mediapipe/tasks-vision/wasm'),
  join(root, 'public/vendor/v26/wasm'),
  { recursive: true },
);
await cp(
  join(root, 'node_modules/@mediapipe/tasks-vision/vision_bundle.js'),
  join(root, 'public/vendor/v26/vision_bundle.js'),
);
console.log('Local v26 preview runtime ready.');
