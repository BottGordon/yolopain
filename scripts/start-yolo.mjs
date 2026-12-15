import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { delimiter, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url)),
  windows = process.platform === 'win32',
  localPython = join(root, '.venv', windows ? 'Scripts/python.exe' : 'bin/python'),
  localRuntimeDeps = join(root, 'backend', '.runtime-deps'),
  pythonEnv = { ...process.env };
let configuredPython = process.env.HOVERLINE_PYTHON?.trim(),
  python = '';
if (!configuredPython && windows && existsSync(localRuntimeDeps) && process.env.LOCALAPPDATA) {
  const runtimePaths = [
    join(process.env.LOCALAPPDATA, 'Python'),
    join(process.env.LOCALAPPDATA, 'Programs', 'Python'),
    join(homedir(), 'AppData', 'Local', 'Python'),
    join(homedir(), 'AppData', 'Local', 'Programs', 'Python'),
  ];
  const candidates = runtimePaths.flatMap((path) => {
    try {
      return readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(path, entry.name, 'python.exe'))
        .filter(existsSync);
    } catch {
      return [];
    }
  });
  const runtimeEnv = {
    ...pythonEnv,
    PYTHONPATH: [localRuntimeDeps, process.env.PYTHONPATH].filter(Boolean).join(delimiter),
  };
  const probe = 'import ultralytics,fastapi,uvicorn,cv2,numpy,yaml';
  configuredPython = candidates.find(
    (candidate) =>
      spawnSync(candidate, ['-c', probe], { stdio: 'ignore', env: runtimeEnv }).status === 0,
  );
  if (configuredPython) {
    pythonEnv.PYTHONPATH = runtimeEnv.PYTHONPATH;
    console.log('Using the installed local YOLO Python environment.');
  }
}
python = configuredPython || localPython;
if (configuredPython) {
  pythonEnv.PYTHONPATH = [localRuntimeDeps, process.env.PYTHONPATH].filter(Boolean).join(delimiter);
}
let activeChild = null,
  shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    shuttingDown = true;
    activeChild?.kill(signal);
  });
function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env });
    activeChild = child;
    child.on('error', reject);
    child.on('exit', (code) => {
      if (activeChild === child) activeChild = null;
      if (shuttingDown || code === 0) resolve();
      else reject(Error('Setup stopped with exit code ' + code));
    });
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
    if (!selected) throw Error('Install Python 3.11 or 3.12, then run npm run dev again.');
    console.log('Creating the local Python environment…');
    await run(selected[0], [...selected[1], '-m', 'venv', '.venv']);
  }
  if (shuttingDown) process.exit(0);
  if (
    spawnSync(
      python,
      [
        '-c',
        configuredPython
          ? 'import ultralytics,fastapi,uvicorn,cv2,numpy,yaml'
          : 'import ultralytics,fastapi,uvicorn,cv2,numpy,yaml;assert ultralytics.__version__=="8.4.137"',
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
  if (shuttingDown) process.exit(0);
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
