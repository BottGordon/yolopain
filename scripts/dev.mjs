import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
let server,
  helper,
  ownsHelper = false,
  closing = false;

async function helperIsRunning() {
  try {
    const response = await fetch('http://127.0.0.1:8000/status', {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function close(signal = 'SIGTERM') {
  if (closing) return;
  closing = true;
  if (ownsHelper && helper && helper.exitCode == null) helper.kill(signal);
  await server?.close();
}

process.once('SIGINT', () => void close('SIGINT'));
process.once('SIGTERM', () => void close('SIGTERM'));

try {
  if (!(await helperIsRunning())) {
    console.log('Starting the local YOLO helper…');
    helper = spawn(process.execPath, [join(root, 'scripts', 'start-yolo.mjs')], {
      cwd: root,
      stdio: 'inherit',
      env: process.env,
    });
    ownsHelper = true;
    helper.once('error', (error) => console.error('Could not start the YOLO helper:', error.message));
    helper.once('exit', (code) => {
      if (!closing && code !== 0)
        console.error('The YOLO helper stopped. Review its setup error above.');
    });
  } else {
    console.log('Using the running local YOLO helper.');
  }

  server = await createServer();
  await server.listen();
  server.printUrls();
} catch (error) {
  console.error(error);
  await close();
  process.exitCode = 1;
}
