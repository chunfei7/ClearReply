"""The response states which images were really sent to the model. Fake model only; no Qwen calls."""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import backend
import test_evaluation_plumbing as plumbing


def fake_client(outputs):
    def create(**kwargs):
        return NS(id='fake', model='fixture', usage=NS(prompt_tokens=1, completion_tokens=1, total_tokens=2),
                  choices=[NS(message=NS(content=json.dumps(outputs.pop(0))), finish_reason='stop')])
    return NS(chat=NS(completions=NS(create=create)))


class MultimodalDisplayTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        assets = self.root / 'evaluation/assets'
        assets.mkdir(parents=True)
        (assets / 'fixture.png').write_bytes(plumbing.PNG)
        self.sha = hashlib.sha256(plumbing.PNG).hexdigest()
        self.manifest = assets / 'image_manifest.json'
        self.loader = patch.object(backend, 'load_dataset', return_value=plumbing.dataset())
        self.loader.start()
        self.addCleanup(self.loader.stop)

    def write_manifest(self, rows):
        self.manifest.write_text(json.dumps({'images': rows}), encoding='utf-8')

    def run_case(self, image_mode='mapped'):
        client = fake_client([plumbing.answer(), plumbing.answer()])
        with patch.object(backend, 'ROOT', self.root), \
                patch.object(backend, 'qwen_config', return_value=('SECRET', 'https://example.invalid', 'fixture')), \
                patch.object(backend, 'OpenAI', return_value=client):
            return backend.analyse_case('FIXTURE', 'm2', image_mode)

    def test_sent_image_is_reported_by_hash_without_pixels_or_path(self):
        self.write_manifest([{'case_id': 'FIXTURE', 'message_id': 'm1', 'status': 'frozen', 'synthetic': False,
                              'file': 'fixture.png', 'sha256': self.sha}])
        result = self.run_case()
        self.assertEqual(result['images_sent'], [{'message_id': 'm1', 'sha256': self.sha, 'synthetic': False,
                                                  'bytes': len(plumbing.PNG), 'mime': 'image/png'}])
        text = json.dumps(result)
        self.assertNotIn('base64', text)
        self.assertNotIn('fixture.png', text)

    def test_text_mode_reports_no_images(self):
        self.write_manifest([{'case_id': 'FIXTURE', 'message_id': 'm1', 'status': 'frozen', 'synthetic': False,
                              'file': 'fixture.png', 'sha256': self.sha}])
        self.assertEqual(self.run_case('text')['images_sent'], [])

    def test_no_manifest_entry_means_no_image_sent(self):
        self.write_manifest([])
        self.assertEqual(self.run_case()['images_sent'], [])


if __name__ == '__main__':
    unittest.main()
