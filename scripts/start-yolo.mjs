import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { delimiter, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url)),
  windows = process.platform === 'win32',
  localPython = join(root, '.venv', windows ? 'Scripts/python.exe' : 'bin/python'),
  configuredPython = process.env.HOVERLINE_PYTHON?.trim(),
  python = configuredPython || localPython,
  pythonEnv = { ...process.env };
if (configuredPython) {
  const localRuntimeDeps = join(root, 'backend', '.runtime-deps');
  pythonEnv.PYTHONPATH = [localRuntimeDeps, process.env.PYTHONPATH].filter(Boolean).join(delimiter);
}
function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(Error('Setup stopped with exit code ' + code)),
    );
  });
}
try {
  if (configuredPython && !existsSync(configuredPython))
    throw Error('HOVERLINE_PYTHON does not point to an existing Python executable.');
  if (!existsSync(python)) {
    const candidates = windows
      ? [
          ['py', ['-3.11']],
          ['py', ['-3.12']],
          ['python', []],
        ]
      : [
          ['python3.11', []],
          ['python3.12', []],
          ['python3', []],
        ];
    const selected = candidates.find(
      ([cmd, args]) =>
        spawnSync(
          cmd,
          [
            ...args,
            '-c',
            'import sys;raise SystemExit(0 if sys.version_info[:2] in [(3,11),(3,12)] else 1)',
          ],
          { stdio: 'ignore' },
        ).status === 0,
    );
    if (!selected) throw Error('Install Python 3.11 or 3.12, then open Start-YOLO.cmd again.');
    console.log('Creating the local Python environment…');
    await run(selected[0], [...selected[1], '-m', 'venv', '.venv']);
  }
  if (
    spawnSync(
      python,
      [
        '-c',
        configuredPython
          ? 'import ultralytics,fastapi,uvicorn,cv2,numpy,yaml'
          : 'import ultralytics,fastapi,uvicorn,cv2,numpy,yaml;assert ultralytics.__version__=="8.4.183"',
      ],
      { stdio: 'ignore', env: pythonEnv },
    ).status !== 0
  ) {
    if (configuredPython)
      throw Error(
        'The HOVERLINE_PYTHON environment is missing backend packages. Install backend/requirements.txt into the project .venv, or select a complete CUDA Python environment.',
      );
    console.log('Installing YOLO support. The first setup can take several minutes.');
    await run(python, [
      '-m',
      'pip',
      'install',
      '--disable-pip-version-check',
      '-r',
      'backend/requirements.txt',
    ], pythonEnv);
  }
  console.log('Keep this terminal open. Return to Hoverline → Camera setup → Manage model and logs → Check connection.');
  await run(
    python,
    ['-m', 'uvicorn', 'backend.app:app', '--host', '127.0.0.1', '--port', '8000'],
    pythonEnv,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
