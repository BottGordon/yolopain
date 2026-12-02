import json
import tempfile
import unittest
from pathlib import Path
from prepare_gameplay_dataset import prepare, check_label


class GameplayDatasetTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / 'source'
        self.source.mkdir()
        self.manifest = []
        self.review = []
        label = ' '.join(map(str, [0, .5, .5, .4, .4] + [.5, .5, 2] * 21)) + '\n'
        for index, split in enumerate(['train', 'val']):
            session = f'session_{index}'
            images, labels = self.source / session / 'images', self.source / session / 'labels_pseudo'
            images.mkdir(parents=True)
            labels.mkdir()
            (images / 'frame.jpg').write_bytes(f'distinct image fixture {index}'.encode())
            (labels / 'frame.txt').write_text(label)
            image = f'{session}/images/frame.jpg'
            self.manifest.append({'image': image, 'label': f'{session}/labels_pseudo/frame.txt',
                                  'sessionId': session, 'participantId': f'P{index}'})
            self.review.append({'image': image, 'approved': True, 'split': split})

    def run_prepare(self):
        (self.source / 'manifest.json').write_text(json.dumps(self.manifest))
        review = self.root / 'reviewed.json'
        review.write_text(json.dumps(self.review))
        return prepare(self.source, review, self.root / 'prepared')

    def test_only_reviewed_independent_groups_are_prepared(self):
        result = self.run_prepare()
        self.assertEqual(result['approved_images'], 2)
        self.assertTrue((self.root / 'prepared' / 'images' / 'val' / 'frame.jpg').is_file())
        self.assertIn('kpt_shape: [21, 3]', Path(result['dataset']).read_text())

    def test_participant_leakage_is_rejected_before_copy(self):
        self.manifest[1]['participantId'] = 'P0'
        with self.assertRaisesRegex(ValueError, 'participantId'):
            self.run_prepare()
        self.assertFalse((self.root / 'prepared').exists())

    def test_unreviewed_export_cannot_be_used_as_training_data(self):
        for item in self.review:
            item['approved'] = False
        with self.assertRaisesRegex(ValueError, 'Approve independent'):
            self.run_prepare()

    def test_empty_predictions_require_reviewed_negative_confirmation(self):
        with self.assertRaisesRegex(ValueError, 'negative:true'):
            check_label('', False)
        check_label('', True)


if __name__ == '__main__':
    unittest.main()
