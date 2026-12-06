import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import yaml
from audit_dataset import audit


class DatasetRootResolutionTests(unittest.TestCase):
    def _create_split(self, root, split, image_bytes):
        image_dir = root / split / 'images'
        label_dir = root / split / 'labels'
        image_dir.mkdir(parents=True)
        label_dir.mkdir(parents=True)
        (image_dir / 'sample.jpg').write_bytes(image_bytes)
        keypoints = ['0.5', '0.5', '2'] * 21
        label = ['0', '0.5', '0.5', '0.4', '0.4', *keypoints]
        (label_dir / 'sample.txt').write_text(' '.join(label))

    def _write_config(self, root, dataset_path):
        config = {
            'path': dataset_path,
            'train': 'train/images',
            'val': 'val/images',
            'kpt_shape': [21, 3],
            'names': {0: 'hand'},
        }
        config_path = root / 'hand_keypoints.yaml'
        config_path.write_text(yaml.safe_dump(config))
        return config_path

    def test_resolves_project_relative_path_from_working_directory(self):
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp)
            data_root = project / 'dataset' / 'hand_keypoints'
            self._create_split(data_root, 'train', b'train')
            self._create_split(data_root, 'val', b'val')
            config_path = self._write_config(data_root, 'dataset/hand_keypoints')

            with patch('pathlib.Path.cwd', return_value=project):
                result = audit(config_path)

            self.assertTrue(result['readyForPoseTraining'], result['errors'])
            self.assertEqual(result['splits']['train']['images'], 1)
            self.assertEqual(result['splits']['val']['images'], 1)

    def test_falls_back_to_config_directory_for_dot_path(self):
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / 'project'
            data_root = project / 'dataset'
            self._create_split(data_root, 'train', b'train')
            self._create_split(data_root, 'val', b'val')
            config_path = self._write_config(data_root, '.')

            with patch('pathlib.Path.cwd', return_value=project):
                result = audit(config_path)

            self.assertTrue(result['readyForPoseTraining'], result['errors'])
            self.assertEqual(result['splits']['train']['images'], 1)
            self.assertEqual(result['splits']['val']['images'], 1)


if __name__ == '__main__':
    unittest.main()
