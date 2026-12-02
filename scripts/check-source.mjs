import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await files(path)));
    else if (/\.(?:js|mjs)$/.test(path)) result.push(path);
  }
  return result;
}
const paths = [
  ...(await files('src')),
  ...(await files('scripts')),
  ...(await files('tests')),
  ...(await files('research')),
  'public/vision/mediapipe-worker.js',
  'vite.config.js',
  'playwright.config.js',
];
for (const path of paths) {
  const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stderr);
    process.exit(result.status || 1);
  }
}
console.log(`Checked ${paths.length} JavaScript source files.`);
