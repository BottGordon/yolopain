import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Pass explicit paths so Windows shells and supported Node versions behave alike.
const directory = new URL('../tests/unit/', import.meta.url);
const tests = (await readdir(directory))
  .filter((name) => name.endsWith('.test.js'))
  .map((name) => fileURLToPath(new URL(name, directory)));
const result = spawnSync(process.execPath, ['--test', ...tests], { stdio: 'inherit' });
process.exit(result.status ?? 1);
