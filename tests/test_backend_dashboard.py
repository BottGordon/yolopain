"""Setup API engineering tests; a mock adapter is not model validation."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
import backend.app as helper

class AdapterFixture:
    def __init__(self, weights, device='cpu'):
        self.weights_path = Path(weights)
        if self.weights_path.read_bytes() == b'incompatible':
            raise ValueError('21 hand landmarks required')
        self.metadata = {'backend': 'SYNTHETIC API TEST ONLY', 'checkpoint': self.weights_path.name, 'keypoints': 21, 'modelSha256': 'fixture'}

class HelperTests(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.model_dir = Path(self.directory.name) / 'models'
        self.model_dir.mkdir()
        self.patches = [patch.object(helper, 'MODEL_DIR', self.model_dir), patch.object(helper, 'YoloHandAdapter', AdapterFixture), patch.dict(os.environ, {}, clear=True)]
        for active in self.patches: active.start()
        self.client_context = TestClient(helper.app)
        self.client = self.client_context.__enter__()
    def tearDown(self):
        self.client_context.__exit__(None, None, None)
        for active in reversed(self.patches): active.stop()
        self.directory.cleanup()
    def test_setup_works_without_weights_and_inference_never_fakes_results(self):
        self.assertEqual(self.client.get('/status').json()['ready'], False)
        self.assertEqual(self.client.get('/health').status_code, 503)
        self.assertEqual(self.client.post('/infer', content=b'jpeg').status_code, 503)
    def test_model_upload_validates_and_failed_replacement_keeps_previous_model(self):
        self.assertEqual(self.client.post('/model?name=x.txt', content=b'test').status_code, 400)
        self.assertEqual(self.client.post('/model', content=b'').status_code, 400)
        self.assertEqual(self.client.post('/model', content=b'test', headers={'Origin':'https://unrelated.example'}).status_code, 403)
        response = self.client.post('/model?name=best.pt', content=b'fixture model', headers={'Origin':'http://localhost:5173'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['checkpoint'], 'best.pt')
        self.assertTrue((self.model_dir / 'selection.json').is_file())
        self.assertEqual(self.client.post('/model?name=bad.pt', content=b'incompatible').status_code, 422)
        self.assertEqual(self.client.get('/health').json()['checkpoint'], 'best.pt')
        self.assertEqual(len(list(self.model_dir.glob('*.pt'))), 1)
    def test_selected_checkpoint_is_loaded_on_restart(self):
        self.client.post('/model?name=best.pt', content=b'fixture model')
        self.client_context.__exit__(None, None, None)
        self.client_context = TestClient(helper.app)
        self.client = self.client_context.__enter__()
        self.assertTrue(self.client.get('/status').json()['ready'])
        self.assertEqual(self.client.get('/health').json()['checkpoint'], 'best.pt')
    def test_log_endpoint_reads_actual_csv_and_missing_state(self):
        logs = Path(self.directory.name) / 'run'; logs.mkdir()
        with patch.dict(os.environ, {'HOVERLINE_RUN_DIR':str(logs)}):
            self.assertFalse(self.client.get('/training/status').json()['available'])
            csv = 'epoch,train/pose_loss\n1,2.1\n2,1.6\n'
            (logs / 'results.csv').write_text(csv)
            response = self.client.get('/training/status').json()
            self.assertTrue(response['available'])
            self.assertEqual(response['csv'], csv)

if __name__ == '__main__': unittest.main()
