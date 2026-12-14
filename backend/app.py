"""Local hand-model helper. Missing weights leave setup available, not fake inference."""
from contextlib import asynccontextmanager
from pathlib import Path
import json
import os
import tempfile
import threading
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from .model_adapter import VanillaYoloAdapter, YoloHandAdapter

adapter = None
vanilla_adapter = None
model_error = None
vanilla_model_error = None
lock = threading.Lock()
MODEL_DIR = Path(__file__).parent / 'local_models'
ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173']

def inference_device():
    configured = os.environ.get('HOVERLINE_DEVICE')
    if configured:
        return configured
    try:
        import torch
        return '0' if torch.cuda.is_available() else 'cpu'
    except Exception:
        return 'cpu'

@asynccontextmanager
async def lifespan(app):
    global adapter, vanilla_adapter, model_error, vanilla_model_error
    adapter = None
    vanilla_adapter = None
    model_error = None
    vanilla_model_error = None
    weights = os.environ.get('HOVERLINE_WEIGHTS')
    selection = None
    if not weights:
        try:
            selection = json.loads((MODEL_DIR / 'selection.json').read_text())
            candidate = (MODEL_DIR / selection['file']).resolve()
            if candidate.parent == MODEL_DIR.resolve():
                weights = str(candidate)
        except (OSError, ValueError, KeyError):
            pass
    if not weights:
        default_weights = MODEL_DIR / 'trained-hand-pose-p3-best.pt'
        if default_weights.is_file():
            weights = str(default_weights)
    if weights:
        try:
            adapter = YoloHandAdapter(weights, inference_device())
            if selection:
                adapter.metadata['checkpoint'] = selection.get('name', adapter.metadata['checkpoint'])
        except Exception as error:
            model_error = str(error)
    vanilla_path = MODEL_DIR / 'yolo26n-pose-coco.pt'
    try:
        vanilla_adapter = VanillaYoloAdapter(vanilla_path, inference_device())
    except Exception as error:
        vanilla_model_error = str(error)
    yield
    adapter = None
    vanilla_adapter = None

app = FastAPI(title='Hoverline local hand-model helper', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=['GET', 'POST'], allow_headers=['Content-Type'])

@app.get('/status')
def status():
    return {
        'ready': adapter is not None,
        'model': adapter.metadata if adapter else None,
        'error': model_error,
        'vanillaReady': vanilla_adapter is not None,
        'vanillaModel': vanilla_adapter.metadata if vanilla_adapter else None,
        'vanillaError': vanilla_model_error,
    }

@app.get('/health')
def health():
    if adapter is None:
        raise HTTPException(503, 'No hand model is loaded. Open Camera setup → Manage model and logs and choose a compatible 21-keypoint checkpoint.')
    return adapter.metadata

@app.post('/model')
async def load_model(request: Request, name: str = 'best.pt'):
    global adapter, model_error
    if request.headers.get('origin') and request.headers['origin'] not in ORIGINS:
        raise HTTPException(403, 'Open the local Hoverline dashboard to select a model.')
    if not name.lower().endswith('.pt'):
        raise HTTPException(400, 'Choose a .pt checkpoint.')
    MODEL_DIR.mkdir(exist_ok=True)
    temporary = tempfile.NamedTemporaryFile(dir=MODEL_DIR, suffix='.pt', delete=False)
    path = Path(temporary.name)
    try:
        length = 0
        async for chunk in request.stream():
            length += len(chunk)
            if length > 300 * 1024 * 1024:
                raise HTTPException(413, 'Checkpoint exceeds 300 MB.')
            temporary.write(chunk)
        temporary.close()
        if not length:
            raise HTTPException(400, 'The selected model is empty.')
        try:
            candidate = await run_in_threadpool(YoloHandAdapter, str(path), os.environ.get('HOVERLINE_DEVICE', 'cpu'))
        except Exception as error:
            raise HTTPException(422, 'Could not use this model: ' + str(error)) from error
        candidate.metadata['checkpoint'] = name.replace('\\', '/').split('/')[-1][:120]
        (MODEL_DIR / 'selection.json').write_text(json.dumps({'file': path.name, 'name': candidate.metadata['checkpoint']}))
        with lock:
            adapter = candidate
            model_error = None
        return candidate.metadata
    except BaseException:
        temporary.close()
        path.unlink(missing_ok=True)
        raise

@app.get('/training/status')
def training_status():
    configured = os.environ.get('HOVERLINE_RUN_DIR')
    candidate = Path(configured).expanduser() / 'results.csv' if configured else None
    if candidate is None and adapter is not None and hasattr(adapter, 'weights_path'):
        candidate = adapter.weights_path.parent.parent / 'results.csv'
    if candidate is None or not candidate.is_file():
        root = Path(__file__).parent.parent / 'runs' / 'hoverline'
        candidates = list(root.glob('*/results.csv')) if root.is_dir() else []
        candidate = max(candidates, key=lambda p: p.stat().st_mtime) if candidates else None
    if candidate is None or not candidate.is_file():
        return {'available': False, 'message': 'No local results.csv found. Import the log from your teammate’s training run.'}
    if candidate.stat().st_size > 10 * 1024 * 1024:
        raise HTTPException(413, 'Training log exceeds 10 MB.')
    return {'available': True, 'name': candidate.name, 'updatedAt': candidate.stat().st_mtime, 'csv': candidate.read_text(encoding='utf-8-sig')}

@app.post('/infer')
async def infer(request: Request, roi: bool = False):
    if adapter is None:
        raise HTTPException(503, 'No hand model is loaded. Open Camera setup → Manage model and logs and choose a compatible 21-keypoint checkpoint.')
    import cv2
    import numpy as np
    data = await request.body()
    if len(data) > 2_000_000:
        raise HTTPException(413, 'Frame exceeds 2 MB.')
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(400, 'Expected an encoded JPEG.')
    if image.shape[0] > 2160 or image.shape[1] > 3840:
        raise HTTPException(400, 'Resize to 1080p or lower.')
    def run():
        with lock:
            if adapter is None:
                raise HTTPException(503, 'Model not ready.')
            return adapter.infer(image, roi)
    return await run_in_threadpool(run)


@app.post('/infer-vanilla')
async def infer_vanilla(request: Request):
    if vanilla_adapter is None:
        raise HTTPException(503, 'Vanilla YOLOv26 model is not ready.')
    import cv2
    import numpy as np
    data = await request.body()
    if len(data) > 2_000_000:
        raise HTTPException(413, 'Frame exceeds 2 MB.')
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise HTTPException(400, 'Expected an encoded JPEG.')
    if image.shape[0] > 2160 or image.shape[1] > 3840:
        raise HTTPException(400, 'Resize to 1080p or lower.')

    def run():
        with lock:
            if vanilla_adapter is None:
                raise HTTPException(503, 'Vanilla YOLOv26 model is not ready.')
            return vanilla_adapter.infer(image)

    return await run_in_threadpool(run)
